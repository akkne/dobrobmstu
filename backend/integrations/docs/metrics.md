# Наблюдаемость интеграций

Источник измерений и трасс — `Burmalstu.Integrations`. Без настройки коллектора экспорт выключен. Для сбора задайте `OTEL_EXPORTER_OTLP_ENDPOINT` с адресом коллектора OpenTelemetry. В коллекторе экспортируйте метрики в Prometheus, трассы в установленное хранилище. Сервис отправляет только именованные метрики и явно созданные spans. URL провайдера, секреты, заголовки и содержимое событий в телеметрию не передаются. [Экспорт OTLP для .NET](https://opentelemetry.io/docs/languages/dotnet/exporters/)

| Метрика OTLP | Источник и единица | Допустимые метки |
| --- | --- | --- |
| `portal.integrations.job_attempts` | Завершение сохранённой попытки, шт. Повторы считаются отдельно | `kind` из списка видов задач, `outcome` из категорий результата |
| `portal.integrations.job_duration` | Гистограмма времени попытки, секунды | Те же |
| `portal.integrations.queue_depth` | Снимок количества ожидающих и отложенных задач, раз в минуту | Без меток приложения |
| `portal.integrations.queue_oldest` | Возраст старейшей ожидающей задачи, секунды | Без меток приложения |
| `portal.integrations.credential_refreshes` | Попытка обновления токена после захвата аренды, шт. | `outcome` из закрытого перечня результатов |
| `portal.integrations.webhooks` | Проверенные сообщения, шт. Повтор учитывается отдельно | `outcome=accepted\|duplicate` |
| `portal.integrations.outbox_errors` | Сбой попытки публикации, шт. | Без меток приложения |
| `portal.integrations.outbox_published` | Транзакция отмечена опубликованной после подтверждения Kafka, шт. | Без меток приложения |
| `portal.integrations.outbox_oldest` | Возраст старейшего неопубликованного события, секунды | Без меток приложения |

В Prometheus с преобразованием имён и единиц используйте `sum by (kind, outcome) (rate(portal_integrations_job_attempts_total[5m]))`, `histogram_quantile(0.95, sum by (le, kind) (rate(portal_integrations_job_duration_seconds_bucket[5m])))` и `max(portal_integrations_queue_oldest_seconds)`. Последний запрос учитывает, что несколько воркеров измеряют один PostgreSQL. В панели очередей показывайте рядом `max(portal_integrations_outbox_oldest_seconds)` и `increase(portal_integrations_outbox_errors_total[5m])`.

Проверка на стенде: запустите ручную синхронизацию тестового календаря и найдите одну завершённую попытку в `job_attempts` и span `integrations.job`. Для проверки повторов временно остановите тестовый Kafka, создайте локальное событие, убедитесь в росте возраста outbox и восстановите брокер. После подтверждения публикации возраст снижается, `eventId` остаётся прежним. [Порядок диагностики](../../../docs/integrations/14-observability.md)

Панель читает последнее успешное завершение, активные задания, повторные попытки, возраст старейшего задания и число нерешённых конфликтов напрямую из PostgreSQL. `failures` перечисляет до 12 кодов терминальных ошибок по заданиям, завершённым за последние 24 часа. Проверка — завершить успешное тестовое задание, оставить одно в очереди и сверить значения через Gateway.
