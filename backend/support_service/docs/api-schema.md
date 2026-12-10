# API Support Service

Шлюз публикует пути ниже под `/api/v1/support` после включения [оверлея](../../../infra/compose/compose.support.yaml). Оверлей [заявок на доступ](../../../infra/compose/compose.support-access.yaml) публикует только `/access-requests` и `/staff/tickets`. Для остальных операций нужна активная сессия SSO (Bearer или cookie). JSON-ответы не кэшируются.

| Метод и путь | Вход | Результат |
| --- | --- | --- |
| `POST /tickets` | `Idempotency-Key` как UUID, JSON с `service`, `location`, `description` | `202`, карточка после записи черновика и задания |
| `GET /tickets` | `cursor` необязателен. `limit` по умолчанию 50, от 1 до 100 | `200`, `{items,nextCursor}` только по текущему владельцу, свежие первыми |
| `POST /tickets/{id}/decision` | JSON `{"decision":"keep"}` или `{"decision":"withdraw"}` | `200`, итоговая карточка после фиксации |
| `POST /access-requests` | Публичный. `Idempotency-Key` как UUID, JSON с `contactEmail` и `description` | `201`, квитанция `{id}` после записи в очередь |
| `GET /staff/tickets` | Роль `admin`; те же параметры страницы | `200`, очередь подтверждённых обращений |
| `GET /health/ready` | Внутренний порт Support Service без префикса | `200`, если PostgreSQL отвечает |

`service` принимает `academic`, `it`, `facilities`, `library`. После удаления крайних пробелов длина `location` от 1 до 120, `description` от 1 до 400 символов. Карточка содержит `id`, `service`, `location`, `description`, `status`, `createdAt`, `decidedAt` и `advice`. Поля решения и справки могут быть `null`. В справке есть `textRu`, `textEn`, а при наличии подходящего документа ещё `documentId`, `documentVersion`, `titleRu`, `titleEn`.

Создание переводит карточку в `awaiting_ai`. При ответе AI Call она переходит в `ai_answered`; после трёх ошибок в `ai_unavailable`. Решение из двух этих состояний переводит её в `kept` или `withdrawn`. Отозванная карточка исключается из истории, а её возврат при повторе команды содержит `null` в месте, описании и справке.

Повтор запроса с тем же ключом и теми же данными возвращает текущее состояние исходной карточки. Изменённые данные с прежним ключом дают `409 idempotency_conflict`. Повтор одного решения возвращает сохранённый результат. Преждевременное или противоположное решение даёт `409 decision_conflict`. Для чужого и отсутствующего ID ответ одинаковый, `404 ticket_not_found`. Ошибки содержат `code`, локализованное `message` и `requestId`.

Для заявки на доступ укажите корректный `contactEmail` длиной до 254 и описание от 1 до 400 символов. Адрес используется для ответа и не проверяется по учётным записям. Заявка сразу получает `service=it` и `status=kept`. В служебной очереди такая карточка содержит `contactEmail`; `location` и `advice` равны `null`. Лимит подачи — 30 запросов в минуту на экземпляр сервиса. Превышение даёт `429 rate_limited`. Повтор с тем же ключом и данными возвращает исходный ID.

## Сообщения Kafka

| Топик | Значение | Назначение |
| --- | --- | --- |
| `support.advice-requested.v1` | `{eventId,attempt}`, попытка от 1 до 3 | Support Service → группа `support-advice-v1` → внутренний HTTP в AI Call |
| `support.ticket-kept.v1` | `{eventId,attempt:0}` | Support Service → будущие подписчики после фиксации решения |

Ключ обоих сообщений — UUID обращения, значение — JSON. Для повторной публикации одной записи outbox сохраняется `eventId`. Подписчик применяет результат только к текущей попытке черновика и фиксирует offset после подтверждения транзакции. При необходимости обработчик создаёт следующую запись outbox с временем повтора. Тексты и реквизиты пользователя передаются только по HTTP по назначению. [Внутренний контракт AI Call](../../ai_call_service/docs/api-schema.md)

## Рабочая очередь

Пути указаны относительно `/api/v1/support`. Служебные операции требуют роли `admin`. Клиентская переписка доступна только владельцу подтверждённого обращения и только через полный оверлей Support.

| Метод и путь | Вход | Результат |
| --- | --- | --- |
| `GET /staff/work` | `view` = attention, all, open, mine, unassigned, overdue, access или awaiting_reply. Необязательные `status`, `service`, `priority`, `search`, `from`, `to`, `offset`, `limit` | 200 `{items,total,nextOffset,updatedAt}`. Период относится к поступлению в очередь. Поиск по UUID обращения или связанной карточки, части контакта, места, корпуса или темы |
| `GET /staff/overview` | `days` = 1 (по умолчанию), 7 или 30 | 200, рабочие счётчики сейчас и два смежных одинаковых периода. [Определения](metrics.md#рабочая-очередь) |
| `GET /staff/work/{id}` | Необязательный `before` с ревизией | 200 `{ticket,history,beforeRevision}`, до 100 событий в хронологическом порядке |
| `POST /staff/work/{id}` | `Idempotency-Key` как UUID, JSON с `revision`, `action` и параметрами действия | 200, обновлённая карточка и последние события. Устаревшая ревизия даёт `409 work_conflict` |
| `GET /tickets/{id}/thread` | Необязательный `before` | 200, карточка и публичные события. Чужой, отозванный, неподтверждённый или отсутствующий ID даёт 404 |
| `POST /tickets/{id}/thread` | UUID команды, текущая `revision`, `action` = requester_reply, resolved или unresolved. Для ответа требуется `text` | 200, карточка и обновлённая публичная история |

Рабочие статусы — `new`, `in_progress`, `waiting_requester`, `closed`. Приоритет — `low`, `normal`, `high`, `urgent`. Список сортируется по убыванию приоритета, затем по времени поступления и порядковому номеру. По умолчанию `view=attention`, `offset=0`, `limit=50`. Размер страницы от 1 до 100.

Действия сотрудника — `assign` с `assigneeId` действующего администратора или null, `transfer` с `service`, `classify` с `priority` и необязательными `topic` и `building`, `link` с `relatedTicketId` или null, `reply`, `clarify`, `note`, `close`, `reopen`. Текст ответа, уточнения или заметки обязателен и ограничен 1500 символами. Для обращения без аккаунта используется `external_reply` с текстом после самостоятельной отправки письма. Повтор команды тем же сотрудником с идентичным входом возвращает актуальную карточку без повторной записи. Несовпадающий повтор даёт `409 idempotency_conflict`.

Карточка включает `id,service,location,description,contactEmail,status,priority,topic,building,assigneeId,relatedTicketId,revision,openedAt,replyDueAt,resolutionDueAt,firstReplyAt,closedAt,reopenCount`. Событие включает `revision,action,actorId,text,value,createdAt`. Контакт, исполнитель, связь, автор и служебное значение в публичной переписке равны null. Служебные заметки и события назначения, маршрутизации, классификации и связывания отсутствуют в публичной истории.
