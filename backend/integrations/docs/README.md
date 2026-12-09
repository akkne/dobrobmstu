# Сервис интеграций

Сервис подключает внешних провайдеров к порталу через собственный жизненный цикл подключений. Границу сервиса и обязанности компонентов определяют [решение 0044](../../../docs/decisions/0044-integration-platform.md) и [спецификация](../../../docs/integrations/README.md).

Реализованы контракты провайдера и календарных возможностей, реестр, состояния и хранилище подключений, исходная миграция PostgreSQL и проверки живости и готовности. Доступны шифрование секретов AES-256-GCM, ротация ключей, одноразовое состояние OAuth с PKCE и аренда обновления токена. Движок обрабатывает календарные страницы и контрольные точки, сопоставляет локальные и внешние записи, фиксирует конфликты и запускает задачи через PostgreSQL. Адаптеры Google и iCloud доступны через [HTTP API](api-schema.md). Подключения и задачи используют проверенную сессию SSO. [Схема БД](database-schema.md)

Для миграции на тестовой БД задайте `ConnectionStrings__Integrations` либо `INTEGRATIONS_DB_HOST`, `INTEGRATIONS_DB_PORT` (по умолчанию 5432), `INTEGRATIONS_DB_NAME`, `INTEGRATIONS_DB_USER` и `INTEGRATIONS_DB_PASSWORD`. Запустите `dotnet run --project backend/integrations/src -- migrate`. Повторный запуск применяет только отсутствующие миграции.

## Локальный запуск

Задайте уникальный `INTEGRATIONS_DB_PASSWORD`. Запустите `docker compose --profile integrations up -d --build integrations api-gateway lks`. Мигратор работает только с отдельной базой Integrations. По умолчанию оба провайдера отключены, портал может работать без профиля `integrations`.

Настройка провайдеров и тестовых аккаунтов описана в [Google Calendar](google-calendar.md) и [Календаре iCloud](apple-calendar.md). Для HTTPS входной адрес должен обслуживать и портал, и пути `/api/v1/integrations`.

## Ключи и ротация

Перед включением провайдера задайте `INTEGRATIONS_MASTER_KEYS` как JSON-словарь идентификаторов и 32-байтных ключей в Base64. Задайте активный идентификатор в `INTEGRATIONS_ACTIVE_MASTER_KEY_ID`. Сгенерируйте ключ командой `openssl rand -base64 32` и храните его в хранилище секретов оператора.

При ротации добавьте новый ключ к прежним, сделайте его активным для всех экземпляров сервиса и выполните `dotnet run --project backend/integrations/src -- rotate-keys`. Команда обновляет обёртку ключа записи, основной шифротекст остаётся прежним. Перед удалением старого ключа проверьте остаток записей с ним, дождитесь истечения состояний OAuth (10 минут) и учтите сроки восстановления из резервных копий.

## Проверки

Задайте `INTEGRATIONS_TEST_CONNECTION` на отдельный PostgreSQL 17, где тестовый пользователь может создавать временные базы.

```bash
dotnet restore backend/integrations/Integrations.slnx
dotnet format backend/integrations/Integrations.slnx --no-restore --verify-no-changes
dotnet build backend/integrations/Integrations.slnx --no-restore
dotnet test backend/integrations/Integrations.slnx --no-build
```
