# HTTP API шлюза

Шлюз сохраняет методы, пути и параметры запроса для разделов `/users`, `/session`, `/sessions`, `/password`, `/email` и `/admin/users` под общим префиксом `/api/v1`. Заголовки Authorization, Cookie и Accept-Language, а также тело запроса доходят до SSO. Клиент получает его HTTP-статус, тело, Set-Cookie и Cache-Control. Для cookie браузера используется HTTPS. Список операций, правила доступа и примеры приведены в [контракте SSO](../../sso/docs/api-schema.md).

`GET /health/ready` передаёт результат проверки готовности SSO, включая 503 при недоступности PostgreSQL. Для пути вне настроенных маршрутов шлюз возвращает 404.

При ошибке подключения шлюз отвечает 502 с кодом `upstream_unavailable`, при истечении 30 секунд без активности — 504 с кодом `upstream_timeout`. Ответ содержит `code`, `message` и `requestId`. Заголовок Accept-Language выбирает русский (по умолчанию) или английский язык сообщения. Пример для `Accept-Language: en`

```json
{"code":"upstream_unavailable","message":"The service is unavailable.","requestId":"trace-7"}
```

Раздел `/api/v1/assistant/{**rest}` направляется в AI Call Service с сохранением Authorization, Cookie и Accept-Language. `/health/assistant/ready` направляется в его `/health/ready`; прежний `/health/ready` проверяет SSO. [Контракт помощника](../../ai_call_service/docs/api-schema.md). Таймаут AI-кластера — 5 минут, адрес задаётся `GATEWAY_AI_URL` в Compose. Без AI overlay эти пути дают ошибку недоступности upstream.

Внешний раздел `/api/v1/live-rooms/{**rest}` передаётся сервису конференций. В конфигурации лекций в Compose адрес назначения — http://live-lectures:8080. [Контракт онлайн-лекций](../../../docs/live-lectures/API.md)

Более специфичный маршрут сообщений направляется непосредственно в chat-service. Служебные методы проверки допуска и применения ревизий доступны только внутри сети. [API микросервиса чата](../../chat_service/docs/api-schema.md)

Раздел `/api/v1/notifications` обслуживает [Notifications](../../notifications/docs/api-schema.md). Маршрут `/api/v1/users/me/telegram-link` обслуживает [SSO](../../sso/docs/api-schema.md#привязка-telegram).

## Временный локальный фасад портала (`portal-service`)

В базовой конфигурации маршруты `/api/v1/groups/{**rest}`, `/api/v1/academic/{**rest}`, `/api/v1/teachers/{**rest}`, `/api/v1/directory/{**rest}`, `/api/v1/rooms/{**rest}`, `/api/v1/requests/{**rest}`, `/api/v1/planner/{**rest}`, `/api/v1/me/{**rest}`, `/api/v1/messenger/{**rest}`, `/api/v1/news/{**rest}`, `/api/v1/notes/{**rest}`, `/api/v1/tickets/{**rest}`, `/api/v1/retakes/{**rest}`, `/api/v1/group-events/{**rest}`, `/api/v1/group-posts/{**rest}`, `/api/v1/meetings/{**rest}`, `/api/v1/teams/{**rest}` и `/api/v1/search/{**rest}` направляются в кластер `portal` (`http://127.0.0.1:8006` локально, `http://portal-service:8080` в Compose). [Контракт Portal Service](../../portal_service/docs/api-schema.md)

## Учебные сервисы

Маршруты `/api/v1/planner/teaching/{**rest}` направляются в Planner. [Кабинет преподавателя](../../planner/docs/api-schema.md#календарь-преподавателя)

В базовом Compose публичные маршруты ЛКС обслуживает фасад portal-service. При подключении infra/compose/compose.academic.yaml шлюз выбирает владельцев из таблицы.

| Путь под /api/v1 | Сервис |
| --- | --- |
| /academic, /admin/academic, /groups, /offerings, /teachers, /directory и их дочерние пути | Academic Directory |
| /groups/{groupId}/schedule, /rooms, /requests, /admin/scheduling | Scheduling |
| /planner и /me/calendar | Personal Planner |

Точный маршрут расписания имеет приоритет перед общим маршрутом группы. Сервис-владелец получает исходный путь, параметры и сессию. Внутренние методы AI Context доступны в сети сервисов. [Запуск учебного контура](../../../infra/README.md)

## Команды Messenger

При `Messenger__Enabled=true` шлюз проверяет сессию через `GET /api/v1/users/me`. Идентификатор инициатора в Kafka берётся из профиля SSO. `POST /api/v1/messenger/conversations` требует заголовок `Idempotency-Key`, а `PUT /api/v1/messenger/conversations/{id}/messages/{clientMessageId}` использует идентификатор сообщения из пути. После подтверждения Kafka с `acks=all` шлюз возвращает 202, JSON `{"commandId":"…"}` и заголовок `Location` с адресом результата. Чтение диалогов, истории и результата обслуживает Messenger через YARP. [Контракт Messenger](../../messenger/docs/api-schema.md)

Тело с неизвестными полями даёт 400 `invalid_input`. Отсутствующая или просроченная сессия даёт 401 `unauthorized`. Сбой проверки профиля даёт 503 `sso_unavailable`, ошибка доставки в Kafka — 503 `broker_unavailable`. При потере подтверждения клиент может повторить тот же запрос с прежним ключом. Включённый маршрут направляет весь раздел переписки в Messenger, в том числе запросы по устаревшим путям фасада.

С overlay `infra/compose/compose.news.yaml` публичный `/api/v1/news/{**rest}` направляется в News Service. News обрабатывает также `/api/v1/admin/news/{**rest}` и `/health/news/ready`. Выдача вложений сохраняет Range и Content-Range. [Контракт News](../../news/docs/api-schema.md).

## Навигация по кампусу

Gateway направляет `/api/v1/routing/{**rest}` в кластер `routing` по адресу `http://routing:8080` в базовом Compose. Сервис проверяет действующую сессию SSO и возвращает опубликованные карты, каталог и маршруты. [Контракт Routing](../../routing/docs/api-schema.md)

## Запланированные маршруты

Для News назначение и статус внешнего раздела указаны в [реестре API](../../../docs/api-schema.md).

## Classroom Reservation

Gateway направляет /api/v1/classroom-reservations и вложенные пути в кластер classroom-reservation. Сервис подключается через `infra/compose/compose.classroom.yaml` или `infra/compose/compose.academic.yaml`. [Публичный контракт](../../classroom_reservation/docs/api-schema.md)

## Обращения в службы

Оверлей [infra/compose/compose.support.yaml](../../../infra/compose/compose.support.yaml) направляет `/api/v1/support/*` в Support Service. Сервис проверяет сессию SSO и права на обращения. Служебные методы AI Call и AI Context остаются во внутренней сети. [Контракт Support Service](../../support_service/docs/api-schema.md)

## Состояние портала

| Метод и путь | Доступ и вход | Результат |
| --- | --- | --- |
| `GET /api/v1/admin/operations/traffic` | Роль admin, `days=1,7,30`, по умолчанию 1 | Счётчики HTTP по операции и исходу, верхняя граница p95 по группе, последние ответы 5xx с идентификатором запроса. Включает границы периодов и начало наблюдения |
| `GET /api/v1/admin/operations/health` | Роль admin | Текущая готовность настроенных сервисов, статус HTTP и задержка проверки, если был ответ |
| `GET /api/v1/admin/operations/activity` | Роль admin | Уникальные аккаунты по последней роли и разделу за 7 и 30 календарных дней, включая текущий день UTC. Признак неполного сбора и начало наблюдения |
| `POST /api/v1/portal-activity` | Действующая сессия, JSON `{section}` со значением portal, schedule, calls, assistant, support или news | 204. Записывает факт использования клиентом под текущей ролью |

`GET /api/v1/admin/operations/sources/{source}` требует роль admin. Доступны фиксированные источники `library`, `context` и `integrations`. Настройки сетевых адресов поступают из Compose. Неизвестный или ненастроенный источник даёт 404, недоступный — 503. Внутренние маршруты владельцев наружу не пересылаются.

Шлюз направляет `/api/v1/academic/me/grades` и `/api/v1/academic/gradebook/*` в [Academic Directory](../../academic_directory/docs/api-schema.md). `GET /api/v1/admin/scheduling/lessons` использует маршрут администратора Scheduling.
