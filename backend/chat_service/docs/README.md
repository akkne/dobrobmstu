# Сервис сообщений онлайн-лекций

Самостоятельное приложение на Go 1.26.12 с net/http и официальным Go-драйвером MongoDB v2.10.1 обслуживает историю, пагинацию, транзакционную отправку и применение отзывов в MongoDB. У процесса собственный Dockerfile, модуль burmalstu/chat-service с проверяемыми зависимостями в go.sum и база live_lecture_chat. LiveLectures запускается без подключения к MongoDB. Учётные записи и медиасоединения обслуживают SSO и сервис лекций.

В Compose chat-service принимает HTTP внутри сети на 8080. Маршрут сообщений опубликован через общий шлюз. Сеть chat-data соединяет чат с его MongoDB replica set. По сети chat-api сервисы обмениваются проверками допуска и ревизиями. GET /health/ready проверяет доступность записи на primary replica set и уникальные индексы. [Команды запуска](../../../docs/live-lectures/RUN.md) · [Контракт](api-schema.md) · [База](database-schema.md)

| Параметр | Назначение |
| --- | --- |
| CHAT_LISTEN_ADDR | Необязательный адрес HTTP, по умолчанию :8080 |
| LIVE_CHAT_MONGO_URI | Адрес replica set, в Compose mongodb://live-mongo:27017/?replicaSet=livechat |
| LIVE_CHAT_PASSWORD | Пароль пользователя live_chat с доступом readWrite к базе live_lecture_chat |
| LIVE_ACCESS_ORIGIN | Внутренний адрес сервиса лекций, в Compose http://live-lectures:8080 |
| CHAT_SERVICE_KEY | Общий секрет двух процессов для служебного доступа и отзыва, минимум 32 символа. Для нового окружения использовать openssl rand -hex 32. |

Из корня репозитория запустите проверки сервиса.

```bash
cd backend/chat_service
go mod download
go mod verify
test -z "$(gofmt -l src tests)"
go vet ./...
go test -race ./...
go build -o /tmp/burmalstu-chat-service ./src
```

Команда `go run ./src` поднимает HTTP-сервис на порту 8080 с указанными переменными окружения. Образ Docker содержит скомпилированный бинарный файл для Linux и системные корневые сертификаты. Процесс работает от непривилегированного пользователя.

Сквозной тест на отдельном стенде с тестовым SSO-администратором проходит через YARP, chat_service, live_lectures, SSO и MongoDB. Он проверяет содержимое, повторы, отключение, отказ чата и восстановление. [Инструкция](../../../docs/live-lectures/RUN.md)
