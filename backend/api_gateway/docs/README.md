# Запуск API Gateway

Из корня репозитория подготовьте `.env` по [.env.example](../../../.env.example), задайте `SSO_DB_PASSWORD` для локального PostgreSQL и запустите шлюз вместе с зависимостями.

```bash
docker compose --project-directory . -f infra/compose/compose.yaml up -d --build api-gateway
curl -f http://localhost:8000/health/ready
```

`GATEWAY_PORT` задаёт внешний порт на loopback. Для существующего `.env` Compose использует прежний `SSO_PORT`, если `GATEWAY_PORT` пуст. В сети Compose адрес назначения `GATEWAY_SSO_URL` по умолчанию равен `http://sso:8080`. Укажите HTTP(S)-адрес сервиса без реквизитов, пути, строки запроса и фрагмента. Запрос готовности проходит до БД SSO. [Контракт шлюза](api-schema.md)

Для запуска без Docker запустите [SSO](../../sso/docs/README.md) на `http://127.0.0.1:8001`, затем выполните команду ниже. Для учёта IP клиента при прямом запуске обоих процессов на loopback включите в SSO обработку заголовков пересылки (`ASPNETCORE_FORWARDEDHEADERS_ENABLED=true`). При ином адресе SSO задайте переменную процесса `ReverseProxy__Clusters__sso__Destinations__sso__Address`.

```bash
dotnet run --project backend/api_gateway/src --urls http://localhost:8000
```

В [конфигурации маршрутов](../src/appsettings.json) каждый раздел API указывает на кластер сервиса. Для подключения следующего микросервиса добавьте его кластер с адресом назначения и маршрут с принадлежащим ему путём, затем обновите [общий контракт](../../../docs/api-schema.md).

## Проверки

```bash
dotnet restore backend/api_gateway/ApiGateway.slnx
dotnet format backend/api_gateway/ApiGateway.slnx --no-restore --verify-no-changes
dotnet build backend/api_gateway/ApiGateway.slnx --no-restore
dotnet test backend/api_gateway/ApiGateway.slnx --no-build
docker compose --project-directory . -f infra/compose/compose.yaml config --quiet
```

После запуска с тестовой БД и отключённой почтой выполните `python3 tests/gateway_sso.py http://localhost:8000`. Проверка создаёт временного студента и удаляет его в конце. [Сквозные проверки](../../../tests/README.md)

## Messenger

В базовой конфигурации раздел переписки обслуживает локальный фасад. Настройка `Messenger__Enabled=true` подключает команды создания диалога и отправки сообщения к Kafka. Задайте `Messenger__BootstrapServers` и адрес чтения `ReverseProxy__Clusters__messenger__Destinations__messenger__Address`. Сервис проверяет сессию по тому же адресу SSO, который настроен для маршрута учётных записей. [Запуск Messenger](../../messenger/docs/README.md)

[API](api-schema.md) · [Данные](database-schema.md) · [Карта бэкенда](../../../docs/backend-plan.md)

Панель администратора читает ограниченные по времени показатели внешних операций, готовность настроенных upstream и агрегаты активности. [Метрики](metrics.md)

Оверлей мониторинга включает экспорт гистограммы и журнала завершённых операций через OpenTelemetry. [Ряды, метки и проверка](metrics.md#экспорт-в-prometheus-и-loki)
