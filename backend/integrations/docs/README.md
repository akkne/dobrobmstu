# Сервис интеграций

Сервис подключает внешних провайдеров к порталу через собственный жизненный цикл подключений. Границу сервиса и обязанности компонентов определяют [решение 0044](../../../docs/decisions/0044-integration-platform.md) и [спецификация](../../../docs/integrations/README.md).

Реализованы контракты провайдера и календарных возможностей, реестр, состояния и хранилище подключений, исходная миграция PostgreSQL и проверки живости и готовности. Доступны шифрование секретов AES-256-GCM, ротация ключей, одноразовое состояние OAuth с PKCE и аренда обновления токена. Движок обрабатывает календарные страницы и контрольные точки, сопоставляет локальные и внешние записи, фиксирует конфликты и запускает задачи через PostgreSQL. Адаптеры Google и iCloud доступны через [HTTP API](api-schema.md). Подключения и задачи используют проверенную сессию SSO. [Схема БД](database-schema.md)

Для миграции на тестовой БД задайте `ConnectionStrings__Integrations` либо `INTEGRATIONS_DB_HOST`, `INTEGRATIONS_DB_PORT` (по умолчанию 5432), `INTEGRATIONS_DB_NAME`, `INTEGRATIONS_DB_USER` и `INTEGRATIONS_DB_PASSWORD`. Запустите `dotnet run --project backend/integrations/src -- migrate`. Повторный запуск применяет только отсутствующие миграции.

## Локальный запуск

Задайте уникальный `INTEGRATIONS_DB_PASSWORD`. Запустите `docker compose --project-directory . -f infra/compose/compose.yaml --profile integrations up -d --build integrations api-gateway lks`. Мигратор работает только с отдельной базой Integrations. По умолчанию оба провайдера отключены, портал может работать без профиля `integrations`.

С `GOOGLE_CALENDAR_ENABLED=false` и `APPLE_CALDAV_ENABLED=false` сервис работает с локальной БД, а внешние календарные подключения недоступны. Идентификатор и секрет OAuth-клиента Google при этом могут оставаться пустыми.

Настройка провайдеров и тестовых аккаунтов описана в [Google Calendar](google-calendar.md) и [Календаре iCloud](apple-calendar.md). Для HTTPS входной адрес должен обслуживать и портал, и пути `/api/v1/integrations`.

## Эксплуатация

Для API и фоновых задач используйте один образ с `--mode=api`, `--mode=worker` или `--mode=all` (Compose по умолчанию). Доступность процесса проверяет `/health/live`, готовность базы и миграций проверяет `/health/ready`. Эти маршруты предназначены для внутренней сети.

Очередь исполняют до четырёх воркеров. После перезапуска процесс повторяет незавершённую задачу по истечении аренды. Локальная запись события, помещение задачи и запись outbox происходят в одной транзакции. Издатель ждёт подтверждения Kafka, потребитель дедуплицирует повторную доставку по `eventId`.

[Метрики и трассы](metrics.md) доступны через OTLP после настройки коллектора. Для разбора задержек наблюдайте возраст очереди, временные ошибки, длительность задачи и отставание outbox.

## Ключи и ротация

Перед включением провайдера задайте `INTEGRATIONS_MASTER_KEYS` как JSON-словарь идентификаторов и 32-байтных ключей в Base64. Задайте активный идентификатор в `INTEGRATIONS_ACTIVE_MASTER_KEY_ID`. Сгенерируйте ключ командой `openssl rand -base64 32` и храните его в хранилище секретов оператора.

При ротации добавьте новый ключ к прежним, сделайте его активным для всех экземпляров сервиса и выполните `dotnet run --project backend/integrations/src -- rotate-keys`. Команда обновляет обёртку ключа записи, основной шифротекст остаётся прежним. Перед удалением старого ключа проверьте остаток записей с ним, дождитесь истечения состояний OAuth и зашифрованных квитанций команд (до 24 часов) и учтите сроки восстановления из резервных копий.

## Проверки

Задайте `INTEGRATIONS_TEST_CONNECTION` на отдельный PostgreSQL 17, где тестовый пользователь может создавать временные базы.

```bash
dotnet restore backend/integrations/Integrations.slnx
dotnet format backend/integrations/Integrations.slnx --no-restore --verify-no-changes
dotnet build backend/integrations/Integrations.slnx --no-restore
dotnet test backend/integrations/Integrations.slnx --no-build
```

Для сквозной проверки Kafka дополнительно задайте `INTEGRATIONS_TEST_KAFKA` на выделенный тестовый брокер. Тест создаёт топик `integrations.events.v1` при необходимости и публикует синтетическое событие.
