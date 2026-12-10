# Telegram, Copilot и уведомления

Нажмите «Привязать Telegram» в веб-разделе «Учёба» (`/study`) или «Уведомления» (`/notifications`). Откроется чат с ботом. Нажмите Start в Telegram, чтобы завершить привязку. В уведомлениях можно отключить чат, выбрать типы уведомлений и задать время напоминаний. Команды `/start` и `/help` открывают меню на русском или английском. В меню доступны «Расписание на завтра», «AI Copilot», «Настройки уведомлений» и переключатель языка.

Бот определяет аккаунт по личному чату через SSO. Personal Planner читает разрешённые учебные группы и занятия у Academic Directory и Scheduling. Кнопка AI Copilot предлагает написать вопрос ответом на сообщение бота. Для вопроса нужна одна доступная группа. Бот проверяет её заново перед запросом, а Python Copilot перечитывает контекст через Planner.

Восстановление пароля запускается с экрана входа или командой `/reset_password`. В привязанном личном чате бот отправляет кнопку с одноразовой ссылкой на портал. Ссылка действует 10 минут. Чат без доступной привязки получает кнопку для заявки в ИТ-поддержку. [Контракт SSO](../../sso/docs/api-schema.md#восстановление-пароля)

Notifications хранит веб-настройки, ленту, сроки и попытки доставки. Бот ставит в очередь напоминания о занятиях и сводки на завтра из Personal Planner, принимает задания Kafka на UUID аккаунта и доставляет их в связанный чат. Перед отправкой бот снова проверяет адресата в SSO, а для напоминаний и сводок перечитывает расписание. Оценки поступают из Academic Directory. С учебным Compose бот принимает переносы и отмены из Scheduling и ставит уведомления в очередь после проверки прав в Planner. События и сроки также доставляются из общего топика Notifications.

## Запуск

В корневом `.env` задайте `TELEGRAM_BOT_NAME` без `@`, токен BotFather в `TELEGRAM_BOT_TOKEN`, случайный `TELEGRAM_SERVICE_KEY` и доступный пользователям HTTPS-origin в `TELEGRAM_WEB_URL`. Для учебных БД и модели используйте [инструкции Compose](../../../infra/README.md#учебные-сервисы-и-доставка-в-ai-context) и [настройку AI Call](../../ai_call_service/docs/README.md). Группы и занятия должны быть заведены в Academic Directory и Scheduling.

```sh
docker compose --project-directory . -f infra/compose/compose.yaml -f infra/compose/compose.academic.yaml -f infra/compose/compose.ai.yaml \
  up -d --build api-gateway planner ai-call-service telegram-bot
```

`TELEGRAM_DIGEST_TIME` задаёт базовое московское время вечерней сводки, по умолчанию 20:00. Персональные интервалы берутся из веб-настроек. Для приёма уже поставленных в очередь уведомлений без группового контекста достаточно базового Compose с SSO и Notifications. Бот запускается в одном экземпляре на токен Telegram.

## Проверки

Выполните из `backend/telegram_bot` с Python 3.12.

```sh
python -m venv .venv
. .venv/bin/activate
pip install -r requirements-dev.txt
ruff check src tests
ruff format --check src tests
mypy src
pytest
```

Тесты проходят оба языка, привязку, расписание, вопрос к Copilot и отзыв доступа на локальных HTTP-границах. [Сквозная проверка SSO, Kafka, Notifications и Bot API](../../../tests/README.md#уведомления-и-telegram) · [Миграция старых привязок](database-schema.md) · [Метрики](metrics.md) · [Контракт](api-schema.md)
