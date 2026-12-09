# Проверки Planner

Из каталога `backend/planner` задайте `ConnectionStrings__Database` для отдельной тестовой PostgreSQL. Интеграционные тесты создают свои UUID и применяют миграции дважды. Записи сохраняются для диагностики.

```bash
dotnet restore PersonalPlanner.slnx
dotnet format PersonalPlanner.slnx --no-restore --verify-no-changes
dotnet build PersonalPlanner.slnx --no-restore
dotnet test PersonalPlanner.slnx --no-build
```

Модульные проверки охватывают срок на границе летнего времени, перенос относительного триггера, смежные интервалы, недельные окна, перерыв и дневной предел. Интеграционные проверки поднимают реальный HTTP pipeline Planner через TestServer, PostgreSQL, фоновые worker и издатель Kafka. HTTP-ответы SSO, Directory и Scheduling управляются тестом. Повторное чтение страницы задач проверяется до и после изменения ревизии, смены пользователя и удаления. Проверяются английские и русские ошибки, передача cookie, владение и отзыв доступа, изоляция прогресса, перенос и удаление, обработка напоминания, частичный календарь, конфликт без частичной записи и параллельный повтор подтверждения.

По умолчанию тесты поднимают протокольный mock-брокер librdkafka и проверяют отказ Redis. Для проверки с отдельным Apache Kafka и Redis передайте `PLANNER_TEST_KAFKA=host:port` и `PLANNER_TEST_REDIS=host:port`. В тестовом топике broker должен разрешать запись, чтение и автоматическое создание топика либо заранее получить `planner.events.v1`. Тест ждёт PublishedAt и читает реальные отправленные сообщения с версиями, ключом, UUID и минимальными полями. Производственные брокеры и базы для тестов не подходят.

[Проверка без сессии в HTTP Client](integration/access.http) · [Коллекция для ручного прогона](../docs/planner.postman_collection.json) · [Запуск сервиса](../docs/README.md)
