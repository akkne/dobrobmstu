# HTTP и события учебного справочника

Базовый путь публичного API — `/api/v1`. Клиент передаёт Bearer-токен или cookie `__Host-sso`. Сервис передаёт эти реквизиты только настроенному SSO, отключает перенаправления и хранилище cookie HTTP-клиента. Административные маршруты требуют роли `admin`. Ошибка содержит `code`, `message`, необязательные `field`, `row`. Язык по умолчанию — русский, для английского передайте `Accept-Language: en`. Недействительная сессия даёт 401, недостаточная административная роль — 403, скрытый или удалённый объект — 404, конфликт версии или периода — 409, отказ владельца данных — 503.

## Чтение

| GET | Ответ 200 |
| --- | --- |
| /academic/me | linkStatus (linked/unlinked), personId, name, studentProfiles, teacherProfiles, groups, subgroups, roles |
| /groups, /groups/{id} | Массив разрешённых групп с id и name, либо одна карточка с program и unit |
| /groups/{id}/members?on=YYYY-MM-DD | Участники на дату. Доступ проверяется сегодня для администратора, действующего старосты или преподавателя с назначением на всю группу |
| /academic/me/offerings?termId=… | Массив курсов с offeringId, name, termId, groupIds и teacherIds |
| /offerings/{id} | Курс с группами, подгруппами и преподавателями в пределах прав |
| /teachers?query=…, /teachers/{id} | Поиск по имени, до 100 совпадений, либо карточка с кафедрой, кабинетом, опубликованным контактом и доступными курсами |
| /directory/rooms/{id} | id, number, building, capacity, equipment[] |
| /academic/me/grades?offeringId=… | Объект items, nextCursor (null). Строка содержит gradeId, offeringId, subject, termId, assessmentId, assessmentKind, lessonId, value, scale и assessedAt. Пустая ведомость возвращает items: [] |

## Команды

[Исполняемые примеры наполнения всех таблиц, перевода и загрузки CSV](commands.md). Команды создания принимают JSON по `POST /admin/academic/{collection}` и возвращают 201 с id. Для профилей и каталогов ID задаёт администратор, для связей и ролей его можно опустить. ID начинается с латинской буквы или цифры, допускает латинские буквы, цифры, точку, дефис и подчёркивание, длина до 96.

| Коллекция или путь | Поля |
| --- | --- |
| profiles, teachers | id, name, accountId (UUID, можно опустить), personId (по умолчанию id). Для второго профиля того же человека укажите существующие personId, name и accountId. Для teachers дополнительно department, officeRoomId, publicContact |
| groups, rooms | Группа принимает id, name, необязательные program, unit. Аудитория принимает id, number, building, capacity и необязательный equipment (до 20 строк длиной до 100 символов). Для обновления аудитории PUT /admin/academic/rooms/{id} принимает ту же карточку. Пропущенный equipment сохраняет оснащение, пустой массив очищает его |
| offerings, subgroups | Курс принимает id, name, termId, groupIds и необязательные studentProfileIds. Подгруппа принимает id, name, groupId, offeringId |
| memberships, subgroup-memberships | studentProfileId, groupId или subgroupId, validFrom, необязательные validToExclusive и id |
| teaching-assignments | teacherId, offeringId, validFrom, необязательные validToExclusive, subgroupId и id |
| group-role-assignments | personId, groupId, role=headman, validFrom, необязательные validToExclusive и id. DELETE /admin/academic/group-role-assignments/{id}?effectiveOn=YYYY-MM-DD отзывает роль, по умолчанию с сегодняшнего дня, ответ 204 |
| group-transfers | studentProfileId, fromGroupId, toGroupId, effectiveOn. Дата перевода лежит внутри прежнего периода после его начала. Возвращает id нового членства |

DELETE /admin/academic/subgroup-memberships/{id} и DELETE /admin/academic/teaching-assignments/{id} завершают соответствующую связь. Дата effectiveOn в строке запроса по умолчанию равна сегодняшней. Ответ 204. После завершения связи источник контекста возвращает 404 и справочник пересчитывает доступную область.

Период включает validFrom и исключает validToExclusive. Староста должен быть членом указанной группы в период назначения. Подгрупповое назначение преподавателя разрешает чтение этой подгруппы. Для публикации на всю группу нужно полное назначение преподавателя или полномочие старосты. SSO должен подтвердить роль teacher для преподавательского доступа.

## Ведомость

| Метод и путь | Вход и ответ |
| --- | --- |
| GET /admin/academic/grades | Фильтры studentProfileId, offeringId, cursor, limit (1–100, по умолчанию 50). Страница содержит items, nextCursor |
| POST /admin/academic/grades | studentProfileId, offeringId, assessmentId, value, scale, assessedAt (ISO 8601 со смещением). Ответ 201 с gradeId, revision=1 и updatedBy. Повтор ключа попытки даёт 409 |
| GET, PATCH /admin/academic/grades/{id} | GET возвращает строку, PATCH принимает revision и хотя бы одно из value, scale, assessedAt. Ответ 200 с новой ревизией |
| DELETE /admin/academic/grades/{id} | If-Match с текущей ревизией, ответ 204 |
| POST /admin/academic/grades/import | multipart/form-data с одним полем file, заголовок Idempotency-Key. Ответ 200 с importId, created, updated, unchanged |

CSV в UTF-8, до 1 МиБ и 1000 строк данных. Заголовок — `studentProfileId,offeringId,assessmentId,value,scale,assessedAt`. Допускаются поля в кавычках, запятые внутри кавычек, UTF-8 BOM и время с явным смещением. Сервер проверяет ссылки и уникальность попыток до фиксации. Равные строки с новым ключом учитываются в unchanged. Тот же администратор при повторе ключа с идентичными байтами получает исходный результат, с другими байтами — 409.

### Журнал пары

| Метод и путь | Вход и ответ |
| --- | --- |
| GET /academic/gradebook/lessons/{lessonId} | 200 с `lesson` (id, title, startsAt, endsAt, groupIds, subgroupIds, offeringId, revision), `students` (studentProfileId, name) и `grades` (строки ведомости) |
| PUT /academic/gradebook/lessons/{lessonId}/students/{studentId}/assessments/{kind} | JSON `{lessonRevision, revision, points, maxPoints}`. Для новой оценки revision = 0. Ответ 200 со строкой ведомости |
| DELETE /academic/gradebook/lessons/{lessonId}/grades/{id}?lessonRevision=… | Только admin. Заголовок If-Match содержит текущую ревизию оценки. Ответ 204 |

Посетитель с ролью admin видит полный состав пары. Преподаватель видит состав в пределах действующего назначения и своей пары Scheduling. Членства действуют на учебную дату пары в Europe/Moscow. Неизвестные и недоступные объекты возвращают 404. Студент на маршрутах журнала получает 403. При отсутствии курса или изменении ревизии возвращается 409 с кодом `lesson_offering_missing` или `conflict`. При отказе Scheduling возвращается 503.

Виды работ: `seminar`, `homework`, `midterm`, `lab`, `practice`, `test`, `project`, `credit`, `exam`, `other`. Числа points и maxPoints имеют до двух десятичных знаков, диапазон `0 ≤ points ≤ maxPoints ≤ 100`, максимум положительный. В ответе они представлены десятичными строками `value` и `scale`. Для прежних строк lessonId и assessmentKind равны null. В административном PATCH для строки пары доступны баллы и максимум. Время оценивания сохраняется первоначальным. CSV изменяет оценки обычной ведомости. Повтор PUT с текущей ревизией и прежними баллами возвращает сохранённую оценку.

## Внутренний API

`GET /internal/v1/groups/{id}/access` проверяет сессию и возвращает canRead, canPublish и subgroupIds, включая false/false/[] для пользователя без доступа к существующей группе. Неизвестная группа даёт 404.

`GET /internal/v1/telegram/schedule-groups?query=...` принимает полномочия `Authorization: Telegram …`. Возвращает до десяти пар `{id, name}` из всего каталога по точному совпадению номера или названия без учёта регистра. Совпадения по номеру идут первыми.

`GET /internal/v1/offerings/{id}/access` принимает пользовательскую сессию от Planner для аудитории `{kind: "offering", id}`. Ответ 200 содержит два логических поля. `canRead` учитывает администратора, действующее назначение преподавателя на курс или его подгруппу, индивидуальное зачисление и текущее членство в группе курса. `canPublish` получают администратор и пользователь с ролью SSO teacher при действующем назначении на весь указанный курс. Староста и преподаватель только подгруппы при доступном им курсе получают `{"canRead":true,"canPublish":false}`. Назначение на другой курс той же группы полномочий на этот курс не даёт. После отзыва полного назначения право публикации пересчитывается при следующем запросе. Для постороннего пользователя оба значения равны false, для неизвестного курса ответ 404, при недействительной сессии 401, при недоступности владельца 503.

`GET /internal/v1/context/{entityType}/{entityId}` возвращает {entityType, entityId, entityVersion, data}. Действуют те же правила доступа к объекту на текущую дату. Для завершённого членства и отозванной роли выдача скрыта. Сервис раскрывает оценки только владельцу и администратору, личные события Kafka содержат только ссылку. Потребитель использует свежий data из ответа для передачи фактов пользователю.

## Kafka

Топик `academic-directory.events.v1`, source `academic_directory`, ключ `entityType/entityId`. [Общая схема конверта](../../../docs/portal-events.md).

| entityType | type | data |
| --- | --- | --- |
| group, offering, subgroup | GroupCreated, OfferingCreated, SubgroupCreated | groupIds |
| profile, teacher | StudentProfileCreated, TeacherCreated | {} |
| room | RoomUpdated | roomId, number, building, capacity |
| membership | GroupMembershipChanged | groupIds, effectiveOn. При переводе прежняя и новая связи имеют разные ID |
| subgroupMembership | SubgroupMembershipChanged | groupIds, subgroupId, effectiveOn |
| groupRole | GroupRoleGranted, GroupRoleRevoked | groupIds, effectiveOn |
| teachingAssignment | TeachingAssignmentChanged | offeringId, subgroupId |
| grade | GradeCreated, GradeUpdated, GradeDeleted | removed (true при удалении) |

`GET /internal/v1/telegram/groups` и `GET /internal/v1/telegram/groups/{id}/access` используют формат списка групп и проверки группы соответственно. Для `Authorization: Telegram …` источником личности служит отдельный профиль SSO. Применяются действующие членства и преподавательские назначения. Административные полномочия к этому чтению не применяются.


Подтверждённое создание, изменение или удаление оценки создаёт событие `grades` в `notifications.events.v1` для связанного аккаунта студента. Уведомление сообщает о факте изменения, без значения оценки. Неизменившаяся строка импорта не публикуется повторно.

`GET /internal/v1/context/lesson-teacher/{accountId}` по действующей SSO-сессии разрешает UUID преподавателя из Scheduling в карточку `teacher`. Возвращает `entityType`, `entityId`, `entityVersion`, `data.id` и `data.name`. При отсутствии однозначной карточки возвращает 404.

`GET /api/v1/admin/academic/grades/import/overview?days=1` требует роль admin и допускает 1, 7 и 30 дней. Ответ `{updatedAt,lastImportAt,rows}`. Элемент `rows` содержит `previous,files,created,updated,unchanged`. Только подтверждённые импорты попадают в выборку.

## Участники пары для выдачи домашнего задания

`GET /internal/v1/lessons/{lessonId}/homework-audience` принимает сессию преподавателя. Scheduling проверяет назначение на конкретную пару. Ответ содержит `id`, `title`, `offeringId` и массив уникальных `accountIds`. Учитываются группы, подгруппы и сроки членства на дату занятия в Москве. Профили без аккаунта пропускаются. Для роли студента возвращается 403, для занятия другого преподавателя — 404.
