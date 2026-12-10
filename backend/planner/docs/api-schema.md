# HTTP API Planner

Публичный префикс — `/api/v1`. Все действия используют текущую сессию SSO. Создание возвращает 201 с карточкой и заголовком Location, чтение и изменение — 200, удаление — 204. Ошибка содержит code, message, requestId и необязательные детали в fields. Язык сообщения по умолчанию русский, `Accept-Language: en` включает английский. Чужая личная запись, скрытая группа и удалённый объект дают 404. Ошибка сессии даёт 401, отказ публикации — 403, недоступность обязательного владельца — 503.

[Импортировать коллекцию Postman](planner.postman_collection.json). Установите baseUrl, token и идентификаторы groupId или offeringId для запросов публикации. Запросы создания сохраняют ID в переменных коллекции. Для нескольких пользователей переключайте token между запросами. У Planner нет массового импорта учебных данных. [Примеры сроков, интервалов и целей](../../../docs/personal-planner.md).

| Маршрут относительно /api/v1 | Действия и поля |
| --- | --- |
| `/planner/tasks`, `/planner/tasks/{id}` | GET списка, POST, GET карточки, PATCH, DELETE. Личные и общие задачи поддерживают `category` (`homework`, `prep`, `other`) и необязательное `subjectLabel` до 240 символов. title обязателен, description, offeringId, lessonId, due, priority (low/normal/high), status (todo/inProgress/done), estimatedMinutes (1–10080). Список поддерживает status, offeringId, dueFrom, dueTo, withoutDue, limit (1–100) и cursor. Ответ списка — items/nextCursor |
| `/planner/assignments`, `/planner/assignments/{id}` | GET списка, POST немедленной публикации, GET и PATCH. Поля title, description, audience, kind (organizational по умолчанию или academic), offeringId, lessonId и due. Список поддерживает limit, cursor и один фильтр аудитории — groupId либо offeringId. Без фильтра возвращаются доступные задания всех трёх видов аудитории. В каждой карточке есть собственный myProgress. Срок общий для аудитории |
| `/planner/assignments/{id}/my-progress` | PUT с status, estimatedMinutes, personalPriority и privateNote. Первый PUT может передать revision 0. Начальный статус todo. Остальные пользователи получают собственную отметку |
| `/planner/tasks/{id}/reminder`, `/planner/assignments/{id}/reminder` | GET, PUT с enabled и для включения ровно одним из at или offsetMinutes (0–43200). Относительный триггер требует срок. Изменение срока сдвигает триггер. Снятие срока приостанавливает его. При наступлении времени worker сверяет выполнение и фиксирует ReminderDue или ReminderSkipped |
| `/planner/events`, `/planner/events/{id}` | POST, GET карточки, PATCH, DELETE. title, description, locationText, busy и interval (timed с startsAt/endsAt или allDay с startDate/endDateExclusive/timeZone). Событие занимает время при busy=true |
| `/planner/study-blocks`, `/planner/study-blocks/{id}` | POST, GET карточки, PATCH, DELETE. target вида {kind,id}, startsAt, endsAt, status (planned/done). Интервал до суток, проверка занятого времени через Scheduling и Planner. В ответе origin (manual/proposal). Снятие блока освобождает интервал |
| `/planner/workload` | GET недельной сводки по дате и текущей сессии. [Поля ответа](workload-planning.md#http-и-размещение-кода) |
| `/planner/preferences` | GET и PUT с timeZone, weeklyWindows, preferredBlockMinutes, minBlockMinutes, breakMinutes и maxStudyMinutesPerDay. Окно {dayOfWeek,start,end}, день ISO 1–7, время HH:mm. По умолчанию UTC, ежедневно 09:00–18:00, блок 45, минимум 15, перерыв 10 и дневной предел 180 минут |
| `/planner/proposals`, `/planner/proposals/{id}` | POST с from, to и необязательным targets (до 100 целей), GET карточки. Горизонт до 31 суток. Сервис возвращает до 256 интервалов с itemId и остатки в unscheduled. Черновик действителен 30 минут. При чтении повторно проверяется доступ к целям |
| `/planner/proposals/{id}/confirm` | POST с revision, непустым массивом уникальных itemIds и заголовком Idempotency-Key до 128 символов. Ответ {blockIds:[...]}. Один ключ на владельца. Повтор с тем же предложением, ревизией и набором ID возвращает исходный результат. Другой выбор — 409 idempotency_conflict. Конфликт интервала — 409 slot_conflict с itemId и границами. Изменение ревизии или предпочтений — 409 revision_conflict |
| `/me/calendar?from=…&to=…` | GET интервала до 31 суток. В items виды lesson, deadline, personalEvent и studyBlock, sourceId, время и actions. Поле conflict у блока отмечает пересечение с занятием или личным занятым событием. sources содержит статусы planner, directory и scheduling. При отказе источника личная часть и unavailable отличают частичный ответ от пустого дня |

Поля PATCH отсутствуют при сохранении прежнего значения. Значение null очищает необязательные поля. Для PATCH и изменения существующей настройки или отметки нужна прочитанная revision. Для DELETE передайте `?revision=N`. Расхождение даёт 409. Владелец, ID, даты создания и ревизия назначаются сервером. Временные отметки принимаются со смещением. Дата без времени становится просроченной в полночь после указанной даты в её зоне. Полуоткрытые интервалы допускают смежные занятия.

## Аудитория и владельцы

Группа задаётся как `{"kind":"group","id":"group-id"}`, подгруппа — как `{"kind":"subgroup","id":"subgroup-id","groupId":"group-id"}`. Для подгруппы нужны доступ к родительской группе и присутствие ID в subgroupIds, включая публикацию. Проверка выполняется по `GET /internal/v1/groups/{id}/access` в Directory. Публикация требует canRead и canPublish, изменение — также совпадения автора. Для academic требуется роль teacher или admin. Аудитория зафиксирована при создании. Для задания на курс передайте `{"kind":"offering","id":"course-id"}`. Поле offeringId карточки совпадает с ID аудитории. Planner проверяет canRead и, для записи, canPublish через `GET /internal/v1/offerings/{id}/access` с текущей сессией. Назначение группы и курса может иметь одинаковый ID. Каждое полномочие проверяется у владельца соответствующего вида аудитории. У группового задания дополнительная ссылка offeringId описывает дисциплину и сохраняет групповую область доступа.

Для общей выдачи, календаря и предложений Planner читает все страницы `GET /api/v1/academic/me/offerings`, затем проверяет текущее право по каждому курсу, для которого в локальной БД есть задания. При отзыве права публикация и связанные личные отметки, блоки и предложения скрываются. Повтор подтверждения также проверяет выбранные задания курса. Отказ обязательного источника прав даёт 503.

При сборке календаря и предложений Planner читает `GET /api/v1/groups`, затем запрашивает `GET /api/v1/groups/{id}/schedule?from=…&to=…` для разрешённых групп. Совместное занятие учитывается один раз по id. Planner следует за nextCursor до конца выдачи, сохраняя исходные параметры запроса. Для одного списка предел составляет 64 страницы и 2000 элементов. Ошибка страницы, повтор курсора или превышение предела даёт 503 при планировании и подтверждении, а в календаре источник помечается unavailable. Для offeringId проверяется карточка Directory, для lessonId — текущий снимок Scheduling. Интервал подтверждения защищён от параллельных локальных команд. Конфликт или отказ источника откатывает весь выбор. Создание занятого личного события поверх подтверждённого блока тоже возвращает 409. При повторе подтверждения общего задания Planner заново проверяет доступ к выбранной аудитории, отзыв членства даёт 404.

## Контекст и Kafka

`GET /internal/v1/context/{entityType}/{entityId}` принимает сессию конечного пользователя. Поддержаны personalTask, groupAssignment, assignmentProgress, personalEvent, studyBlock и reminder. Успех возвращает `{entityType, entityId, entityVersion, data}`. В data только актуальные разрешённые поля. Для общего задания доступны название, аудитория и срок. Снимок задания курса содержит offeringId. Для личной задачи передаются ownerUserId и due. Названия личных задач, описания и заметки в outbox и контекст не попадают. Для производных записей повторно проверяются владелец и цель. Удаление, выход из группы и отсутствие доступа скрывают снимок. Сервис возвращает текущую версию. Потребитель использует её поля для ответа пользователю. Текущий доступ сам по себе не подтверждает право на старую версию или прежние данные аудитории.

В `planner.events.v1` ключ — `entityType/entityId`. Envelope содержит eventId (UUID), type, schemaVersion (1), source (planner), entityType, entityId, entityVersion (с 1), occurredAt и data. При удалении data.removed=true. Публикуются PersonalTaskCreated/Changed/Deleted, AssignmentPublished, AssignmentChanged, AssignmentDeadlineChanged, AssignmentProgressChanged, PersonalEventChanged/Deleted, StudyBlockChanged/Deleted, ReminderCreated/Changed/Due/Skipped/Deleted. У блока и события в data указаны startsAt/endsAt, у напоминания — enabled и цель, у общего задания — audience и идентификатор области. Курс передаёт offeringId, группа — groupIds, подгруппа — groupIds и subgroupIds. При передаче уведомления о групповом задании требуется действующее членство в указанной аудитории. [Формат портала](../../../docs/portal-events.md).

## Пример команд

```bash
base="${PLANNER_URL:-http://localhost:8080}"
task=$(curl --fail-with-body -sS -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' \
  -d '{"title":"Отчёт","estimatedMinutes":90,"due":{"kind":"date","date":"2030-12-11","timeZone":"Europe/Samara"}}' \
  "$base/api/v1/planner/tasks")
id=$(jq -er .id <<<"$task")
curl --fail-with-body -sS -X PUT -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' \
  -d '{"enabled":true,"offsetMinutes":60}' "$base/api/v1/planner/tasks/$id/reminder"
curl --fail-with-body -sS -H "Authorization: Bearer $TOKEN" "$base/internal/v1/context/personalTask/$id"
```

В сводке `taskGroups` добавляет взаимно исключающую группу `noSubject` для задач без доступной дисциплины. Прежнее поле `taskCategories` сохраняет группировку по сохранённой категории.

## Календарь преподавателя

`GET /api/v1/planner/teaching/calendar?from=…&to=…` принимает период до 31 дня с явным смещением времени. Для действующей сессии преподавателя ответ `{items}` содержит `id, title, startsAt, endsAt, room, groups, materials, conferenceId`. Пары `{id,name}` в groups содержат название группы или её ID, если название недоступно. Materials содержит `topic, description, homework, revision`. До первой записи тексты равны null и ревизия равна 0. ConferenceId — стабильный UUID комнаты для преподавателя и экземпляра занятия.

`PUT /api/v1/planner/teaching/lessons/{id}/materials` заменяет три текстовых поля с текущей `revision`. Передайте все поля. Topic допускает до 200 символов UTF-16, description и homework — до 4000 каждое. Null, пустая строка и строка из пробелов очищают поле. Ответ 200 возвращает материалы и новую ревизию. Совпадающие материалы с текущей или предыдущей ревизией возвращают сохранённый результат.

Оба маршрута требуют роль `teacher` (403 для остальных ролей). Запись в чужой, отменённый или отсутствующий экземпляр возвращает 404. При несовпадении ревизии возвращается 409 `revision_conflict`. При недоступности расписания ответ 503.

В `GET /api/v1/me/calendar` элементы `kind: lesson` с сохранёнными материалами дополнительно содержат `materials: {topic, description, homework}`. Доступ определяется текущей видимостью занятия в Scheduling.

Элементы `personalEvent` и `studyBlock` содержат `revision`. Для снятия учебного блока передайте его `sourceId` и `revision` в `DELETE /api/v1/planner/study-blocks/{id}?revision=…`. Следующая сводка освобождает подтверждённое время. Для открытой задачи с будущим сроком пересчитывается прогноз.

В календаре `taskSubject` содержит доступное название курса или null для учебного блока и срока. Запрос `GET /api/v1/me/calendar?from=…&to=…&includeUndated=true` дополнительно возвращает в `undatedTasks` открытые задачи и видимые общие задания без срока с полями `id`, `title`, `taskSubject`. Этот список пуст, когда параметр не передан.

## Контекст Telegram

`GET /internal/v1/telegram/groups` возвращает `{userId, groups}` с ID групп из учебного профиля действующей привязки. Для каждой группы `GET /internal/v1/telegram/groups/{group}/schedule?from=…&to=…` возвращает `{items}` с `id, title, startsAt, endsAt, room` на интервал до 31 дня. Для обоих запросов Planner проверяет полномочия через SSO `/internal/v1/telegram/profile`. Scheduling дополнительно проверяет доступ к группе и подгруппам через Academic Directory.


`GET /internal/v1/telegram/lessons/{id}/changes/{revision}` возвращает `true`, если адресату доступна актуальная версия занятия, включая отменённое. Ответ содержит только признак доступа.

Создание личного события через `POST /api/v1/planner/events` принимает необязательный `Idempotency-Key` из 1–128 символов ASCII `A–Z a–z 0–9 . _ -`. Повтор с тем же телом возвращает исходное событие, изменение тела даёт `409 idempotency_conflict`. Порядок свойств JSON при сравнении не учитывается. Внутренние `GET /internal/v1/planner/events/replay` и `POST /internal/v1/planner/events` доступны AI Call с действующей пользовательской сессией и тем же заголовком. Для чтения передайте `X-Request-Hash`, для записи — тело `{requestHash,event}`. Ответ — `{status:"missing"}` на чтение без квитанции или `{status:"created",event}`. Подтверждение черновиков, ручные и текстовые события имеют отдельные области ключей.

## Пожелания и подтверждение плана

Предложение дополнительно принимает до 10 `newTasks` с title, estimatedMinutes, priority, due и необязательной category, до 10 `existingTitles` и до 12 элементов в каждом списке `additionalBusyIntervals`, `allowedWindows`, `dailyLimits`. Интервалы содержат startsAt и endsAt. Дневной лимит содержит date (null для всех дней) и minutes. Временные окна пересекаются с постоянными, а дневной предел берётся по более строгому из применимых ограничений. Существующие задачи и задания сопоставляются по нормализованному названию в области доступа пользователя. Если совпадение неоднозначно или новое название уже существует, возвращается `{status:"needsClarification"}` без записи черновика.

В `newTasks` допустимо передать `subjectHint` длиной до 240 символов. Planner превращает единственное совпадение с доступным курсом в `offeringId` черновика и повторно проверяет ссылку в момент записи.

Черновик возвращает `draftTasks`, `constraints` и заголовки элементов. Цель `draftTask` использует одноразовый ID предложения. При подтверждении выбранного набора Planner создаёт одну постоянную задачу для всех выбранных блоков одной временной задачи. Не выбранные задачи остаются в черновике. Ответ подтверждения добавляет `createdTaskIds`, включая при идемпотентном повторе. Срок действия истекает с кодом `proposal_expired`, совпавшее название новой задачи при подтверждении — `draft_task_conflict`. Календарь у личных событий возвращает исходный `interval`, у блоков возвращает заголовок доступной задачи.

## Выдача домашнего задания

При изменении поля `homework` в материалах пары участники получают личные задачи категории `homework`. Задача содержит `lessonId`, серверное поле `homeworkLessonId`, предмет и полный текст в `description`. Первая строка служит заголовком. Задачи доступны через `GET /api/v1/planner/tasks`. Срок и оценку длительности ученик может задать самостоятельно. При изменении текста обновляются существующие задачи. Очистка задания удаляет действующие копии. Ошибка получения состава при выдаче отменяет запись материалов и задач.

## Совет о времени для AI Context

`POST /internal/v1/planner/time-advice` проверяет сессию пользователя. Вход содержит `from`, `to` и массив `busy` из максимум 100 интервалов `{startsAt, endsAt}` опубликованных занятий. Горизонт до двух суток. Planner учитывает также личную занятость, учебные блоки, сроки и ограничения пользователя. Ответ содержит `timeZone`, `taskCount`, `nearestDueAt`, `remainingMinutes`, `breakMinutes` и до трёх `suggestions` с названием задачи и интервалом. Для свободного окна без задачи название равно null. Запрос не создаёт предложение, задачу или блок.
