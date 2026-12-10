# Наблюдаемость AI Context

ASP.NET Core публикует `http.server.request.duration` и `http.server.active_requests`. Контрольные маршруты `/health/live` и `/health/ready` различают работающий процесс и готовую схему PostgreSQL. Отдельный экспортёр пока не подключён.

Для диагностики подключите `dotnet-counters monitor --process-id <pid> --counters Microsoft.AspNetCore.Hosting` и выполните серию запросов к внутренним маршрутам. Группируйте HTTP-статусы по шаблону маршрута. AI Call записывает код результата запроса с техническим request ID, включая `context_unavailable`, `data_not_synchronized`, `data_stale` и `data_outside_coverage`. Сессии, группы, учебный текст и служебный секрет не используются как метки.
