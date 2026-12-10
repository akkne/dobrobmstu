# HTTP и события Scheduling

В таблице публичные пути указаны относительно `/api/v1`. Каждый запрос передаёт действующую сессию в SSO. Scheduling передаёт только Authorization и cookie `__Host-sso` на настроенные адреса SSO и Directory. Переадресации отключены.

| Метод и путь | Доступ и вход | Успех |
| --- | --- | --- |
| GET /schedule-catalog/groups/schedule?group={name} | Действующая сессия SSO, from и to, до 92 суток | 200 `{items}`; повторяющиеся занятия группы разворачиваются в выбранном интервале. Элемент включает группу, ФИО преподавателей, аудиторию и тему |
| GET /schedule-catalog/teachers | Действующая сессия SSO | 200 `{items}` преподавателей с детерминированным id и displayName |
| GET /schedule-catalog/teachers/{id}/schedule | Действующая сессия SSO, from и to, до 92 суток | 200 `{items}` с занятиями преподавателя и названием группы |
| GET /groups/{id}/schedule | Действующий доступ Directory, from, to, до 92 суток | 200 `{items,nextCursor}`, элементы содержат id, title, startsAt, endsAt, room (название либо null), roomId, status, revision, offeringId, lessonKind, deliveryMode. Три последних поля допускают null. Сначала ближайшие по времени начала |
| GET /rooms | teacher или admin, from, to, capacity (минимум), equipment (коды через запятую или повтор параметра) | 200 `{items,nextCursor}`, свободные зарегистрированные помещения с id, label, capacity, equipment |
| PUT /admin/scheduling/rooms/{id} | admin. Перечитать карточку из Directory | 200, актуальная копия карточки для поиска |
| PUT /admin/scheduling/lessons/{id} | admin. title, groupIds, startsAt, endsAt, revision (0 при создании), необязательные subgroupIds, roomId, teacherAccountId (UUID SSO), offeringId, seriesId вместе с recurrenceAt | 201 при создании, 200 при обновлении. Проверка аудитории и всех групп. Необязательные `lessonKind` (`lecture`, `seminar`, `practice`) и `deliveryMode` (`onsite`, `online`) записываются при передаче значения. Пропущенные поля сохраняют прежние значения. Перенос сохраняет id. Повторный импорт тех же данных с текущей ревизией сохраняет версию |
| POST /admin/scheduling/lessons/{id}/cancel | admin, revision | 200, cancelled. Аудитория освобождается. Восстановление — PUT с текущей ревизией |
| GET /requests | Действующая сессия. cursor и limit | Только заявки текущего владельца, от новых к старым, items в формате карточки и nextCursor |
| POST /requests | teacher, kind=booking или transfer, roomId, startsAt, endsAt. Для transfer обязателен lessonId, назначение teacherAccountId и действующий доступ к занятию | 201, полная заявка со статусом pending и revision=1 |
| GET /requests/{id} | Автор или admin | 200, id, kind, authorId, lessonId, roomId, startsAt, endsAt, status, revision, reason, decidedBy, decidedAt |
| POST /requests/{id}/decision | admin, decision=approve или reject, revision, необязательный reason до 500 символов | 200, approved или rejected. При пересечении либо изменившемся занятии сохраняются conflict и причина, ответ 409 |
| POST /requests/{id}/cancel | Автор ожидающей заявки, revision | 200, cancelled |

Время — ISO 8601 с явным смещением и точностью до микросекунды. Интервалы полуоткрытые, начало должно предшествовать концу. Подбор аудитории, заявка и экземпляр занятия допускают до 24 часов. Занятие попадает в выдачу, если пересекает заданный период. Списки принимают limit (1–100, по умолчанию 50) и cursor (смещение в текущей выборке). ID учебных объектов состоят из 1–128 букв ASCII, цифр, дефисов и подчёркиваний.

Для всех PUT и POST требуется `Idempotency-Key` (1–128 печатных ASCII без пробелов и запятых). Область ключа — UUID пользователя. Повтор того же метода, пути и значений типизированного тела возвращает прежний результат. Для другого тела сервер возвращает 409. Неверная ревизия либо смена состояния заявки также дают 409. Поиск показывает свободные помещения из зарегистрированного в Scheduling набора, с оснащением на момент синхронизации. Перед созданием и подтверждением повторно читается выбранная карточка Directory.

**Доступ к расписанию.** Directory отвечает на `GET /internal/v1/groups/{id}/access` объектом с canRead, canPublish и subgroupIds. При canRead пользователь видит общие занятия группы и занятия пересекающихся подгрупп. Администратору доступны все подгруппы разрешённой группы. Для общего занятия нескольких групп достаточно доступа через одну из них. Scheduling использует доверенный импорт сопоставлений подгрупп, дисциплины и преподавателя, проверяет существование групп и комнаты через Directory.

**Каталог BMSTU.** В учебном оверлее `compose.academic.yaml` Scheduling при старте загружает `ScheduleCatalog__GroupsFile`. Если файл недоступен, сохраняется прежний импорт, а без него каталог остаётся пустым. Необязательный `ScheduleCatalog__TeachersFile` сохраняется как дополнительный снимок. JSON сохраняется в `CatalogScheduleSnapshots` как JSONB. События групп нормализуются в `CatalogScheduleEntries`. Список и расписание преподавателей вычисляются по ФИО в групповых записях. Повторения `FREQ=WEEKLY`, `INTERVAL` и `UNTIL` разворачиваются при чтении периода. Все три маршрута каталога проверяют SSO и доступны вошедшим пользователям. Пересоберите и перезапустите Scheduling после обновления файлов.

Для Planner запрос `GET /api/v1/groups/{id}/schedule?includeCatalog=true&from=…&to=…` применяет штатную проверку членства. Когда у группы есть нормализованные экземпляры, они определяют расписание, включая отмены и подгруппы. Для группы без экземпляров берутся вхождения из каталога по ID и названию из Directory. Ответ постраничный, с ID вида `catalog-…` и `revision:0`. У таких записей нет идентификатора курса и явного формата проведения.

**Внутренний снимок.** `GET /internal/v1/context/{entityType}/{entityId}` с реквизитами конечного пользователя. Для lesson ответ содержит `{entityType,entityId,entityVersion,data:{id,title,startsAt,endsAt,room,roomId,status,revision,teacherAccountId}}`. Поле teacherAccountId содержит UUID или null, оно выдаётся только во внутреннем снимке. Для request автор и администратор получают kind, status, startsAt, endsAt и roomId. Данные берутся из текущей PostgreSQL после проверки сессии и доступа. Скрытый, отменённый экземпляр занятия или отсутствующий объект даёт 404, ошибка сессии — 401, отказ владельца — 503. Потребитель использует для ответа актуальное data. Разрешение на снимок не предоставляет права раскрывать прошлый payload из Kafka.

**Ошибки.** JSON содержит code, message (русский по умолчанию, английский с `Accept-Language: en`) и requestId. Коды: 400 invalid_input, 401 invalid_session, 403 forbidden, 404 not_found, 409 room_unavailable / revision_conflict / idempotency_conflict, 503 owner_unavailable.

**Kafka.** Топик `scheduling.events.v1`, source=scheduling, schemaVersion=1. Ключ — `lesson/{id}` или `request/{uuid}`. В конверте eventId (UUID), type, schemaVersion, source, entityType, entityId, entityVersion, occurredAt и data. Версии начинаются с 1. LessonCreated, LessonUpdated, LessonRescheduled и LessonCancelled передают группу, подгруппы, статус, интервалы и помещение. При переносе в пределах того же состава доступны previousRoomId, previousStartsAt, previousEndsAt. При изменении состава эти поля очищаются. Для заявки BookingRequested, BookingApproved, BookingRejected, BookingConflict и BookingCancelled содержат authorId, kind, status, roomId, startsAt, endsAt, lessonId. Доставка допускает повтор eventId.

[Примеры HTTP-команд](commands.md) · [Общий контракт событий](../../../docs/portal-events.md)

`GET /internal/v1/telegram/groups/{id}/schedule` использует тот же формат интервала и страницы, что и групповой календарь. Полномочия `Authorization: Telegram …` проверяются в SSO. Группа и подгруппы проверяются в Academic Directory по личному учебному профилю, в том числе для аккаунта с административной ролью.

`GET /internal/v1/telegram/schedule-groups/{id}/schedule?from=...&to=...` принимает полномочия `Authorization: Telegram …` и интервал до суток. Для выбранной группы возвращает только запланированные занятия, назначенные всей группе. Ответ содержит `{items}` с `id`, `title`, `startsAt`, `endsAt` и `room` каждого занятия.


`GET /internal/v1/telegram/lessons/{id}/changes/{revision}` возвращает `true`, если адресату доступна актуальная версия занятия, включая отменённое. Ответ содержит только признак доступа.

## Внутренний календарь преподавателя

`GET /internal/v1/teaching/lessons?from=…&to=…` возвращает `{items,nextCursor}` действующих занятий с `id,title,startsAt,endsAt,groupIds,room`. Период до 31 дня, сортировка по startsAt и id, параметры страницы limit и cursor. `GET /internal/v1/teaching/lessons/{id}` возвращает одно занятие с теми же полями или 404. Оба запроса требуют действующую сессию SSO и роль teacher. В выборку входит только занятие с teacherAccountId текущего аккаунта. Маршруты доступны Planner по внутреннему адресу.

## Внутренний контракт Classroom Reservation

POST /internal/v1/classroom-reservations с roomId, startsAt, endsAt и Idempotency-Key доступен преподавателю и администратору. Возвращает 201 и заявку approved с revision=1. Свободный будущий интервал подтверждается под той же блокировкой, что и запись пары или одобрение обычной заявки. В outbox записывается BookingApproved. Повтор с исходным ключом не создаёт второе событие.

GET /internal/v1/classroom-reservations/rooms/{id}/schedule доступен тем же ролям и возвращает страницу пересекающихся интервалов зарегистрированной аудитории. Элемент содержит startsAt, endsAt и kind (lesson либо reservation).

[Публичный контракт](../../classroom_reservation/docs/api-schema.md)

## Очередь администратора

| Метод и путь | Вход | Результат |
| --- | --- | --- |
| GET /admin/scheduling/requests | Роль admin. `status`, `kind`, `room` (часть имени или ID), `limit`, числовой `cursor` | `{items,nextCursor,updatedAt}`. Строка содержит `request` в формате GET /requests/{id}, `createdAt` и `room`. Известные даты поступления идут первыми от старых к новым |
| GET /admin/scheduling/overview | Роль admin, `days=1,7,30`, по умолчанию 1 | `{updatedAt,from,previousFrom,pending,oldestAt,unknownAge,current,previous}`. Строки периодов содержат `kind,status,count` |
| GET /admin/scheduling/requests/{id}/occupancy | Роль admin | Занятые интервалы в аудитории, пересекающие запрошенный интервал. Формат календаря бронирования, максимум 100 записей |

`GET /api/v1/admin/scheduling/data-overview` требует роль admin и возвращает `{updatedAt,lastChange,lastImportAt,oldestPendingAt,pending,scheduled}`. Время последнего изменения расписания и возраст ожидающего события берутся из журнала Scheduling.

## Пары для журнала успеваемости

`GET /api/v1/admin/scheduling/lessons?from=…&to=…&cursor=…&limit=…` требует роль admin и принимает интервал до суток с явными смещениями. Возвращает `items` и `nextCursor`. Включает действующие пары с началом в полуоткрытом интервале.

`GET /internal/v1/gradebook/lessons/{id}` вызывается справочником с пользовательской сессией. Администратор видит любую действующую пару, преподаватель только пару со своим teacherAccountId. Оба метода возвращают карточки из полей `id`, `title`, `startsAt`, `endsAt`, `groupIds`, `subgroupIds`, `offeringId`, `revision`. [Журнал успеваемости](../../../docs/gradebook.md)

## Комната занятия в студенческом календаре

`GET /internal/v1/conferences/lessons/{id}` по сессии студента возвращает `{id, teacherAccountId}` для действующего экземпляра, доступного его группе и подгруппе. Для ID из импортированного календаря сервис раскрывает повторение на выбранную дату и ищет единственный доступный экземпляр с той же группой, точным названием, началом и концом. Отсутствие назначения, неоднозначное совпадение или отсутствие доступа дают 404. [Контракт звонков](../../../docs/live-lectures/API.md)
