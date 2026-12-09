# Метрики Scheduling

Эксплуатационные показатели доступны агрегатами в собственной PostgreSQL. Для произвольного периода подставьте границы вместо последних 24 часов. Дашборд и экспорт метрик обслуживает общий стенд.

| Показатель | Источник и метки | Проверка |
| --- | --- | --- |
| Подтверждённые переносы и конфликты решений | Outbox, type=BookingApproved или BookingConflict, data.kind=transfer или booking, occurredAt. Считать зафиксированное решение один раз | Одобрить перенос, повторить ключ. В результате один BookingApproved с kind=transfer |
| Очередь издателя | Outbox с пустым PublishedAt. Количество и возраст первой записи | При остановленном брокере выполнить импорт. После восстановления PublishedAt заполняется |

```sql
SELECT "Payload"::jsonb->>'type' AS outcome,
       "Payload"::jsonb->'data'->>'kind' AS kind,
       count(*) AS decisions
FROM "Outbox"
WHERE "EntityType" = 'request'
  AND "Payload"::jsonb->>'type' IN ('BookingApproved','BookingConflict')
  AND ("Payload"::jsonb->>'occurredAt')::timestamptz >= now() - interval '24 hours'
GROUP BY 1, 2;

SELECT count(*) AS pending,
       now() - min(("Payload"::jsonb->>'occurredAt')::timestamptz) AS oldest_age
FROM "Outbox" WHERE "PublishedAt" IS NULL;
```

Показатель конфликтов учитывает окончательный статус заявки при решении администратора. HTTP-отказы за устаревшую ревизию и ошибку ввода имеют собственные машинные коды. Идентификаторы групп, пользователей и объектов не входят в метки агрегатов. [Общий каталог](../../../docs/metrics.md)
