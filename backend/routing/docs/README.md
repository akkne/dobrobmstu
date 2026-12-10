# Routing Service

Routing на ASP.NET Core 10 обслуживает экран `/navigation` через API Gateway. Сервис владеет каталогом карт, геометрией и проходимостью. Academic Directory владеет учебными помещениями и их идентификаторами. Routing хранит свои данные в PostgreSQL 17 с EF Core и Npgsql. [Контракт HTTP](api-schema.md) · [Схема базы](database-schema.md)

## Данные и сценарий

ЛКС с действующей SSO-сессией запрашивает кампусы, корпуса, этажи и помещения. Планы и рассчитанные маршруты приходят из одной опубликованной ревизии. Сервер поддерживает однонаправленные проходы, переходы между этажами и корпусами одного кампуса, обычный профиль и профиль без лестниц. [Навигация в ЛКС](../../../frontend/lks/docs/campus-navigation.md)

Начальный пакет содержит Бауманский кампус, 30 корпусов, схематичный обзор и 413 аудиторий из материалов и выгрузки расписания. Номер из расписания подтверждает наличие аудитории. Координаты дверей, размеры планов, доступность и соединения графа требуют отдельных источников. По мере появления подтверждений оператор публикует планы и граф. Тестовые планы и графы лежат в `tests/integration/fixtures`. [Происхождение данных](../../../frontend/lks/docs/campus-navigation.md#открытые-сведения)

## Запуск

В базовом Compose `routing-prepare` применяет миграции и публикует начальный пакет, если Бауманский кампус ещё не опубликован. Затем запускается `routing`. База доступна только в сети сервиса. В `.env` задайте пароль `ROUTING_DB_PASSWORD`. При пустом значении локальный Compose использует `SSO_DB_PASSWORD`.

```bash
docker compose --project-directory . -f infra/compose/compose.yaml up -d --build lks
docker compose --project-directory . -f infra/compose/compose.yaml ps -a routing-prepare routing
curl --fail -H "Authorization: Bearer $ACCESS_TOKEN" http://localhost:8000/api/v1/routing/campuses
```

Вне Compose задайте `ConnectionStrings__Database` и `Routing__SsoOrigin`. Команда `initialize` применяет миграции и публикует начальный пакет. `migrate` применяет только миграции. Запуск без аргументов обслуживает HTTP.

## Добавление корпуса

1. Добавьте запись корпуса со стабильным UUID, кодом, названиями RU/EN и источником. При наличии привяжите его контур или метку к обзорному плану.
2. Добавьте по мере готовности этажи, планы, аудитории и входы. Запись об аудитории может появиться в поиске до публикации плана.
3. Нанесите узлы у дверей и на поворотах. Соедините их измеренными проходами и задайте доступность. Для межкорпусного маршрута подключите подтверждённые входы к наружным дорожкам или к переходу между зданиями.
4. Импортируйте JSON-пакет относительно действующей ревизии. Команда вернёт UUID новой ревизии. После проверки опубликуйте её. [Формат и пример](database-schema.md#импорт-и-публикация)

```bash
docker compose --project-directory . -f infra/compose/compose.yaml run --rm --no-deps \
  -v "$PWD/campus-update.json:/input/campus-update.json:ro" routing import /input/campus-update.json
docker compose --project-directory . -f infra/compose/compose.yaml run --rm --no-deps \
  routing publish <campus-id> <revision-id>
```

Публикация защищена от одновременного изменения активной ревизии. Для отката сформируйте новый пакет на текущей базе с проверенными данными и сохраните действующие ограничения проходов. HTTP-запросы учитываются штатным измерением ASP.NET Core. [Каталог метрик портала](../../../docs/metrics.md#панель-эксплуатации-и-нагрузки)

## Проверки

Укажите `ROUTING_TEST_DATABASE` для отдельного PostgreSQL 17. Интеграционные тесты создают и удаляют собственные временные базы, дважды применяют миграции, сверяют модель со снимком и проверяют API, профили маршрута и конкурирующие публикации.

```bash
dotnet restore backend/routing/Routing.slnx
dotnet format backend/routing/Routing.slnx --no-restore --verify-no-changes
dotnet build backend/routing/Routing.slnx --no-restore
dotnet test backend/routing/Routing.slnx --no-build
```
