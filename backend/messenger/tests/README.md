# Проверки Messenger

В отдельном тестовом Compose-проекте задайте параметры из [паспорта](../docs/README.md) и отключите подтверждение почты SSO. Команды для Bash из корня репозитория

```bash
export COMPOSE_PROJECT_NAME=messenger-test
export COMPOSE_FILE=infra/compose/compose.yaml:infra/compose/compose.messenger.yaml:infra/compose/tests/messenger/compose.yaml
export GATEWAY_PORT=18080
docker compose --project-directory . config --quiet
docker compose --project-directory . up -d --build api-gateway
# Укажите пароль администратора тестовой MongoDB из .env.
read -rs -p "Mongo admin password: " MESSENGER_TEST_ADMIN_PASSWORD
export MESSENGER_TEST_MONGO="mongodb://messenger_admin:${MESSENGER_TEST_ADMIN_PASSWORD}@$(docker compose --project-directory . port messenger-mongo 27017)/?authSource=admin&directConnection=true&replicaSet=messenger"
export MESSENGER_TEST_REDIS="$(docker compose --project-directory . port messenger-redis 6379)"
dotnet restore backend/messenger/Messenger.slnx
dotnet format backend/messenger/Messenger.slnx --no-restore --verify-no-changes
dotnet build backend/messenger/Messenger.slnx --no-restore
dotnet test backend/messenger/Messenger.slnx --no-build
python3 tests/messenger_flow.py "http://localhost:$GATEWAY_PORT" --service "http://$(docker compose --project-directory . port messenger 8080)"
```

Интеграционный тест создаёт БД с уникальным именем и удаляет её по завершении. Он дважды применяет индексы, проверяет одновременные команды, последовательности, конфликт ключа, пагинацию, квитанции и изменение членства при заполненном Redis. Сквозная проверка регистрирует три тестовых аккаунта через SSO, отправляет команды через Gateway и Kafka, проверяет историю от имени получателя, отказы для постороннего и прирост счётчика сохранений на единицу.

[Запрос без сессии для HTTP Client](integration/access.http) · [Контракт](../docs/api-schema.md)

Для проверки WebSocket установите `websockets==17.4` в тестовое окружение Python и выполните `python3 tests/messenger_websocket.py "http://localhost:$GATEWAY_PORT"`. Проверка открывает два устройства получателя и по одному соединению автора и постороннего.
