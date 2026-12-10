# HTTP API Portal Service v1

Базовый путь `/api/v1`, дата сверки 2026-12-10, обработчики: [`app.py`](../src/portal_service/http/app.py). Все защищённые маршруты проверяют сессию через `GET {PORTAL_SSO_ORIGIN}/api/v1/users/me` с приоритетом `Authorization: Bearer ...` над cookie `__Host-sso`.

| Группа | Маршруты | Особенности контракта |
| --- | --- | --- |
| Готовность | `GET /health/ready` | Проверяет доступность SQLite и возвращает `{"status":"ready"}` |
| Справочник | `GET /academic/me`, `GET, PUT /academic/me/group`, `GET /groups`, `GET /groups/{id}`, `GET /teachers`, `GET /directory/rooms/{id}` | Группы из настроенной выгрузки. У пользователя без выбранной группы `selectedGroupId` равен `null`. Лимит каталога до 2000 записей |
| Расписание и брони | `GET /groups/{id}/schedule`, `GET /rooms`, `GET/POST /requests`, `GET /requests/{id}`, `POST /requests/{id}/decision`, `POST /requests/{id}/cancel` | `Idempotency-Key`, `revision`, `409 room_unavailable` и `409 concurrent_update` |
| Планировщик | `GET/POST /planner/tasks`, `PATCH/DELETE /planner/tasks/{id}`, `PUT /planner/tasks/{id}/reminder`, `GET/POST /planner/events`, `DELETE /planner/events/{id}`, `GET/PUT /planner/preferences`, `GET/DELETE /planner/study-blocks`, `POST /planner/proposals`, `POST /planner/proposals/{id}/confirm` | Оптимистичная блокировка `revision` и `Idempotency-Key` при подтверждении плана |
| Мессенджер | `GET /messenger/conversations`, `GET /messenger/conversations/{id}/messages`, `PUT /messenger/conversations/{id}/messages/{clientMessageId}`, `POST /messenger/conversations/{id}/read` | Идемпотентная отправка по `clientMessageId`, `409 message_conflict` при изменении текста. Новые диалоги создаёт [Messenger](../../messenger/docs/api-schema.md) |
| Новости | `GET /news` | Публичные публикации из настроенной выгрузки. Помощник обслуживается [AI Call Service](../../ai_call_service/docs/README.md) |
| Рабочее пространство | `GET/POST /notes`, `PATCH/DELETE /notes/{id}`, `GET/POST /tickets`, `GET /retakes`, `POST /retakes/requests`, `POST /retakes/requests/{id}/decision`, `GET/POST /group-posts`, `GET /meetings`, `PUT /meetings/{id}`, `POST /meetings/{id}/state`, `GET /teams`, `GET /search` | Заметки, обращения в службы, пересдачи, объявления старосты, ссылки на конференции и поиск |


## Проверка названия группы

SSO вызывает `POST /internal/v1/study-groups/resolve` в сети сервисов до создания аккаунта и при сохранении его учебных данных. Тело `{"group":"иу5 – 12/4"}` содержит название длиной до 128 символов. Точное совпадение имеет приоритет. При сопоставлении введённого названия справочник применяет Unicode NFKC, убирает пробелы, игнорирует регистр и приводит варианты дефиса к `-`. Успех возвращает `200 {"id":"ИУ5-12/4","name":"ИУ5-12/4"}`. Без однозначного совпадения ответ — `204`.

Публичный `GET /api/v1/study-groups` до входа возвращает все варианты в `{"groups":[{"id":"ИУ5-12/4","name":"ИУ5-12/4","faculty":"ИУ","department":"ИУ5"}]}`. Неопределённый факультет или кафедра имеет значение `null`. Пустой серверный массив даёт пустой список. При отсутствии или повреждении серверной выгрузки оба маршрута возвращают `503 study_group_catalog_unavailable`. Маршрут resolve доступен внутри сети сервисов и обрабатывает только название группы. [Источник данных](README.md)

## Вложения Portal Service

В `PUT /api/v1/messenger/conversations/{conversationId}/messages/{clientMessageId}` файл можно передать как `attachmentName` и `attachmentBase64`. Максимальный размер исходного файла — 256 КиБ. Имя не содержит компонентов пути. Для сообщения с файлом текст можно оставить пустым. Повтор с изменённым файлом или именем возвращает `409 message_conflict`.

`GET /api/v1/messenger/conversations/{conversationId}/messages/{messageId}/attachment` возвращает `{name, base64}` владельцу диалога. Если у старого сообщения сохранено только имя, или запрашивается чужой файл, сервер возвращает 404. Имя, текст и содержимое не включаются в журналы приложения.

События группы доступны по `GET /group-events?groupId=…`. Создание `POST /group-events` разрешено старосте указанной группы, удаление `DELETE /group-events/{id}` доступно автору. Тело создания содержит `title`, `day`, `start`, `end` и `groupId`. Личные события рабочего календаря обслуживает Planner.

Выбор группы хранится отдельно для каждого пользователя. Gateway направляет точный маршрут `/api/v1/academic/me/group` в Portal Service и в учебном стеке. GET возвращает `{selectedGroupId}` с nullable-значением. PUT принимает имя из выгрузки или ID группы, доступной в Academic Directory. Адрес Directory задаёт `PORTAL_DIRECTORY_ORIGIN` в академическом оверлее.
