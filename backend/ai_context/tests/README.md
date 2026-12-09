# Проверки AI Context

Из каталога `backend/ai_context` задайте `AI_CONTEXT_TEST_DATABASE` строкой подключения Npgsql к отдельному тестовому серверу. Роль должна иметь CREATEDB. Каждый интеграционный тест создаёт БД со случайным именем, применяет EF-миграцию и удаляет собственную БД.

```bash
dotnet restore AiContext.slnx
dotnet format AiContext.slnx --verify-no-changes --no-restore
dotnet build AiContext.slnx --no-restore
dotnet test AiContext.slnx --no-build
```

| Проверка | Ожидаемый результат |
| --- | --- |
| EventReaderTests | Схема, топик, источник и Kafka-ключ проверяются, личные поля Planner отбрасываются |
| IngestionTests | Первичная/повторная миграция и соответствие снимку. Повтор, конфликт, пропуск, запоздалое событие и удаление сохраняют однозначную историю и очередь |
| RejectionReplayTests | Восстановление исходного UUID из зашифрованного архива после обновления обработчика, идемпотентный повтор |
| IndexQueueTests | Ошибка Elasticsearch оставляет задание, завершение старой записи сохраняет более новое задание. Повторная постановка восстанавливает очередь |
| QueryHttpTests | Запросы на реальном Kestrel с PostgreSQL и HTTP-двойниками SSO, владельца и поиска. Пустая выдача, рассинхронизация, скрытие, отозванная сессия, 503 и отбор пересылаемых заголовков |

[Пример запроса HTTP Client](integration/access.http) · [Тела запросов и правила выдачи](../docs/api-schema.md) · [Восстановление](../docs/database-schema.md)
