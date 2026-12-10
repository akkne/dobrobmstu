# HTTP API SSO v1

Базовый путь `/api/v1`. Тела запросов и ответов используют JSON. Дата сверки 2026-12-10. [Обработчики](../src/Http/Endpoints.cs)

| Метод и путь | Доступ и тело | Результат |
| --- | --- | --- |
| POST /users | Публичный. `email, password, studentProfile`. Для старых клиентов поддерживается `email, displayName, password` | 201, профиль с ролью student. При включённой почте создаёт письмо подтверждения. Занятый email даёт 409 |
| POST /session | Публичный. `login, password`. Логин — email | 200, пара токенов. Неверные данные или блокировка дают 401. При включённой почте неподтверждённый адрес даёт 403 |
| POST /session/refresh | Публичный. `refreshToken` | 200, новая пара. Предыдущие access и refresh сразу теряют силу. Повтор даёт 401 |
| DELETE /session | Владелец сессии | 204, выход на текущем устройстве |
| DELETE /sessions | Вошедший пользователь | 204, выход со всех устройств |
| GET /users/me | Вошедший пользователь | 200, собственный профиль. Другие сервисы могут проверить access-токен этим вызовом |
| GET /users/directory | Вошедший пользователь. Параметры `q` (до 100 символов), `role` (`student`, `lead`, `teacher`, `admin`), `limit` (1–50, по умолчанию 25) | 200, `{items}` с карточками активных пользователей (`id, fullName, displayName, role, groupId, groupName, leadGroupId, studyMode, contactEmail, avatar`) без логина email и номера билета |
| GET /users/directory/{id} | Вошедший пользователь. UUID активного пользователя | 200, карточка пользователя или 404 |
| PATCH /users/me | Владелец. `displayName` | 200, обновлённый профиль |
| GET /users/me/details | Владелец. `contactEmail` и `avatar`, оба могут быть null |
| PATCH /users/me/details | Владелец. Одно или оба поля. Пустая строка удаляет значение. Аватар — PNG, JPEG или WebP в data URL до 350 000 символов |
| GET /users/me/student-profile | Владелец сессии | 200, `{studentProfile}`. У аккаунта без учебных данных значение `null` |
| PATCH /users/me/student-profile | Владелец с ролью student или lead. Все поля учебных данных | 200, сохранённые учебные данные |
| DELETE /users/me | Владелец. `password` | 204, удалены аккаунт, сессии и почтовые действия |
| POST /password/change | Владелец. `currentPassword, newPassword` | 204, смена пароля, отзыв всех сессий и ссылок сброса |
| GET /password/telegram | Публичный | 200, `{url}` с диплинком бота либо `{url:null}` при отключённой интеграции |
| POST /password/reset | Публичный. `token, newPassword` | 204, новый пароль, отзыв всех сессий и удаление cookie SSO |
| POST /email/resend | Публичный. `email` | 202, пустое тело. Повторный запрос заменяет код подтверждения |
| POST /email/confirm | Публичный. `token` | 204, подтверждённый адрес |
| POST /admin/users | Admin. `email, displayName, password, role` | 201, профиль с указанной ролью |
| DELETE /admin/users/{id} | Admin. UUID другого пользователя | 204, удалены аккаунт и связанные данные |
| GET /admin/users | Admin. Параметры `cursor` (UUID), `limit` (1–100, по умолчанию 50) | 200, `{items, nextCursor}`, порядок по id |
| GET /admin/users/{id} | Admin. UUID пользователя | 200, профиль или 404 |
| PATCH /admin/users/{id} | Admin. Одно или оба поля `role`, `disabled` | 200, профиль. Отзывает сессии, ссылку сброса и код подтверждения почты адресата. Изменение собственного доступа даёт 403 |

Профиль содержит `id` (UUID), `email`, `displayName`, `role` (student, teacher, lead, admin), `emailVerified` и `disabled` (boolean). Email нормализуется к нижнему регистру, максимум 254 символа. Имя после удаления крайних пробелов содержит 1–100 символов. Новый пароль содержит 12–128 символов. Почта служит постоянным логином. Сервер отклоняет неизвестные поля.

### Учебные данные

`studentProfile` при регистрации и тело `PATCH /users/me/student-profile` содержат `fullName` (1–100 символов), `group` (название из расписания, 1–128), `studentIdNumber` (строка, 1–64, включая начальные нули) и `studyMode` (`fullTime` — очная, `partTime` — очно-заочная, `correspondence` — заочная). SSO удаляет крайние пробелы в ФИО, названии группы и номере билета. При регистрации `displayName` по умолчанию берётся из ФИО.

Ответ с учебными данными содержит `fullName, groupId, groupName, studentIdNumber, studyMode`. Для группы сохраняются ID и каноническое название. При отсутствии однозначного совпадения сервер возвращает `400 study_group_not_found`. При недоступности справочника возвращает `503 study_group_catalog_unavailable`. В обоих случаях регистрация или изменение отклоняется целиком. Учебные данные доступны через маршрут владельца, а учебные полномочия определяются действующими назначениями.

### Роли и сессии

Администратор назначает роль «Преподаватель» значением `teacher` при создании пользователя или через `PATCH /admin/users/{id}`. После повторного входа подключённый сервис получает `role: "teacher"` в `GET /users/me`. Публичная регистрация выдаёт `student`.

Ответ входа и обновления содержит `user` (профиль), строки `accessToken` и `refreshToken`, а также сроки `accessExpiresAt` и `refreshExpiresAt` в UTC. Access действует до 15 минут, refresh — до 30 дней от входа. Защищённые маршруты принимают `Authorization: Bearer <accessToken>` или cookie `__Host-sso` с атрибутами Secure, HttpOnly, SameSite=Strict, Path=/. Приоритет у заголовка. Для браузера используйте HTTPS. При потере ответа на обновление сессии выполните вход заново. Ответы SSO используют `Cache-Control: no-store`.

Почтовые коды действуют 30 минут. У пользователя по одному действию каждого назначения, каждый код используется один раз. При выключенной почте запрос письма получает 202, отправка и погашение кодов отключены, вход доступен без подтверждения адреса. При включении существующий пользователь может запросить письмо через /email/resend.

Пример регистрации:

```json
{"email":"student@example.test","displayName":"Студент","password":"example-passphrase"}
```

Ошибки приложения содержат `code`, `message`, `requestId`. Заголовок `Accept-Language: en` выбирает английский, по умолчанию язык русский. Основные коды: 400 invalid_input или invalid_token, 401 unauthorized или invalid_credentials, 403 forbidden или email_unconfirmed, 404 not_found, 409 email_in_use или concurrent_update, 429 rate_limited, 503 database_unavailable. Для публичных операций действует общий лимит в 60 запросов в минуту с IP на экземпляр сервиса. При concurrent_update клиент может перечитать результат и повторить запрос.

`GET /health/ready` проверяет чтение таблицы пользователей и возвращает 200 с `{"status":"ready"}` либо 503 при недоступности БД.

## Привязка Telegram

`GET /api/v1/users/me/telegram-link` возвращает `{linked}`. `POST` возвращает 201 с `{url, expiresAt}` для настроенного имени бота или 503 с кодом `telegram_unavailable`, если привязка отключена в SSO. `DELETE` возвращает 204 и отзывает привязку, активные ссылки и делегированные полномочия.

Маршруты под `/internal/v1/telegram` требуют ключ бота в `Authorization: Bearer …` для следующих операций.

| Метод | Данные |
| --- | --- |
| `POST /redeem` | Принимает `{token, chatId, language}`. Погашает ссылку и начинает настройку с выбора языка. Возвращает 204 или 404. |
| `GET /resolve` | Принимает `chatId` или `userId`. Возвращает `{id, role, chatId, linkId, language, setupStep, scheduleGroupId, accessToken}` или 404. Поле `setupStep` содержит `language`, `group` или `null` после настройки. |
| `PUT /preferences` | Принимает `{chatId, linkId, action, value}`. Действие `language` сохраняет `ru` или `en`, `group` сохраняет ID группы, `continue` завершает настройку и сохраняет ID группы по умолчанию, если пользователь не выбирал другую. Возвращает состояние как у `/resolve` или 404 при недействительной привязке или неподходящем действии. |
| `GET /recipients?after=<UUID>` | Возвращает до 100 UUID активных связанных аккаунтов. |

`GET /internal/v1/telegram/profile` проверяет `Authorization: Telegram …`, срок действия, текущую роль и состояние привязки. Обычная сессия портала и Telegram-полномочия имеют разные контракты.

Роль `lead` требует параметра `leadGroupId` в административной операции назначения. Профиль возвращает идентификатор закреплённой группы. Учётная запись с другой ролью имеет значение null.

## Восстановление пароля

`GET /api/v1/password/telegram` возвращает общую для всех ссылку `https://t.me/{bot}?start=reset_password`. По команде в личном чате бот вызывает `POST /internal/v1/telegram/password-reset` с `{chatId}` и сервисным ключом `Authorization: Bearer …`. SSO возвращает 200 и `{token, expiresAt}` для действующей привязки к активному аккаунту либо 404. При включённой проверке почты аккаунт должен иметь подтверждённый адрес. Маршрут не публикуется в API Gateway.

В `POST /api/v1/password/reset` передаётся одноразовый токен из ссылки бота. Токен действует 10 минут. Выпуск новой ссылки заменяет предыдущую. Использованная, просроченная и отозванная ссылки дают одинаковый ответ `400 invalid_token`. Пароль, погашение токена и отзыв сессий фиксируются одной транзакцией. Состояние подтверждения email сохраняется. Прежний маршрут `/password/forgot` удалён, коды из ранее отправленных писем истекли при переходе. [Заявка без сессии](../../support_service/docs/api-schema.md)

`GET /api/v1/admin/users/overview` требует роль admin и возвращает `{updatedAt,telegramLinks,emailVerification,roles}`. В строке роли находятся `role,count,disabled,unverified`. Неподтверждённые учитываются среди включённых аккаунтов. [Метрики](metrics.md)
