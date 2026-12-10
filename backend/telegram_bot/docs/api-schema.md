# Контракт Telegram

Привязку личного чата обслуживает SSO. Веб использует `GET`, `POST` и `DELETE /api/v1/users/me/telegram-link`; личный `/start <код>` передаёт одноразовый код в SSO. [Привязка и проверка полномочий](../../sso/docs/api-schema.md#привязка-telegram)

Бот регистрирует `/start`, `/help` и `/reset_password` в Bot API и принимает обновления `message` и `callback_query` из личного чата. Inline-меню передаёт действие и язык. Ссылка настроек открывает `/notifications?lang=ru|en`. Copilot принимает до 2000 символов ответом на подсказку этого бота. Отправитель обновления должен совпадать с владельцем личного чата. [Telegram Bot API](https://core.telegram.org/bots/api)

`/reset_password`, `/start reset_password` и кнопка восстановления в меню создают запрос к SSO с ID личного чата. При успехе бот отправляет защищённое сообщение с кнопкой портала на `TELEGRAM_WEB_URL`. Маршрут `/auth?mode=recovery&lang=ru|en` получает одноразовый токен во фрагменте `#reset=…`. Если SSO возвращает 404, бот открывает форму заявки по `/auth?mode=recovery&lang=ru|en&support=1`. [Контракт восстановления](../../sso/docs/api-schema.md#восстановление-пароля)

После погашения ссылки бот читает шаг настройки и выбранную группу через `GET /internal/v1/telegram/resolve` в SSO. `PUT /internal/v1/telegram/preferences` сохраняет выбор языка, выбранную группу и завершение настройки. Бот принимает номер или название группы ответом на свой запрос.

Бот передаёт выданные SSO полномочия в `Authorization: Telegram …`. Группу по номеру или названию проверяет каталог Academic Directory. Расписание своей группы и вопросы Copilot используют учебный контекст Planner. Расписание другой группы читает отдельный маршрут Scheduling, который возвращает занятия для всей группы. [Academic Directory](../../academic_directory/docs/api-schema.md#внутренний-api) · [Scheduling](../../scheduling/docs/api-schema.md) · [Personal Planner](../../planner/docs/api-schema.md#контекст-telegram) · [AI Call](../../ai_call_service/docs/api-schema.md#вопросы-из-telegram)

## Доставка

Telegram публикует напоминания о начале пары и сводки в `notifications.events.v1`. Ключ события включает UUID адресата, группу, идентификатор занятия или страницы сводки и время. Изменение текста сохраняет ключ и обновляет версию. Задания из `notifications.telegram.v1` обрабатывает группа `telegram-delivery-v1`. Бот захватывает попытку в Notifications и проверяет привязку в SSO. Задание с учебной группой дополнительно проверяется в Planner. Напоминание о занятии проверяет идентификатор и время в актуальном расписании. По окончании попытки бот публикует `notifications.telegram-results.v1` и подтверждает смещение. [Контракт Kafka](../../notifications/docs/api-schema.md)


При включённом учебном Compose группа `telegram-scheduling-changes-v1` читает `LessonRescheduled` и `LessonCancelled` в `scheduling.events.v1`. Бот публикует событие `scheduleChange` адресату после проверки его доступа к версии занятия. При отправке доступ и версия проверяются повторно. События `grades` от Academic Directory содержат UUID адресата и факт изменения. [Владельцы учебных событий](../../../docs/portal-events.md)
