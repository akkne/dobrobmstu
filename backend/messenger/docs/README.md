# Messenger Service

Messenger обслуживает текстовые диалоги участников портала вне лекций. Шлюз проверяет сессию в SSO и публикует команду в Kafka. Сервис на .NET 10 проверяет членство, сохраняет результат в собственной MongoDB и использует Redis для страниц истории. После фиксации транзакции сервис через Redis Pub/Sub передаёт сигнал в открытые WebSocket-соединения участников. Веб и мобильное приложение обновляют переписку через авторизованный API.

## Запуск

В корневом `.env` задайте `SSO_DB_PASSWORD` и два отдельных случайных hex-пароля `MESSENGER_MONGO_ADMIN_PASSWORD` и `MESSENGER_DB_PASSWORD`. Из корня репозитория выполните

```bash
docker compose --project-directory . -f infra/compose/compose.yaml -f infra/compose/compose.messenger.yaml up -d --build api-gateway
```

Шлюз принимает запросы на http://localhost:8000/api/v1/messenger/conversations. Каждый запрос требует действующей сессии SSO. Конфигурация Compose создаёт replica set и топик. При запуске сервис применяет индексы. Внутренний `GET /health/ready` проверяет MongoDB и наличие партиций топика Kafka.

| Настройка процесса | Назначение |
| --- | --- |
| `Messenger__MongoUrl`, `Messenger__Database` | URI replica set с учётной записью приложения, имя БД (по умолчанию `messenger`) |
| `Messenger__Redis` | Адрес кэша истории, одноразовых билетов и Pub/Sub |
| `Messenger__BootstrapServers` | Адреса брокеров Kafka |
| `Messenger__Topic`, `Messenger__GroupId` | По умолчанию `messenger.commands.v1` и `messenger.v1` |
| `Messenger__SsoUrl` | Внутренний адрес SSO для проверки личности при чтении |

При активном Messenger ЛКС показывает «Новый диалог». С помощью справочника SSO участник может найти собеседника по ФИО, увидеть его роль и группу и открыть личную переписку. На экране преподавателя ссылка на мессенджер находится в верхней панели. [Поиск в SSO](../../sso/docs/api-schema.md#поиск-собеседника) · [Карта экранов](../../../docs/screens.md)

## Метрики и проверки

Внутренний `GET /metrics` отдаёт число сохранённых сообщений. Повтор команды сохраняет прежнее значение. [Источник, запрос и проверка метрики](metrics.md) · [Модульные, интеграционные и сквозные проверки](../tests/README.md)

[HTTP API и команды Kafka](api-schema.md) · [Коллекции, индексы и кэш](database-schema.md) · [Запуск в работающем проекте](../../../infra/README.md#messenger)
