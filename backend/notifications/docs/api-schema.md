# Контракт Notifications

Gateway передаёт запросы под `/api/v1/notifications`. Для каждой операции сервис проверяет cookie или bearer через SSO `GET /api/v1/users/me`. Адресат берётся из подтверждённого профиля.

| Метод и суффикс | Результат |
| --- | --- |
| GET /preferences | 200, revision и types. Начальная ревизия 0 |
| PUT /preferences | Полная карта типов и прочитанная revision. 200 с новой ревизией, 400 для некорректной карты, 409 при конфликте |
| GET / | Последние 50 наступивших уведомлений владельца, limit от 1 до 100. Поля id, type, text, dueAt, createdAt, readAt |
| PUT /{id}/read | 204, повтор сохраняет время первого прочтения. 404 для чужой или недоступной записи |

Каждый элемент types содержит enabled и leadMinutes (целые минуты от 0 до 1440). Типы — classStart, scheduleChange (перенос, отмена, аудитория), grades, event, deadline, digest. При наличии scheduledAt срок равен scheduledAt минус leadMinutes, с нижней границей в момент получения. Для scheduleChange интервал 0 означает отправку сразу после известия об изменении. Оценки и другие факты без будущей даты поступают сразу. Изменение настроек пересчитывает ожидающие доставки.

## Kafka

Доверенный издатель отправляет в `notifications.events.v1` одну запись на внутреннего адресата. eventId стабилен для повтора по этому адресату. Дату передавайте в ISO 8601 с часовым поясом. Пример значения:

```json
{"eventId":"cfce83ad-0076-4b6c-bd2d-87d26c51b04d","recipientId":"5199e52e-d457-4753-8db9-35fd18b90d45","type":"classStart","text":"Физика · 08:30 · ауд. 204","scheduledAt":"2026-12-11T08:30:00+03:00","expiresAt":"2026-12-11T08:31:00+03:00"}
```

text содержит 1–4096 символов UTF-16. Необязательные group и sourceRef позволяют боту проверить актуальность источника. defaultLeadMinutes используется до первого сохранения настроек портала. После транзакции inbox фиксирует offset. Некорректная запись пропускается с диагностикой по координатам Kafka.

В `notifications.telegram.v1` поступают id, случайный attempt, recipientId, text, type, group, sourceRef и expiresAt. Бот предъявляет пару внутреннему POST /internal/telegram/{id}/{attempt}/claim. Ответ 200 разрешает отправку, 204 завершает обработку устаревшей или повторной команды. Маршрут доступен внутри стенда. До фиксации смещения бот публикует в notifications.telegram-results.v1 тот же id, attempt, status (sent, retry, obsolete, unlinked, rejected) и retryAfter в секундах. Повтор результата идемпотентен.
