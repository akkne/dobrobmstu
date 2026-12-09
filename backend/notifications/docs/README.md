# Сервис нотификаций

Фоновый процесс на .NET 10 с клиентом Confluent.Kafka проверяет обмен с Kafka. Он читает технический топик `notifications.probe` в группе `notifications-probe`. При запуске Compose одноразовая команда `notifications-topic` создаёт топик с одной партицией. Потребитель стартует после успешного выполнения этой команды. Группа начинает чтение с первого доступного смещения. Для каждой прочитанной записи сервис журналирует топик, партицию и смещение, затем передаёт смещение клиенту для периодической фиксации в Kafka. После перезапуска чтение продолжается с последнего зафиксированного смещения. Аварийное завершение допускает повторное чтение.

## Запуск

Из корня репозитория подготовьте `.env` по [.env.example](../../../.env.example) и задайте `SSO_DB_PASSWORD` для разбора общего Compose-файла. Команда поднимет брокер и сервис нотификаций.

```bash
docker compose up -d --build notifications
docker compose ps kafka notifications
docker compose logs -f notifications
```

Брокер доступен по адресу `kafka:9092` внутри сети Compose. Для запуска процесса вне Compose укажите в `Kafka__BootstrapServers` доступный ему адрес Kafka. Топик предназначен только для технических проб. Содержимое ключа и значения сервис пропускает. Пользовательская доставка описана в [проекте обработки событий](../../../docs/portal-events.md).

## Проверки

```bash
dotnet restore backend/notifications/Notifications.slnx
dotnet format backend/notifications/Notifications.slnx --no-restore --verify-no-changes
dotnet build backend/notifications/Notifications.slnx --no-restore
dotnet test backend/notifications/Notifications.slnx --no-build
```

Интеграционная проверка запускает экземпляр в отдельном Compose-проекте, публикует пробу и сверяет подтверждённое смещение группы с концом партиции. Её можно повторить с тем же томом.

```bash
export COMPOSE_PROJECT_NAME=notifications-smoke
docker compose up -d --build notifications
backend/notifications/tests/integration/consume-probe.sh
docker compose down
```

[Контракт](api-schema.md) · [Хранение данных](database-schema.md)

## Пользовательские уведомления

Технический consumer уже запущен через Compose по командам выше. Целевая служба читает события Kafka, определяет аудиторию через владельца, применяет настройки и создаёт задания для Telegram и мобильного push iOS/Android. Предлагается PostgreSQL с транзакционным inbox. Отказ одного канала не блокирует остальные. Unit — тихие часы и срок, integration — повтор события и временный отказ одного канала.

[API](api-schema.md) · [Данные](database-schema.md) · [Карта бэкенда](../../../docs/backend-plan.md)
