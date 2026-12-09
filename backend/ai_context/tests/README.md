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

## Загрузка событий на отдельном тестовом брокере

Файл JSON Lines принимает по одному исходному envelope на строку. Пример для Scheduling

```bash
cat > scheduling-events.jsonl <<'JSONL'
{"eventId":"9883023e-6833-46f9-92b5-2809e7902427","type":"LessonRescheduled","schemaVersion":1,"source":"scheduling","entityType":"lesson","entityId":"lab-1","entityVersion":1,"occurredAt":"2026-12-10T09:00:00Z","data":{"roomId":"room-310"}}
JSONL

jq -rc '(.entityType + "/" + .entityId + "|" + tojson)' scheduling-events.jsonl |
  kafka-console-producer.sh --bootstrap-server "$KAFKA_BOOTSTRAP_SERVERS" \
    --topic scheduling.events.v1 --property parse.key=true --property 'key.separator=|'
kafka-consumer-groups.sh --bootstrap-server "$KAFKA_BOOTSTRAP_SERVERS" \
  --describe --group ai-context-v1
```

Повторите отправку того же файла. После обработки lag равен нулю, в History одна версия, поиск сохраняет один документ. При отдельной проверке на Kafka 4.3.1 и Elasticsearch 8.17.10 три топика получили версии 1, 3, повтор 3, опоздавшую 2 и некорректный JSON envelope. У каждого объекта сохранилась версия 3. Команда reindex восстановила все три документа в новом индексе. При остановленном Elasticsearch группа подтвердила удаление Planner, после запуска Elasticsearch появилась метка удаления версии 4.
