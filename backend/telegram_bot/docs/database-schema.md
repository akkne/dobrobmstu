# Хранение и переход

Telegram работает без собственной БД. SSO хранит привязку, одноразовые коды, язык, шаг настройки и выбранную для просмотра группу. [Схема TelegramLinks](../../sso/docs/database-schema.md#telegramlinks)

Notifications хранит настройки уведомлений, очередь и ленту. Прогресс чтения заданий хранит Kafka. [Схема Notifications](../../notifications/docs/database-schema.md)

Чтобы перенести существующие привязки, остановите старого бота и выгрузите связанные аккаунты из его PostgreSQL. Используйте тот же экземпляр бота в Telegram. После обновления и миграций SSO передайте строки в команду импорта. Команды ниже рассчитаны на локальный Compose.

```sh
umask 077
docker exec <старый-контейнер-telegram-db> psql -U telegram -d telegram -At -F "$(printf '\t')" \
  -c "SELECT portal_id,chat_id,language FROM bot_users WHERE portal_id IS NOT NULL" > telegram-links.tsv
docker compose --project-directory . -f infra/compose/compose.yaml run --rm -T sso import-telegram-links < telegram-links.tsv
```

Импорт проверяет существование UUID в SSO и уникальность чата. Повторный запуск пропускает уже перенесённые связи. После сверки количества удалите приватную выгрузку. При отсутствии выгрузки подключите чат снова в веб-разделе уведомлений. Старые незавершённые ссылки, настройки автономных подписок и ключи персонального монитора баллов истекают при переходе. Веб-настройки Notifications сохраняются.
