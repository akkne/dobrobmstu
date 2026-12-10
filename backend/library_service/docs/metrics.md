# Контроль импорта и доставки

Показатели доступны оператору через структурированные журналы, `dotnet LibraryService.dll import-report` и Kafka.

| Показатель | Источник и поля | Запрос и проверка |
| --- | --- | --- |
| Импортированные и отклонённые карточки | PostgreSQL, поля `imported`, `withdrawn`, `rejected[].reason` | Сравнить отчёт до и после поставки. Повтор той же выборки сохраняет числа |
| Очередь и возраст старейшего события | PostgreSQL outbox, поля `pending`, `oldest` | Сравнить `oldest` с текущим временем UTC. При остановке Kafka возраст растёт, после восстановления очередь сокращается |
| Задержка до ACK Kafka | JSON-журнал публикации, `DelaySeconds`, `BookId`, `Version`, `TopicPartitionOffset` | Отфильтровать записи `Catalog event ... published`. После восстановления Kafka у ожидавшего события видно время в outbox |
| Отставание проекции | Kafka, топик `library.events.v1`, группа `ai-context-v1`, раздел и `LAG` | `kafka-consumer-groups.sh --bootstrap-server kafka:9092 --group ai-context-v1 --describe`. После импорта лаг должен вернуться к нулю |

[Команды оператора и проверки отказов](README.md#отзыв-и-восстановление) · [Каталог метрик проекта](../../../docs/metrics.md)
