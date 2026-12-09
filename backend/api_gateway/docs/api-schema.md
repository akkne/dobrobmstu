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

Раздел `/api/v1/notifications` обслуживает [Notifications](../../notifications/docs/api-schema.md). Точный маршрут `/api/v1/users/me/telegram-link` обслуживает [Telegram Service](../../telegram_bot/docs/api-schema.md) с проверкой сессии через SSO.

## Временный локальный фасад портала (`portal-service`)

Маршруты `/api/v1/groups/{**rest}`, `/api/v1/academic/{**rest}`, `/api/v1/teachers/{**rest}`, `/api/v1/directory/{**rest}`, `/api/v1/rooms/{**rest}`, `/api/v1/requests/{**rest}`, `/api/v1/planner/{**rest}`, `/api/v1/me/{**rest}`, `/api/v1/messenger/{**rest}`, `/api/v1/news/{**rest}`, `/api/v1/notes/{**rest}`, `/api/v1/tickets/{**rest}`, `/api/v1/retakes/{**rest}`, `/api/v1/group-posts/{**rest}`, `/api/v1/meetings/{**rest}`, `/api/v1/teams/{**rest}` и `/api/v1/search/{**rest}` направляются в кластер `portal` (`http://127.0.0.1:8006` локально, `http://portal-service:8080` в Compose). [Контракт Portal Service](../../portal_service/docs/api-schema.md)

## Учебные сервисы

В базовом Compose публичные маршруты ЛКС обслуживает фасад portal-service. При подключении compose.academic.yaml шлюз выбирает владельцев из таблицы.

| Путь под /api/v1 | Сервис |
| --- | --- |
| /academic, /admin/academic, /groups, /offerings, /teachers, /directory и их дочерние пути | Academic Directory |
| /groups/{groupId}/schedule, /rooms, /requests, /admin/scheduling | Scheduling |
| /planner и /me/calendar | Personal Planner |

Точный маршрут расписания имеет приоритет перед общим маршрутом группы. Сервис-владелец получает исходный путь, параметры и сессию. Внутренние методы AI Context доступны в сети сервисов. [Запуск учебного контура](../../../infra/README.md)

## Запланированные маршруты

Для News и Messenger назначение и статус каждого внешнего раздела указаны в [реестре API](../../../docs/api-schema.md). Для команд Messenger проектируется преобразование в Kafka, для чтения — запрос к владельцу. Внутренние API контекста, погашения Telegram-ссылок и доставки остаются внутри сети.
