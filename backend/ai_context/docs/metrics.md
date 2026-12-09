# Метрики AI Context

.NET Meter `AiContext.Index` публикует измерения работающего индексатора. Экспорт Prometheus, панели Grafana и мониторинг Kafka настраиваются окружением.

| Имя | Источник, тип и единица | Панель и запрос после подключения экспортёра |
| --- | --- | --- |
| ai_context_index_attempts | Счётчик завершившихся HTTP-попыток индексатора. Метка outcome принимает success или error. Успешный безопасный повтор или вытесненная старшая версия дают success | Ошибки за пять минут, `sum(increase(ai_context_index_attempts_total{outcome="error"}[5m]))` |
| ai_context_index_duration | Гистограмма длительности той же попытки, секунды, те же метки | p95 записи, `histogram_quantile(0.95,sum by(le)(rate(ai_context_index_duration_seconds_bucket[5m])))` |

При обработке одинакового Kafka-события повторное задание не создаётся. Каждая реальная попытка отправки измеряется отдельно. Для ручной проверки подключите `dotnet-counters monitor --process-id PID --counters AiContext.Index` и отправьте событие с остановленным Elasticsearch. После восстановления появится success. IndexQueueTests подключает MeterListener к индексатору и проверяет четыре измерения длительности, один исход error и три success при отказе, обновлении версии и пересборке. [Команда проверки](../tests/README.md)

Глубина и возраст очереди доступны оператору через Count и минимальное QueuedAt таблицы IndexJobs. Отставание чтения контролируется по группе Kafka `ai-context-v1`. Экспорт возраста очереди и Kafka lag пока требует настройки.
