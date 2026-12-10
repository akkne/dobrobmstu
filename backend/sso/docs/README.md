# Микросервис SSO

SSO управляет пользователями, паролями, ролями и сессиями. Исходники находятся в [src](../src/). Среда для локальной проверки — .NET SDK 10.0.402 и PostgreSQL 17.12. [Контракт HTTP](api-schema.md) · [Модель и миграции](database-schema.md) · [Решение о границе сервиса](../../../docs/decisions/0006-sso-service.md)

## Запуск

В корне клона скопируйте `.env.example` в `.env`, если локального файла ещё нет. Задайте случайный `SSO_DB_PASSWORD`. Значения `SSO_DB_NAME` и `SSO_DB_USER` используются при создании пустого тома. По умолчанию почта отключена.

```bash
docker compose --project-directory . -f infra/compose/compose.yaml up -d --build api-gateway
curl -f http://localhost:8000/health/ready
```

Compose сохраняет БД в томе sso-data и выполняет миграции перед стартом HTTP. На хосте запросы принимает [API Gateway](../../api_gateway/docs/README.md), его порт задаёт `GATEWAY_PORT`. Для запуска напрямую экспортируйте значения из доверенного .env в окружение процесса и задайте `SSO_DB_HOST`, `SSO_DB_PORT` для своего PostgreSQL. SSO проверяет параметры подключения при старте. Задайте все пять переменных `SSO_DB_*` или передайте полную строку `ConnectionStrings__Sso`, которая имеет приоритет. Выполните `dotnet run --project backend/sso/src -- migrate`, затем `dotnet run --project backend/sso/src --urls http://127.0.0.1:8001`.

Образ PostgreSQL 17 задаёт общий параметр `POSTGRES_IMAGE`. После загрузки Docker автоматически поднимает базу и SSO; контейнер миграций остаётся завершённым. [Проверка восстановления](../../../infra/README.md#образы-postgresql-и-восстановление-после-перезагрузки).

Первого администратора создаёт оператор. Задайте `SSO_ADMIN_EMAIL` и `SSO_ADMIN_PASSWORD` в окружении оболочки и выполните `docker compose --project-directory . -f infra/compose/compose.yaml run --rm -e SSO_ADMIN_EMAIL -e SSO_ADMIN_PASSWORD sso create-admin`. Повтор для занятого адреса завершается ошибкой. При публичной регистрации пользователь выбирает роль студента или преподавателя.

## Учебные данные

На втором шаге регистрации SSO проверяет введённую группу через Portal Service. Compose задаёт `StudyGroupCatalog__BaseUrl=http://portal-service:8080`. Для прямого запуска настройте адрес работающего Portal Service, например `StudyGroupCatalog__BaseUrl=http://127.0.0.1:8004`. Учебные данные можно заполнить и изменить после входа. Прежняя регистрация API с отображаемым именем поддерживается для старых клиентов. [HTTP-контракт](api-schema.md#учебные-данные) · [Запуск справочника](../../portal_service/docs/README.md)

## Тестовая почта

`SSO_EMAIL_ENABLED=false` разрешает локальный вход без почты. Запрос письма подтверждения отвечает 202 без выпуска кода. Для проверки подтверждения почты установите `true` и пересоздайте SSO командой `docker compose --project-directory . -f infra/compose/compose.yaml up -d sso`. Мок платёжного сервиса сохраняет письма в локальном ящике PostgreSQL. Для просмотра письма синтетического пользователя откройте psql:

```bash
docker compose --project-directory . -f infra/compose/compose.yaml exec sso-db sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB"'
```

```sql
SELECT m."Token", a."Purpose", a."ExpiresAt"
FROM "MockPaymentMailbox" m JOIN "EmailActions" a ON a."Id" = m."EmailActionId"
WHERE m."Recipient" = 'student@example.test';
```

Передайте код VerifyEmail в `/email/confirm`. [Тела и сроки](api-schema.md)

## Проверки из корня

Для integration задайте `SSO_TEST_CONNECTION` на отдельный тестовый сервер PostgreSQL с правом создавать БД. Например, для настроенного локального сокета можно использовать `Host=/tmp;Username=sso_test;Database=postgres`. Каждый тест создаёт БД со случайным именем. Команды для CI и локальной проверки:

```bash
dotnet restore backend/sso/Sso.sln
dotnet format backend/sso/Sso.sln --no-restore --verify-no-changes
dotnet build backend/sso/Sso.sln --no-restore
dotnet test backend/sso/Sso.sln --no-build
docker compose --project-directory . -f infra/compose/compose.yaml config --quiet
```

Для диагностики серверной ошибки сопоставьте requestId ответа с журналом SSO.

## Привязка и восстановление через Telegram

Вошедший пользователь выбирает «Подключить Telegram». SSO выдаёт ссылку с одноразовым кодом на десять минут. Бот предъявляет код при команде `/start`, затем сохраняет язык, выбранную группу и шаг настройки в SSO. Интеграционный тест проверяет конкурирующие погашения, сохранение настроек и отзыв доступа.

[API](api-schema.md) · [Данные](database-schema.md) · [Карта бэкенда](../../../docs/backend-plan.md)

Привязку личного чата и отдельные полномочия чтения Telegram включает пара `Telegram__BotName` и `Telegram__ServiceKey`. В Compose это `TELEGRAM_BOT_NAME` и `TELEGRAM_SERVICE_KEY`. [HTTP и состояние привязки](api-schema.md#привязка-telegram)

Для проверки восстановления привяжите тестовый аккаунт к боту, выйдите из портала, выберите «Забыли пароль» и откройте бота. Запросите ссылку, задайте новый пароль на HTTPS-странице и войдите повторно. Проверьте отказ при повторном использовании ссылки, истечение через 10 минут и завершение старых сеансов. В чате без привязки бот предложит форму ИТ-поддержки. [Контракт восстановления](api-schema.md#восстановление-пароля) · [Настройка бота](../../telegram_bot/docs/README.md)

Административная сводка показывает агрегаты по ролям, состоянию аккаунтов и активным привязкам Telegram. [Метрики](metrics.md)
