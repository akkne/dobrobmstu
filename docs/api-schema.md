# Общий API портала

Сверка от 10 декабря 2026 года. Публичные пути в таблицах приведены относительно `/api/v1`. В Compose единая точка входа — `http://localhost:8000`. Развёртывание лекций добавляет контроллер комнат и чат. Для наличия маршрута в Gateway и для готовности его зависимости нужны отдельные проверки. При базовом запуске локальный фасад [Portal Service](../backend/portal_service/docs/api-schema.md) обслуживает маршруты портала через шлюз ([решение 0056](decisions/0056-lks-portal-frontend-and-backend.md)). При подключении infra/compose/compose.academic.yaml учебные разделы обслуживают три предметных сервиса. [Конфигурация YARP](../backend/api_gateway/src/appsettings.json) · [План бэкенда](backend-plan.md)

Список собственных заявок доступен через `GET /api/v1/requests` с постраничной выдачей `items, nextCursor`. [Контракт Scheduling](../backend/scheduling/docs/api-schema.md)

Публичный веб-маршрут `GET /landing` отдаёт страницу портала. При подключённом публичном портале ЛКС перенаправляет запрос к этому пути на его внешний адрес. [Настройка публичного портала](../frontend/static-pages/README.md)

## Реестр HTTP и событий

«Действует» означает, что для контракта есть обработчик в основной ветке. «Проект» описывает ожидаемые входы, ответы и владельца будущего интерфейса. Внутренние пути ниже указаны полностью.

| Владелец и подробный контракт | Действует | Проект |
| --- | --- | --- |
| [API Gateway](../backend/api_gateway/docs/api-schema.md) | Проксирует SSO, помощника, комнаты и сообщения встреч. `GET /health/ready` проверяет SSO. С `infra/compose/compose.messenger.yaml` шлюз публикует команды Messenger в Kafka и проксирует чтение | Маршруты к новым владельцам |
| [SSO](../backend/sso/docs/api-schema.md) | `/users`, `/users/directory`, `/session`, `/sessions`, `/password`, `/email`, `/admin/users` | — |
| [Calling](../backend/live_lectures/docs/api-schema.md) | `/live-rooms`: комната, приглашение и ротация, допуск, присутствие, состав, отзыв и медиасигнализация | Совместимый Go-контроллер, публикация ревизий доступа в Kafka |
| [Chat встреч](../backend/chat_service/docs/api-schema.md) | `GET /live-rooms/{roomId}/chat/messages`, `PUT /live-rooms/{roomId}/chat/messages/{clientMessageId}`; служебные проверки допуска и барьер | Загрузка и чтение `/live-rooms/{roomId}/chat/attachments`, потребление событий комнаты |
| [Academic Directory](../backend/academic_directory/docs/api-schema.md) | Учебный профиль, группы, помещения, преподаватели, ведомость и импорт CSV. Методы под /academic, /admin/academic, /groups, /directory, /offerings, /teachers | Расширение интеграций CRM |
| [Scheduling](../backend/scheduling/docs/api-schema.md) | Расписание группы, загрузка занятия, проверка помещений, заявки и решения. Публичные пути под /groups/{groupId}/schedule, /admin/scheduling, /rooms и /requests | Загрузка производственной выгрузки |
| [Очередь Scheduling](../backend/scheduling/docs/api-schema.md#очередь-администратора) | Очередь броней и переносов, проверка занятости и сводка под `/admin/scheduling` | Роль admin |
| [Routing](../backend/routing/docs/api-schema.md) | `/routing/campuses` для каталога, карт, поиска помещений и расчёта пути через Gateway и SSO | — |
| [Personal Planner](../backend/planner/docs/api-schema.md) | Задачи, общие задания и личный прогресс, события, блоки, предложения, предпочтения, напоминания, недельная сводка `/planner/workload` и календарь `/me/calendar` | Интеграции внешних календарей |
| [News](../backend/news/docs/api-schema.md) | Публичная лента `/news`, CRUD `/admin/news` и вложения через Gateway с overlay News | — |
| [Messenger](../backend/messenger/docs/api-schema.md) | Создание диалогов, отправка и история под `/messenger/conversations`. Список сообщает, доступно ли создание, а история поддерживает чтение последних сообщений. Канал WebSocket `/messenger/events` сообщает участникам об изменении переписки. После 202 результат доступен инициатору по `GET /messenger/commands/{id}` | — |
| [Состояние портала](../backend/api_gateway/docs/api-schema.md#состояние-портала) | Трафик, готовность и агрегаты активности под `/admin/operations`. Навигационные события под `/portal-activity` | Gateway и SSO |
| [Журнал успеваемости](../backend/academic_directory/docs/api-schema.md#журнал-пары) | `/academic/me/grades`, `/academic/gradebook/lessons/*` | Личная ведомость привязана к аккаунту SSO. Запись баллов доступна преподавателю пары с назначением, администратор имеет полный доступ |
| [Пары для журнала](../backend/scheduling/docs/api-schema.md#пары-для-журнала-успеваемости) | `GET /admin/scheduling/lessons` | Роль admin |
| [Предметные сводки](admin-workspace.md) | `/admin/users/overview`, `/admin/news/overview`, `/admin/academic/grades/import/overview`, `/admin/scheduling/data-overview`, `/live-rooms/overview`, `/admin/operations/sources/{source}` | Роль admin |
| [Support Service](../backend/support_service/docs/api-schema.md) | Заявки без входа под `/support/access-requests` и очередь под `/support/staff/tickets`, рабочие карточки под `/support/staff/work` и сводка под `/support/staff/overview`. С AI-оверлеем также доступны история, черновики, решения и переписка под `/support/tickets` | — |
| [AI Context](../backend/ai_context/docs/api-schema.md) | Внутренний POST /internal/v1/context/query, актуальные права и факты проверяет владелец | Подключение AI Call как клиента |
| [AI Call](../backend/ai_call_service/docs/api-schema.md) | `POST /assistant/questions` с question и необязательными groupId и previousScheduleDate. Возвращает scheduleDate для расписания, text, sources, action и необязательное намерение intent | Чтение через общий AI Context |
| [Диагностика доставки](../backend/notifications/docs/api-schema.md#диагностика-доставки) | `/admin/delivery/overview` и `/admin/delivery/issues` | Роль admin |
| [Notifications](../backend/notifications/docs/api-schema.md) | Лента, отметка прочтения, GET/PUT /notifications/preferences, PUT/DELETE /notifications/devices | — |
| [Telegram](../backend/telegram_bot/docs/api-schema.md) | [GET/POST/DELETE /users/me/telegram-link в SSO](../backend/sso/docs/api-schema.md#привязка-telegram), личные /start, /help и /reset_password, выбор языка и группы, расписание, Copilot, Kafka-задания | — |

В локальной конфигурации с Portal Service вложения мессенджера передаются через Gateway вместе с сообщением и читаются отдельным авторизованным запросом. Для нового личного диалога ЛКС использует `POST /api/v1/messenger/conversations` с UUID собеседника из SSO, когда Messenger сообщает `canStartConversation: true`. [Контракт Portal Service](../backend/portal_service/docs/api-schema.md#вложения-portal-service)

## Асинхронный обмен

| Топик или поток | Издатель → получатель | Статус и результат |
| --- | --- | --- |
| `notifications.events.v1`, `notifications.telegram.v1`, `notifications.telegram-results.v1` | Учебное событие → Notifications → Telegram → Notifications | Входное событие на внутреннего адресата, затем задание доставки и результат попытки |
| `notifications.probe` | Техническая проба → Notifications | Действует. Потребитель учитывает координаты записи |
| `academic-directory.events.v1`, `scheduling.events.v1`, `planner.events.v1` | Три владельца → AI Context в группе `ai-context-v1` | Действует. Формат v1 включает ID события, источник, версию объекта, время и данные изменения. Потребитель подтверждает offset после фиксации результата в своей PostgreSQL |
| `calling.room-access.v1` | Calling → Chat | Предложенное имя. Применяется ревизия комнаты, повтор и запоздалый отзыв учитывают конкретный допуск |
| `messenger.commands.v1` | Gateway → Messenger | Действует в конфигурации Messenger. Команды диалога поступают в одну партицию. Повтор commandId сохраняет одну запись |
| `support.advice-requested.v1`, `support.ticket-kept.v1` | Support Service → Kafka | Задания AI и события подтверждения с ID обращения. [Контракт](../backend/support_service/docs/api-schema.md#сообщения-kafka) |
| Производные события контекста | AI Context → Kafka → Notifications | Проект. Выбор типов и связь с исходным eventId открыты |

Учебные события, команды и технические пробы используют общий брокер и отдельные контракты. [Формат предметного события, порядок, восстановление и повтор](portal-events.md)

## Выбор учебной группы

Публичный `GET /api/v1/study-groups` возвращает полный список групп из серверной выгрузки с факультетом и кафедрой. При регистрации и изменении учебного профиля клиент отправляет выбранный `id` в поле `group`. SSO повторно проверяет значение. [Формат и ошибки](../backend/portal_service/docs/api-schema.md#проверка-названия-группы)

## Учётные записи и сессии

SSO реализует публичные POST /users, /session, /session/refresh, /email/resend, /email/confirm и /password/reset. GET /password/telegram возвращает диплинк бота для сброса пароля. POST /password/reset принимает одноразовый токен, выданный в привязанном личном чате. Вошедшему пользователю доступны GET, PATCH и DELETE /users/me, POST /password/change, DELETE /session и DELETE /sessions. Администратор создаёт и удаляет аккаунты через POST /admin/users и DELETE /admin/users/{id}, читает GET /admin/users и GET /admin/users/{id}, меняет роль и блокировку через PATCH /admin/users/{id}. При регистрации можно выбрать роль `teacher` с ФИО либо `student` с ФИО, группой, номером студенческого билета и формой обучения. `GET /users/directory` ищет собеседника по ФИО и роли, возвращает группу и учебные данные для карточки. `GET /users/directory/{id}` читает карточку по идентификатору. `GET/PATCH /users/me/student-profile` читает и сохраняет учебные данные владельца. [HTTP API SSO](../backend/sso/docs/api-schema.md)

## Онлайн-лекции

Преподаватель может заранее подготовить урок (`PUT /api/v1/live-rooms/{roomId}/prepare`), получить приглашение и позже запустить тот же урок. Страница звонка использует `/live/join/{roomId}`, приглашение на этот адрес содержит код во фрагменте. Приглашения, состав участников, модерация, общий чат, согласование звука, камеры и демонстрации экрана описаны в [контракте API онлайн-лекций](live-lectures/API.md).

## Расписание и помощник

[Реализованный контракт AI Call Service](../backend/ai_call_service/docs/api-schema.md) · [Состояние интеграции](../backend/ai_call_service/docs/integration-status.md)

В проекте AI Call получает разрешённые факты и ссылки через внутренний API AI Context. Издатели передают изменения по версионируемому контракту Kafka. [Формат события и чтение контекста](portal-events.md)

Учебный профиль, членство на дату, состав подгрупп и карточки помещений описаны в [проекте API учебного справочника](academic-directory.md). Сборка личного календаря, задания, напоминания, запрос и подтверждение плана описаны в [проекте API планировщика](personal-planner.md).

| Метод и путь | Доступ и вход | Успех |
| --- | --- | --- |
| GET /groups | Вошедший пользователь | 200, список доступных групп с id и name |
| GET /groups/{groupId}/schedule | Доступ к группе. Параметры from и to задают интервал | 200, занятия с id, title, startsAt, endsAt, room. Пустой список допустим |
| POST /assistant/questions | Активная сессия. Обязательное поле question, необязательное groupId. AI Context проверяет выбранную группу либо определяет её из серверного выбора, SSO и учебного членства | 200, text, sources, action и intent. Для workload_plan AI Context возвращает персональный расчёт на 48 часов. Намерения workload_plan, create_event и feature_help открывают планировщик по действию пользователя |

Пример вопроса при выбранной учебной группе и ответ до начала занятия:

```json
{"groupId":"group-a","question":"Когда следующая пара и в какой аудитории?"}
```
```json
{
  "text": "Следующая пара — математика в 10:00, аудитория 204.",
  "sources": [{"kind":"lesson","id":"lesson-42","groupId":"group-a","startsAt":"2026-12-10T10:00:00+03:00"}],
  "action": null
}
```

При отсутствии группы помощник просит выбрать её. Если занятий впереди нет, сообщает об этом. При неизвестной аудитории сообщает известное время и отсутствие номера. Ошибка чтения отличается от успешного пустого поиска.

## Подача заявки и решение (проект)

| Метод и путь | Доступ и вход | Успех |
| --- | --- | --- |
| GET /rooms | Преподаватель или администратор. from, to, capacity, equipment | 200, подходящие аудитории с id, label, capacity, equipment |
| POST /requests | Преподаватель. kind (booking или transfer), roomId, startsAt, endsAt, для переноса lessonId. Явное подтверждение в UI | 201, id и status=pending |
| GET /requests/{id} | Автор или уполномоченный администратор | 200, id, status, revision, параметры и причина результата при наличии |
| POST /requests/{id}/decision | Администратор в пределах полномочий. Поле decision (approve или reject), revision | 200, approved или rejected после фиксации. Занятый интервал даёт 409 и статус conflict |
| POST /requests/{id}/cancel | Автор ожидающей заявки, revision | 200, cancelled |

Создание заявок и команды изменения заявок принимают заголовок `Idempotency-Key`. Повтор той же команды с тем же ключом в области пользователя возвращает первоначальный результат. Иное тело с тем же ключом или устаревшая ревизия дают 409. Параллельное одобрение пересекающихся интервалов допускает один успешный результат. Итог операции можно перечитать по id заявки.

## Представление данных и ошибок

JSON в UTF-8, поля lowerCamelCase. Идентификаторы и текст — строки, revision и capacity — целые числа, equipment — массив строк. Значение room в занятии — отображаемое название или null. Время передаётся строками ISO 8601 со смещением. Интервал включает начало и исключает конец. Для списков проектируется объект с items и nextCursor (строка или null), параметры cursor и limit (по умолчанию 50, максимум 100). Для расчёта ближайшей пары используется актуальное серверное время и ближайшее предстоящее начало.

Тело входа содержит поля из таблицы. Роль, автор и получатели определяются сервером. Коды ошибок — 400 при некорректном вводе, 401 при отсутствии действующей сессии, 403 при запрещённом действии, 404 для отсутствующего или скрытого объекта, 409 при конфликте, 503 при недоступности источника. Пример ответа при конфликте:

```json
{"code":"room_unavailable","message":"Аудитория занята в выбранное время.","requestId":"trace-7","fields":{"roomId":"unavailable"}}
```

Для остальных документов и истории автоматизации ожидаемые результаты описаны в [задачах пользователей](features-description.md). Детали HTTP добавляются при выборе профильных сценариев.

При `TELEGRAM_ENABLED=false` SSO возвращает существующий статус недоступности при создании Telegram-привязки, а ссылка восстановления через Telegram отсутствует. [Контракт SSO](../backend/sso/docs/api-schema.md#привязка-telegram)

## Интеграции календарей

Маршруты `/api/v1/integrations/*` используют действующую сессию SSO и доступны через API Gateway при запущенном сервисе интеграций. Свой контракт имеют OAuth callback и webhook провайдера. [Маршруты и модель доступа](../backend/integrations/docs/api-schema.md)

### Classroom Reservation

Подбор, прямая бронь и календарь доступны через /api/v1/classroom-reservations. [HTTP-контракт](../backend/classroom_reservation/docs/api-schema.md)

Помощник поддерживает поиск по подключённой подборке НТБ с действующей сессией без группы. Источники книг добавляют вид `book` и HTTPS-ссылку карточки. [Контракт помощника](../backend/ai_call_service/docs/api-schema.md).

Чтение у Library Service выполняется через внутренний HTTP API каталога. [Контракт Library Service](../backend/library_service/docs/api-schema.md). Поисковая проекция для помощника обновляется через Kafka.

AI Call предоставляет `POST /api/v1/assistant/planner/events` и `POST /api/v1/assistant/planner/proposals` для действующей SSO-сессии. Событие записывается сразу по явной отправке. Предложение подтверждается штатным маршрутом Personal Planner. Календарь LKS в живом режиме читает `/api/v1/me/calendar` у того же владельца. [Контракт AI Call](../backend/ai_call_service/docs/api-schema.md) · [Контракт Personal Planner](../backend/planner/docs/api-schema.md).

## Кабинет преподавателя

Planner обслуживает `GET /api/v1/planner/teaching/calendar` и `PUT /api/v1/planner/teaching/lessons/{id}/materials` для роли `teacher`. Scheduling проверяет привязку каждого занятия к текущему аккаунту. `GET /api/v1/me/calendar` может включать материалы видимых занятий. Создание конференции использует `PUT /api/v1/live-rooms/{roomId}` с `conferenceId` из календаря. Студент запрашивает приглашение по ID занятия через `GET /api/v1/live-rooms/lesson-invitation?lessonId=…`. [API Planner](../backend/planner/docs/api-schema.md) · [API звонков](../backend/live_lectures/docs/api-schema.md)

В живом ЛКС список задач раздела «Учёба» и вкладка нагрузки используют Personal Planner. Сводка `GET /api/v1/planner/workload` содержит группу `noSubject` в `taskGroups`. В календаре параметр `includeUndated=true` добавляет открытые задачи без срока. [Формат задач, нагрузки и календаря](../backend/planner/docs/api-schema.md)

Portal Service обслуживает резервные маршруты каталога и рабочего пространства по [своему контракту](../backend/portal_service/docs/api-schema.md). Точный маршрут `GET, PUT /academic/me/group` читает и сохраняет выбор в текущей сессии. Каталог использует настроенную университетскую выгрузку. При отсутствии выбранной группы его `GET /academic/me` возвращает `selectedGroupId: null`. Запросы `POST /assistant/questions` проходят через Gateway в AI Call Service.

Portal Service хранит события группы и выдаёт их через `/api/v1/group-events`. Создание доступно назначенному старосте, удаление доступно автору. [Контракт событий группы](../backend/portal_service/docs/api-schema.md)

При сохранении домашнего задания в материалах занятия Planner добавляет личные задачи участникам этой пары. [Контракт выдачи задания](../backend/planner/docs/api-schema.md#выдача-домашнего-задания) · [Состав пары](../backend/academic_directory/docs/api-schema.md#участники-пары-для-выдачи-домашнего-задания)
