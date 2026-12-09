# Сервис онлайн-лекций

Сервис получает профиль из SSO по GET /api/v1/users/me, обрабатывает приглашения, состав и отзыв допусков. Один контроллер управляет SFU и применяет ревизии чата. [HTTP-контракт](../../../docs/live-lectures/API.md) · [Схема PostgreSQL](database-schema.md) · [MongoDB и восстановление](../../../docs/live-lectures/DATA.md)

## Запуск

Образ собирается из каталога backend/live_lectures. Compose передаёт LIVE_DB_CONNECTION для отдельной PostgreSQL 17, LIVE_SSO_ORIGIN для внутреннего адреса SSO, LIVE_PORTAL_ORIGIN для HTTPS-адреса клиентского приложения и LIVE_SIGNING_KEY для подписи ссылок и допусков. Для ключа используйте вывод openssl rand -base64 32. Сохраняйте его между перезапусками. Для межсервисного чата задайте CHAT_SERVICE_ORIGIN и общий секрет CHAT_SERVICE_KEY, одинаковый у двух сервисов. Конфигурацию чата и медиа задают [основной файл лекций](../../../compose.live.yaml) и [конфигурация SFU и TURN](../../../compose.media.yaml).

При запуске .NET 10 применяет миграции, захватывает блокировку контроллера и очищает оставшиеся медиасеансы до ответа 200 на GET /health/ready. Потеря лидерского подключения останавливает процесс. Для закрытия комнаты, выхода и отключения 202 с Retry-After означает, что барьер MongoDB или закрытие медиа ещё обрабатывается. После остановки процесса следующий контроллер продолжает работу по журналу PostgreSQL.

Сервис чата проверяет доступ через внутренние GET и POST /internal/chat-access/{roomId}. Каждый запрос передаёт X-Chat-Service-Key и реквизиты участника. Для записи через cookie передаётся Origin исходного браузерного запроса. Решение содержит ревизию комнаты и ID конкретного допуска. При отзыве контроллер отправляет PUT /internal/chat-rooms/{roomId}/barrier с revision и closed. Код 204 подтверждает запись барьера, при любом другом результате задание остаётся в PostgreSQL.

## Проверки

Укажите LIVE_TEST_CONNECTION на выделенный PostgreSQL 17 с правом создавать тестовую базу. Интеграционный тест создаёт БД со случайным именем, применяет миграции дважды, открывает HTTP-сервер с тестовым SSO и удаляет базу после проверки. Выполните в каталоге backend/live_lectures следующие команды.

```sh
dotnet restore LiveLectures.slnx
dotnet format LiveLectures.slnx --no-restore --verify-no-changes
dotnet build LiveLectures.slnx --no-restore
dotnet test LiveLectures.slnx --no-build
dotnet ef migrations has-pending-model-changes --project src
```
