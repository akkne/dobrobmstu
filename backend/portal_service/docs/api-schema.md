# HTTP API Portal Service v1

Базовый путь `/api/v1`, дата сверки 2026-12-10, обработчики: [`app.py`](../src/portal_service/http/app.py). Все защищённые маршруты проверяют сессию через `GET {PORTAL_SSO_ORIGIN}/api/v1/users/me` с приоритетом `Authorization: Bearer ...` над cookie `__Host-sso`.

| Группа | Маршруты | Особенности контракта |
| --- | --- | --- |
| Готовность | `GET /health/ready` | Проверяет доступность SQLite и возвращает `{"status":"ready"}` |
| Справочник | `GET /academic/me`, `PUT /academic/me/group`, `GET /academic/me/grades`, `GET /groups`, `GET /groups/{id}`, `GET /teachers`, `GET /directory/rooms/{id}` | Выдача 1 098 групп МГТУ + эталонные группы и оценки |
| Расписание и брони | `GET /groups/{id}/schedule`, `GET /rooms`, `GET/POST /requests`, `GET /requests/{id}`, `POST /requests/{id}/decision`, `POST /requests/{id}/cancel` | `Idempotency-Key`, `revision`, `409 room_unavailable` и `409 concurrent_update` |
| Планировщик | `GET/POST /planner/tasks`, `PATCH/DELETE /planner/tasks/{id}`, `PUT /planner/tasks/{id}/reminder`, `GET/POST /planner/events`, `DELETE /planner/events/{id}`, `GET/PUT /planner/preferences`, `GET/DELETE /planner/study-blocks`, `POST /planner/proposals`, `POST /planner/proposals/{id}/confirm` | Оптимистичная блокировка `revision` и `Idempotency-Key` при подтверждении плана |
| Мессенджер | `GET /messenger/conversations`, `GET /messenger/conversations/{id}/messages`, `PUT /messenger/conversations/{id}/messages/{clientMessageId}`, `POST /messenger/conversations/{id}/read` | Идемпотентная отправка по `clientMessageId`, `409 message_conflict` при изменении текста |
| Новости и помощник | `GET /news`, `POST /assistant/questions` | Публичные новости и ответы помощника `{text, sources, action}` |
| Рабочее пространство | `GET/POST /notes`, `PATCH/DELETE /notes/{id}`, `GET/POST /tickets`, `GET /retakes`, `POST /retakes/requests`, `POST /retakes/requests/{id}/decision`, `GET/POST /group-posts`, `GET /meetings`, `PUT /meetings/{id}`, `POST /meetings/{id}/state`, `GET /teams`, `GET /search` | Заметки, обращения в службы, пересдачи, объявления старосты, ссылки на конференции и поиск |


## Вложения Portal Service

В `PUT /api/v1/messenger/conversations/{conversationId}/messages/{clientMessageId}` файл можно передать как `attachmentName` и `attachmentBase64`. Максимальный размер исходного файла — 256 КиБ. Имя не содержит компонентов пути. Для сообщения с файлом текст можно оставить пустым. Повтор с изменённым файлом или именем возвращает `409 message_conflict`.

`GET /api/v1/messenger/conversations/{conversationId}/messages/{messageId}/attachment` возвращает `{name, base64}` владельцу диалога. Если у старого сообщения сохранено только имя, или запрашивается чужой файл, сервер возвращает 404. Имя, текст и содержимое не включаются в журналы приложения.
