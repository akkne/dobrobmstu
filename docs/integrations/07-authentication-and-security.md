# 07. Аутентификация и архитектура безопасности

---

## 1. Модель угроз (STRIDE) и границы доверия

```mermaid
flowchart LR
    B["Браузер пользователя"] -->|"TLS + __Host-sso / Bearer"| GW["API Gateway (YARP)"]
    EXT["Внешние облака (Google / Apple / ICS)"] -->|"HTTPS Webhook / Outbound"| INT["backend/integrations"]
    GW -->|"Внутренняя сеть"| INT
    INT -->|"GET /api/v1/users/me"| SSO["backend/sso"]
    INT -->|"TLS / Internal Net"| DB[("integrations-db")]
```

| Угроза (STRIDE) | Вектор атаки | Защитная мера в проекте |
| --- | --- | --- |
| **Spoofing / CSRF** | Подмена OAuth callback, Login CSRF (привязка чужого Google-календаря к аккаунту жертвы) | Проверка SSO-сессии + привязка `IntegrationOAuthStates.BrowserBindingHash` к cookie `__Host-burmalstu-oauth` (`HttpOnly; Secure; SameSite=Lax` для top-level redirect) + одноразовый криптографический `state` (256 бит) + **PKCE `S256`**. |
| **Tampering / Replay** | Подделка webhook Google или повторная отправка старого уведомления | Проверка `X-Goog-Channel-ID` + constant-time проверка SHA-256 от `X-Goog-Channel-Token` + проверка монотонного возрастания `X-Goog-Message-Number`. |
| **Information Disclosure** | Компрометация дампа БД или логов с OAuth refresh tokens / Apple App-Specific Passwords | **Envelope Encryption (AES-256-GCM)** с AAD-привязкой к `ConnectionId` и `OwnerAccountId`; жёсткая редакция логов (`SecretRedactingLogProcessor`); запрет выдачи `IntegrationCredentials` в HTTP DTO. |
| **Privilege Escalation (IDOR)** | Доступ студента А к подключениям/конфликтам студента Б по перебору UUID | Все выборки и мутации строго фильтруются `Where(x => x.OwnerAccountId == caller.AccountId)`. Чужой ресурс возвращает `404 not_found` или `403 forbidden`. |
| **SSRF (Server-Side Request Forgery)** | Ввод пользователем в CalDAV/ICS URL адресов `http://127.0.0.1`, `http://sso:8080`, `169.254.169.254` или HTTP-редирект на внутренний сервис | `SsrfSafeHttpHandlerFactory`: запрет HTTP (только HTTPS), блокировка любых loopback/private/link-local IP после резолва DNS прямо в `SocketsHttpHandler.ConnectCallback`, отключение авторедиректов (`AllowAutoRedirect = false`), проверка allowlist доменов для iCloud (`*.icloud.com`). |
| **XXE & XML Bomb (DoS)** | Вредоносный XML в ответах CalDAV (`<!DOCTYPE ... ENTITY>` / Billion Laughs) или гигантский `.ics` файл | `XmlReaderSettings { DtdProcessing = DtdProcessing.Prohibit, XmlResolver = null, MaxCharactersFromEntities = 0, MaxCharactersInDocument = 10_485_760 }`; ограничение размера ответа по потоку (10 MiB CalDAV, 5 MiB ICS). |
| **Denial of Service / Quota Exhaustion** | Параллельный refresh токенов (исчерпание лимита 100 токенов Google) или спам ручной синхронизацией | Распределённый mutex обновления (`RefreshLeaseOwner` / `RefreshLeaseUntil`); cooldown ручной синхронизации (1 раз в 30 сек на календарь); rate limiting по IP/пользователю. |

---

## 2. Поток OAuth 2.0 + PKCE + привязка браузера (Google Calendar)

```mermaid
sequenceDiagram
    autonumber
    actor User as Пользователь (браузер)
    participant UI as Frontend / Settings
    participant API as backend/integrations
    participant DB as integrations-db
    participant Google as Google OAuth2

    User->>UI: Нажимает «Подключить Google Calendar» (выбран режим)
    UI->>API: POST /api/v1/integrations/connections/google_calendar/init (Bearer/Cookie + Idempotency-Key)
    API->>API: Проверка SSO сессии (GET /api/v1/users/me)
    API->>API: Генерация state (32B), code_verifier (PKCE S256), oauthBindToken (32B)
    API->>DB: INSERT IntegrationOAuthStates (StateHash, BrowserBindingHash, EncryptedVerifier, TTL=10m)
    API-->>UI: 200 {authorizationUrl} + Set-Cookie __Host-burmalstu-oauth (SameSite=Lax, HttpOnly, Secure)
    UI->>Google: Редирект пользователя на accounts.google.com/o/oauth2/v2/auth
    User->>Google: Выбирает аккаунт и подтверждает scopes
    Google-->>API: GET /api/v1/integrations/oauth/google_calendar/callback?code=...&state=...
    API->>API: Проверка SSO-сессии + cookie __Host-burmalstu-oauth == BrowserBindingHash
    API->>DB: Атомарный UPDATE IntegrationOAuthStates SET ConsumedAt=now WHERE StateHash=... AND ConsumedAt IS NULL
    API->>Google: POST oauth2.googleapis.com/token (code + code_verifier + client_secret)
    Google-->>API: {access_token, refresh_token, expires_in, scope} + ID Token / userinfo
    API->>API: Шифрование (KEK -> DEK -> AES-256-GCM)
    API->>DB: Транзакция: UPSERT Connection + Credentials + Enqueue initial discovery/sync + AuditLog
    API-->>User: 302 Redirect -> /settings/integrations?status=connected&connectionId=... (очистка __Host-burmalstu-oauth)
```

> [!NOTE]
> Для `__Host-burmalstu-oauth` используется `SameSite=Lax` (а не `Strict`, как у `__Host-sso`), так как Google выполняет top-level GET-редирект с внешнего домена `accounts.google.com`. При этом основная мутация защищена обязательной проверкой активной сессии SSO и одноразового `StateHash`.

---

## 3. Безопасность подключения Apple iCloud Calendar

1. **Строгий запрет основного пароля:** Форма UI и серверный валидатор **никогда** не просят основной пароль Apple Account. Валидатор проверяет формат `xxxx-xxxx-xxxx-xxxx` (допускает ввод с дефисами или без них с нормализацией, ровно 16 латинских строчных символов `[a-z]{4}-[a-z]{4}-[a-z]{4}-[a-z]{4}` — с проверкой по документации Apple Support).
2. **Валидация до сохранения:** Пароль проверяется выполнением 3-шагового discovery на `https://caldav.icloud.com` (strict host check: разрешены только `caldav.icloud.com` и `p\d+-caldav\.icloud\.com`). При HTTP `401` секрет немедленно затирается в памяти и не записывается в БД.
3. **Защита от утечек в памяти:** `InteractiveCredentialInput` использует обёртку, обнуляющую буферы пароля после шифрования и запрещающую логирование DTO входа (`[LogMasked]` / исключение из сериализаторов).

---

## 4. Envelope Encryption и управление ключами

### 4.1 Схема шифрования (AES-256-GCM)

- **KEK (Key Encryption Key):** 256-битный мастер-ключ, загружаемый при старте через `IMasterKeyProvider`:
  - В MVP/Compose: из переменной окружения `INTEGRATIONS_MASTER_KEYS` (формат JSON/map `{keyId: base64Key}`, текущий активный ID задаётся `INTEGRATIONS_ACTIVE_MASTER_KEY_ID`).
  - В Production Readiness: провайдер KMS (HashiCorp Vault Transit / Cloud KMS) без изменения прикладного кода.
- **DEK (Data Encryption Key):** случайный криптостойкий 256-битный ключ, генерируемый `RandomNumberGenerator` для **каждого** подключения.
- **AAD (Additional Authenticated Data):** `UTF8("{connectionId}:{ownerAccountId}:{providerKey}:{version}")`. Подмена `CiphertextPayload` от одного пользователя другому вызовет ошибку проверки тега аутентификации AES-GCM (`AuthenticationTagMismatchException`).

### 4.2 Ротация мастер-ключа без остановки сервиса

1. В конфигурацию добавляется новый ключ `k2` и переключается `INTEGRATIONS_ACTIVE_MASTER_KEY_ID=k2` (старый `k1` остаётся в словаре чтения).
2. Новые и обновляемые credentials шифруются ключом `k2`.
3. Оператор запускает консольную команду `dotnet run -- rotate-keys` (аналогично `create-admin` в `backend/sso`), которая батчами по 100 строк перешифровывает только `EncryptedDek` (без дешифровки самого токена при наличии доступа, либо с полным перевыпуском DEK и увеличением `Version`), проставляя `MasterKeyId = 'k2'`.
4. После того как в БД не остаётся строк с `MasterKeyId = 'k1'`, старый ключ удаляется из окружения.

---

## 5. Конкурентное обновление OAuth-токенов (Token Refresh Mutex)

Если у пользователя синхронизируются 5 календарей одновременно, параллельное истечение `accessToken` приведёт к 5 одновременным запросам на `oauth2.googleapis.com/token`. Чтобы не тратить квоту refresh-токенов и не ловить гонки обновления:

1. Вызывающий код проверяет `AccessExpiresAt <= now + 120s`. Если токен свеж — сразу расшифровывает и возвращает его.
2. Если токен скоро истекает, `CredentialManager` пытается в транзакции атомарно захватить аренду:
   `UPDATE IntegrationCredentials SET RefreshLeaseOwner = @workerId, RefreshLeaseUntil = @now + 30s WHERE ConnectionId = @id AND (RefreshLeaseUntil IS NULL OR RefreshLeaseUntil < @now) AND Version = @ver`.
3. **Победивший поток** выполняет HTTP-запрос обновления токена у провайдера, шифрует новую пару токенов, увеличивает `Version`, сбрасывает `RefreshLeaseOwner = NULL` и сохраняет в БД.
4. **Проигравшие потоки** (увидевшие активную аренду) ждут с коротким jitter (150–300 мс, до 10 попыток), перечитывают строку из БД и получают уже обновлённый свежий токен без лишнего сетевого вызова.
5. Если внешний провайдер вернул `invalid_grant`, победитель переводит `IntegrationConnections.Status = 'reauthorization_required'`, удаляет невалидный refresh-токен из payload и публикует событие уведомления.

---

## 6. Проверка входящих Webhooks, Rate Limiting и SSRF/XXE

1. **Google Webhooks (`POST /api/v1/integrations/webhooks/google_calendar`):**
   - Размер тела ограничен **64 KiB** (Google шлёт пустое тело).
   - Ищется `IntegrationWebhookSubscriptions` по `ExternalChannelId` (`X-Goog-Channel-ID`).
   - Сравнивается `CryptographicOperations.FixedTimeEquals` от `SHA256(X-Goog-Channel-Token)` и `VerifierTokenHash`.
   - Проверяется, что `X-Goog-Message-Number > LastMessageNumber` (при повторе того же номера возвращается `202` идемпотентно без повторной постановки задачи).
   - Endpoint открыт без SSO-сессии, но закрыт строгим rate limiter по IP (защита от флуда).
2. **SSRF-фильтр (`SsrfSafeHttpHandlerFactory`):**
   - Разрешена только схема `https`, порт `443` (или явный порт CalDAV в будущем).
   - В `SocketsHttpHandler.ConnectCallback` перед установкой TCP-соединения резолвится DNS (`Dns.GetHostAddressesAsync`), и каждый IP проверяется на принадлежность к запрещённым диапазонам: `127.0.0.0/8`, `10.0.0.0/8`, `172.16.0.0/12`, `192.168.0.0/16`, `169.254.0.0/16` (cloud metadata), `::1`, `fc00::/7`, `fe80::/10`. Это исключает и DNS-rebinding.

---

## 7. Отключение интеграции, отзыв доступа и удаление данных (GDPR)

| Событие | Что происходит с секретами | Что происходит с внешним провайдером | Что происходит с внутренними событиями |
| --- | --- | --- | --- |
| **Пауза (`pause`)** | Сохраняются в зашифрованном виде; фоновые refresh не выполняются. | Webhooks остаются либо игнорируются; синхронизация остановлена. | Все события и маппинги сохраняются без изменений. |
| **Отключение `keep_detached`** | `IntegrationCredentials` **немедленно удаляются**. | Вызов `RevokeAsync` (Google `oauth2/revoke`), `UnsubscribeAsync` (`channels.stop`), отмена всех активных задач `IntegrationSyncJobs`. Для Apple в UI напоминание удалить App-Specific Password на `account.apple.com`. | Импортированные ранее события остаются в личном календаре пользователя как обычные локальные события; маппинги переводятся в `detached`. |
| **Отключение `purge_imported` / `DELETE /data`** | `IntegrationCredentials` **немедленно удаляются**. | То же самое: отзыв токена + остановка webhook + отмена задач. | Все импортированные события этого подключения удаляются через `ICalendarDomainPort`; удаляются `ExternalResources`, `ExternalEntityMappings`, `IntegrationConflicts`, `IntegrationSyncStates`; персональные метаданные из `IntegrationAuditLogs` анонимизируются. |
| **Удаление аккаунта в SSO (`DELETE /users/me`)** | Каскадная очистка при получении события или при невозможности проверки пользователя (retention sweep). | Попытка отзыва при активном токене + полное удаление данных подключения. | Полная очистка данных пользователя в `integrations-db`. |
