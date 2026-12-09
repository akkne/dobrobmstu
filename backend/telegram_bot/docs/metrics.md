# Связанные пользователи и подписки

В PostgreSQL доступен моментальный агрегат для административной панели. Запрос `SELECT count(*) FILTER (WHERE portal_id IS NOT NULL) AS linked, count(*) FILTER (WHERE group_name IS NOT NULL) AS subscribed FROM bot_users` возвращает число привязанных аккаунтов и число подписок на расписание. Измерение относится к моменту чтения и обходится без пользовательских меток. Автоматический экспорт в Grafana запланирован.

В [сквозной проверке](../../../tests/README.md) успешное погашение ссылки увеличивает linked на один, отзыв уменьшает на один. Результаты отправки и повторы учитывает [Notifications](../../notifications/docs/metrics.md).
