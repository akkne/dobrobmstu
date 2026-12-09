# 17. Развёртывание и конфигурация (Deployment & Configuration)

---

## 1. Интеграция в Docker Compose и CI

По правилам [infra/README.md](../../infra/README.md) и [backend/api_gateway/docs/README.md](../../backend/api_gateway/docs/README.md) профиль `integrations` включает:
1. **`integrations-db`** (`postgres:17`, изолированная внутренняя сеть `integrations-data`, отдельный том `integrations-data`, healthcheck `pg_isready`).
2. **`integrations-migrate`** (одноразовый init-сервис `command: ["migrate"]`, как `sso-migrate` в `compose.yaml`).
3. **`integrations`** (или `integrations-api` с `--mode=api` и `integrations-worker` с `--mode=worker` в Production; в локальном Compose — один сервис `--mode=all`, подключённый к сетям `integrations-api`, `integrations-data`, `sso-api` и к общему брокеру `kafka:9092`).
4. **Обновление `api-gateway`:** добавление кластера `integrations` (`http://integrations:8080`) и маршрута `/api/v1/integrations/{**rest}` в `backend/api_gateway/src/appsettings.json`.
5. **Обновление `.github/workflows/verify.yml`:** шаги `dotnet restore`, `dotnet format --verify-no-changes`, `dotnet build`, `dotnet test` для `backend/integrations/Integrations.slnx` против сервисного контейнера `postgres:17`.

---

## 2. Каталог переменных окружения (`.env.example`)

Все обязательные настройки валидируются при старте через `OptionsBuilder.ValidateOnStart()`. При ошибке конфигурации сервис называет имя переменной и **скрывает её значение**.

| Переменная | Обязательность | Пример / Default (локально) | Назначение |
| --- | --- | --- | --- |
| `INTEGRATIONS_RUN_MODE` | Обязательно | `all` (`all` \| `api` \| `worker`) | Режим запуска процесса |
| `INTEGRATIONS_DB_HOST` / `PORT` / `NAME` / `USER` / `PASSWORD` | Обязательно | `integrations-db` / `5432` / `integrations` / `integrations` / `<secret>` | Подключение к PostgreSQL 17 (или полная строка `ConnectionStrings__Integrations`) |
| `INTEGRATIONS_SSO_BASE_URL` | Обязательно | `http://sso:8080` | Внутренний адрес `backend/sso` для вызова `GET /api/v1/users/me` |
| `INTEGRATIONS_CALENDAR_DOMAIN_URL` | Опционально (в MVP до появления сервиса расписания — stub) | `http://schedule:8080` | Адрес внутреннего сервиса календаря/расписания для `ICalendarDomainPort` |
| `INTEGRATIONS_MASTER_KEYS` | Обязательно | `{"k1":"<32-byte-base64>"}` | Словарь KEK-ключей для Envelope Encryption |
| `INTEGRATIONS_ACTIVE_MASTER_KEY_ID` | Обязательно | `k1` | Активный ключ шифрования новых записей |
| `INTEGRATIONS_PUBLIC_BASE_URL` | Обязательно при включённом Google | `https://potok.example.edu` | Базовый HTTPS-URL для `redirect_uri` OAuth и `events.watch` webhooks |
| `GOOGLE_CALENDAR_ENABLED` | Обязательно | `true` / `false` | Feature flag (позволяет запускать портал офлайн с отключёнными провайдерами) |
| `GOOGLE_OAUTH_CLIENT_ID` | При `GOOGLE_CALENDAR_ENABLED=true` | `<client-id>.apps.googleusercontent.com` | Идентификатор OAuth 2.0 клиента из Google Cloud Console |
| `GOOGLE_OAUTH_CLIENT_SECRET` | При `GOOGLE_CALENDAR_ENABLED=true` | `<secret>` | Секрет OAuth 2.0 клиента (используется вместе с PKCE) |
| `APPLE_CALDAV_ENABLED` | Обязательно | `true` / `false` | Feature flag для Apple iCloud CalDAV |
| `APPLE_CALDAV_BASE_URL` | Опционально | `https://caldav.icloud.com` | Точка входа CalDAV (проверяется allowlist'ом) |
| `APPLE_CALDAV_POLLING_MINUTES` | Опционально | `15` | Интервал опроса iCloud по умолчанию |
| `Kafka__BootstrapServers` | Обязательно | `kafka:9092` | Адрес брокера Kafka (как в `backend/notifications`) |
| `INTEGRATIONS_ENCRYPTION_MODE` | Опционально | `env` (`env` \| `kms`) | Провайдер мастер-ключа |

---

## 3. Внешние регистрации и требования к HTTPS Ingress

### 3.1 Google Cloud Console (до старта Этапов 5 и 9)
1. Создать проект в Google Cloud Console и включить **Google Calendar API**.
2. Настроить **OAuth Consent Screen**:
   - Для разработки: статус `Testing` (до 100 тест-пользователей, `refresh_token` истекает через **7 дней**!).
   - Для Production: пройти **Google OAuth App Verification** (опубликовать Privacy Policy и Terms, подтвердить владение доменом `INTEGRATIONS_PUBLIC_BASE_URL` в Google Search Console, записать демо-видео процесса OAuth с видимым Client ID, обосновать Sensitive scopes `calendar.calendarlist.readonly`, `calendar.events.readonly`, `calendar.events`).
3. Зарегистрировать **Authorized redirect URI**: `${INTEGRATIONS_PUBLIC_BASE_URL}/api/v1/integrations/oauth/google_calendar/callback`.
4. (Для webhooks) Подтвердить тот же домен, чтобы Google разрешил `events.watch` на `${INTEGRATIONS_PUBLIC_BASE_URL}/api/v1/integrations/webhooks/google_calendar`.

### 3.2 Локальная разработка и офлайн-режим портала
- **Офлайн-режим (демо приёмки без интернета):** `GOOGLE_CALENDAR_ENABLED=false` и `APPLE_CALDAV_ENABLED=false` (или отсутствие сети) — сервис стартует штатно, API возвращает провайдеры как временно отключённые / `degraded`, а базовый портал работает на 100%.
- **Локальная отладка webhooks:** Поскольку `localhost` не принимается Google `events.watch` в качестве публичного HTTPS webhook endpoint'а, локально используются:
  - для OAuth callback допустим `http://localhost:8000/...` в GCP Web Client;
  - для push-уведомлений в dev — HTTPS-туннель (напр. `cloudflared` / `ngrok` с временным `INTEGRATIONS_PUBLIC_BASE_URL`) **либо** резервный ручной/интервальный sync.
- **Apple iCloud:** Не требует регистрации приложения в Apple Developer Program. Разработчику/тестировщику нужен тестовый Apple Account с включённой 2FA и выпущенным App-Specific Password на `account.apple.com`.


## Рабочие настройки

[Паспорт сервиса](../../backend/integrations/docs/README.md) описывает фактические команды запуска и ротации ключей. Профиль идёт через `docker compose --profile integrations`. Переменная `Kafka__BootstrapServers` включает публикацию событий, а `OTEL_EXPORTER_OTLP_ENDPOINT` включает отправку [метрик и трасс](../../backend/integrations/docs/metrics.md). Фиксированный CalDAV origin определяется адаптером. Публичный ingress направляет OAuth callback и webhook напрямую на Gateway и исключает строки запроса из access logs. Остальной интерфейс работает через текущий Next.js.

Для отключения установите флаг соответствующего провайдера в false и перезапустите процессы интеграций. Настройки и курсоры остаются в собственной базе. Ключи хранения сохраняйте до завершения отключений и ротации.
