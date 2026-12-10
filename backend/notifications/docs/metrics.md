# Проверка доставки

Операционные показатели доступны агрегатами в PostgreSQL. Автоматический сбор в Grafana описан в [общем каталоге](../../../docs/metrics.md).

| Показатель | Запрос для панели эксплуатации | Проверка |
| --- | --- | --- |
| Задания по текущему исходу, шт. | `SELECT "State", count(*) FROM "Notices" WHERE "CreatedAt" >= now() - interval '1 day' GROUP BY "State"` | Повтор eventId не меняет число записей. У подтверждённой отправки State равен sent, отказ без привязки даёт unlinked |
| Попытки Telegram, шт. | `SELECT sum("Attempts") FROM "Notices" WHERE "CreatedAt" >= now() - interval '1 day'` | Одна успешно захваченная команда увеличивает Attempts один раз. Повторный claim не увеличивает значение |
| Истёкшие без отправки, шт. | `SELECT count(*) FROM "Notices" WHERE "ExpiresAt" <= now() AND "CreatedAt" >= now() - interval '1 day' AND "State" IN ('expired','pending','sending','queued')` | Истёкшая попытка больше не выдаётся |

Метки ограничены состоянием и типом. Для проверки используйте [сквозной сценарий](../../../tests/README.md) и дождитесь обработки топика результатов.


Мобильные исходы видны в структурированных записях `Mobile push for {Notice}: {Result}` и `Mobile push receipt for {Notice}: {Result}`. Идентификатор записи используется для диагностики, результат — для подсчёта по категориям. Токен, текст и адресат в сообщения журнала не входят. Сравните число попыток с числом пар NoticeId и DeviceId после повторной доставки одного Kafka-события.
