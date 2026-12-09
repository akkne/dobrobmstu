# Сервис интеграций

Сервис подключает внешних провайдеров к порталу через собственный жизненный цикл подключений. Границу сервиса и обязанности компонентов определяют [решение 0044](../../../docs/decisions/0044-integration-platform.md) и [спецификация](../../../docs/integrations/README.md).

Реализован фундамент: контракты провайдера и календарных возможностей, реестр, состояния подключения и категории ошибок. Внешние провайдеры, HTTP и база данных пока отсутствуют.

## Проверки

```bash
dotnet restore backend/integrations/Integrations.slnx
dotnet format backend/integrations/Integrations.slnx --no-restore --verify-no-changes
dotnet build backend/integrations/Integrations.slnx --no-restore
dotnet test backend/integrations/Integrations.slnx --no-build
```
