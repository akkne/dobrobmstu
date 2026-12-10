# Метрики Telegram

В SSO доступно число активных привязок. Для PostgreSQL с выключенным подтверждением почты проверьте его запросом `SELECT count(*) FROM "TelegramLinks" AS l JOIN "Accounts" AS a ON a."Id" = l."AccountId" WHERE l."ChatId" IS NOT NULL AND NOT a."Disabled"`. На стенде с подтверждением почты добавьте `AND a."EmailVerified"`. Показатель не содержит пользовательских меток. Экспорт в Prometheus пока не подключён.

[Сквозная проверка](../../../tests/README.md#уведомления-и-telegram) проверяет погашение ссылки и отзыв привязки. Задания, результаты и повторы считает [Notifications](../../notifications/docs/metrics.md). Ошибки ответов Copilot учитываются в журнале [AI Call](../../ai_call_service/docs/README.md).
