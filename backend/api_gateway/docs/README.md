# Запуск API Gateway

Из корня репозитория подготовьте `.env` по [.env.example](../../../.env.example), задайте `SSO_DB_PASSWORD` для локального PostgreSQL и запустите шлюз вместе с зависимостями.

```bash
docker compose up -d --build api-gateway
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
docker compose config --quiet
```

После запуска с тестовой БД и отключённой почтой выполните `python3 tests/gateway_sso.py http://localhost:8000`. Проверка создаёт временного студента и удаляет его в конце. [Сквозные проверки](../../../tests/README.md)

## Целевые маршруты

Шлюз остаётся процессом ASP.NET Core/YARP без собственной БД. Добавление домена потребует отдельного маршрута к владельцу. Для команд Messenger по схеме потребуется Kafka producer с подтверждением записи и устойчивым идентификатором команды. Чтение истории остаётся запросом к владельцу. Unit проверяет конфигурацию маршрутов, integration — пересылку, приоритет Chat и удаление служебного заголовка; для будущего producer проверить отказ брокера до ответа 202.

[API](api-schema.md) · [Данные](database-schema.md) · [Карта бэкенда](../../../docs/backend-plan.md)
