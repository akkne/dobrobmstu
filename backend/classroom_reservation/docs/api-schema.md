# API Classroom Reservation

Публичный префикс `/api/v1/classroom-reservations`. Все операции требуют сессию преподавателя или администратора. Шлюз направляет запрос в Classroom Reservation, который передаёт Scheduling реквизиты сессии, язык и ключ команды.

| Метод и путь | Вход | Успех |
| --- | --- | --- |
| GET /availability | from, to, необязательные capacity, equipment, cursor, limit | 200, {items,nextCursor}, карточки id, label, capacity, equipment |
| POST / | JSON {roomId,startsAt,endsAt}, заголовок Idempotency-Key | 201, {id,roomId,startsAt,endsAt,status} и поля заявки Scheduling. status=approved |
| GET /rooms/{roomId}/schedule | from, to, необязательные cursor и limit | 200, {items,nextCursor}. Элементы содержат kind (lesson либо reservation), startsAt, endsAt |

Интервалы полуоткрытые, до 24 часов, с явным смещением ISO 8601. Начало при бронировании должно быть в будущем. Размер страницы от 1 до 100. Повтор того же тела с прежним ключом возвращает сохранённую бронь. После 201 расписание аудитории сразу включает интервал брони, а подбор исключает занятую аудиторию. Границы интервалов в календаре могут выходить за запрошенный период, если пересекают его.

Ошибки содержат code, message (RU, либо EN по Accept-Language) и requestId. 400 invalid_input, 401 invalid_session, 403 forbidden, 404 not_found, 409 room_unavailable или idempotency_conflict, 503 owner_unavailable. Доступность из поиска проверяется повторно при записи.

Сервис вызывает GET /api/v1/rooms и внутренние операции Scheduling POST /internal/v1/classroom-reservations и GET /internal/v1/classroom-reservations/rooms/{roomId}/schedule. [Контракт Scheduling](../../scheduling/docs/api-schema.md)
