# Наблюдаемость News

News возвращает локализованные ошибки с техническим `requestId` и записывает код ошибки в структурированный журнал. Для наблюдения за PostgreSQL и, при включённом медиа, MinIO доступен `GET /health/ready` с HTTP 200 или 503. Эта проверка не обращается к SSO. HTTP-метрики `http.server.request.duration` и `http.server.active_requests` доступны через стандартные инструменты ASP.NET Core. Сборщик Prometheus и панели Grafana сервисом не подключены.

| Метрика | Тип и единица | Источник и проверка |
| --- | --- | --- |
| `portal.news.publications` | Счётчик публикаций без меток | После подтверждённого создания published либо перехода draft → published. Обычная правка счётчик не меняет |
| `portal.news.request.errors` | Счётчик запросов по `error_code` | Запись HTTP-ошибки. `concurrent_update` отделяет конфликты, `identity_unavailable` — сбой SSO |
| `portal.news.media.uploads` | Счётчик загрузок | После завершения записи метаданных |
| `portal.news.media.upload.bytes` | Счётчик байт | Сумма размеров успешных загрузок |
| `portal.news.media.cache.reads` | Счётчик по `outcome` | Запросите вложение дважды для `miss` и `hit`. Остановите Redis в тестовой среде для `unavailable` |
| `portal.news.media.cleanup.pending` | Gauge количества заданий | Включает ожидающие отсроченной обработки и повтора |
| `portal.news.media.cleanup.failures` | Счётчик попыток | Ошибка удаления из MinIO. Повтор происходит после backoff |
| `http.server.request.duration` | Гистограмма в секундах | Стандартная метрика ASP.NET Core по шаблону маршрута и статусу |

Метр приложения называется `Portal.News`. Для локального измерения подключите `dotnet-counters monitor --process-id <pid> --counters Portal.News,Microsoft.AspNetCore.Hosting` и опубликуйте черновик, затем отправьте правку с устаревшей ревизией. После подключения экспортёра используйте прирост счётчика публикаций за выбранный период и группировку ошибок по `error_code`. Метки должны ограничиваться известными операциями и исходами. Запросы метрик и события исключают реквизиты сессий, текст новостей, ID пользователей и подписанные ссылки.
