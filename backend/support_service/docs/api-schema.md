# API Support Service

Шлюз публикует пути ниже под `/api/v1/support` после включения [оверлея](../../../infra/compose/compose.support.yaml). В каждом запросе обязательна активная сессия SSO (Bearer или cookie). JSON-ответы не кэшируются. Учётная запись берётся из SSO.

| Метод и путь | Вход | Результат |
| --- | --- | --- |
| `POST /tickets` | `Idempotency-Key` как UUID, JSON с `service`, `location`, `description` | `202`, карточка после записи черновика и задания |
| `GET /tickets` | `cursor` необязателен. `limit` по умолчанию 50, от 1 до 100 | `200`, `{items,nextCursor}` только по текущему владельцу, свежие первыми |
| `POST /tickets/{id}/decision` | JSON `{"decision":"keep"}` или `{"decision":"withdraw"}` | `200`, итоговая карточка после фиксации |
| `GET /staff/tickets` | Роль `admin`; те же параметры страницы | `200`, очередь подтверждённых обращений |
| `GET /health/ready` | Внутренний порт Support Service без префикса | `200`, если PostgreSQL отвечает |

`service` принимает `academic`, `it`, `facilities`, `library`. После удаления крайних пробелов длина `location` от 1 до 120, `description` от 1 до 400 символов. Карточка содержит `id`, `service`, `location`, `description`, `status`, `createdAt`, `decidedAt` и `advice`. Поля решения и справки могут быть `null`. В справке есть `textRu`, `textEn`, а при наличии подходящего документа ещё `documentId`, `documentVersion`, `titleRu`, `titleEn`.

Создание переводит карточку в `awaiting_ai`. При ответе AI Call она переходит в `ai_answered`; после трёх ошибок в `ai_unavailable`. Решение из двух этих состояний переводит её в `kept` или `withdrawn`. Отозванная карточка исключается из истории, а её возврат при повторе команды содержит `null` в месте, описании и справке.

Повтор запроса с тем же ключом и теми же данными возвращает текущее состояние исходной карточки. Изменённые данные с прежним ключом дают `409 idempotency_conflict`. Повтор одного решения возвращает сохранённый результат. Преждевременное или противоположное решение даёт `409 decision_conflict`. Для чужого и отсутствующего ID ответ одинаковый, `404 ticket_not_found`. Ошибки содержат `code`, локализованное `message` и `requestId`.

## Сообщения Kafka

| Топик | Значение | Назначение |
| --- | --- | --- |
| `support.advice-requested.v1` | `{eventId,attempt}`, попытка от 1 до 3 | Support Service → группа `support-advice-v1` → внутренний HTTP в AI Call |
| `support.ticket-kept.v1` | `{eventId,attempt:0}` | Support Service → будущие подписчики после фиксации решения |

Ключ обоих сообщений — UUID обращения, значение — JSON. Для повторной публикации одной записи outbox сохраняется `eventId`. Подписчик применяет результат только к текущей попытке черновика и фиксирует offset после подтверждения транзакции. При необходимости обработчик создаёт следующую запись outbox с временем повтора. Тексты и реквизиты пользователя передаются только по HTTP по назначению. [Внутренний контракт AI Call](../../ai_call_service/docs/api-schema.md)
