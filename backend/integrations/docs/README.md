# Сервис интеграций

Сервис подключает внешних провайдеров к порталу через собственный жизненный цикл подключений. Границу сервиса и обязанности компонентов определяют [решение 0044](../../../docs/decisions/0044-integration-platform.md) и [спецификация](../../../docs/integrations/README.md).

Реализованы контракты провайдера и календарных возможностей, реестр, состояния и хранилище подключений, исходная миграция PostgreSQL и проверки живости и готовности. Внешние провайдеры и маршруты управления ещё не введены. [Схема БД](database-schema.md)

Для миграции на тестовой БД задайте `ConnectionStrings__Integrations` либо `INTEGRATIONS_DB_HOST`, `INTEGRATIONS_DB_PORT` (по умолчанию 5432), `INTEGRATIONS_DB_NAME`, `INTEGRATIONS_DB_USER` и `INTEGRATIONS_DB_PASSWORD`. Запустите `dotnet run --project backend/integrations/src -- migrate`. Повторный запуск применяет только отсутствующие миграции.

## Проверки

Задайте `INTEGRATIONS_TEST_CONNECTION` на отдельный PostgreSQL 17, где тестовый пользователь может создавать временные базы.

```bash
dotnet restore backend/integrations/Integrations.slnx
dotnet format backend/integrations/Integrations.slnx --no-restore --verify-no-changes
dotnet build backend/integrations/Integrations.slnx --no-restore
dotnet test backend/integrations/Integrations.slnx --no-build
```
