# HTTP API сервиса интеграций

Базовый путь `/api/v1/integrations` проксируется API Gateway. Сервис обращается к SSO `GET /api/v1/users/me` по cookie `__Host-sso` или Bearer. Callback использует одноразовый state, PKCE и cookie привязки браузера. Webhook использует ID канала, ID ресурса, секрет канала и монотонный номер сообщения. Ответы без кэширования, ошибки содержат `code`, `message` и `requestId`. `Accept-Language` задаёт RU или EN.

| Метод | Путь относительно базового | Назначение |
| --- | --- | --- |
| GET | `/providers` | Каталог и флаги включения |
| GET | `/connections`, `/connections/{id}` | Подключения владельца и их состояние |
| POST | `/connections/{providerKey}/init`, `/connections/{id}/reconnect` | OAuth redirect или синхронная проверка пароля приложения iCloud, до 10 секунд |
| GET | `/oauth/{providerKey}/callback` | Завершение OAuth и редирект в настройки портала |
| POST | `/connections/{id}/pause`, `/connections/{id}/resume` | Пауза или возобновление синхронизации |
| POST | `/connections/{id}/disconnect` | Отключение, `dataPolicy` равен `keep_detached` или `purge_imported`; возвращает `cleanupJobId` |
| DELETE | `/connections/{id}/data` | Удаление данных отключённого подключения и его импортированных событий |
| GET | `/connections/{id}/calendars` | Обнаруженные календари; `?refresh=true` ставит задачу повторного обнаружения |
| PUT | `/connections/{id}/calendars/{resourceId}/sync-config` | Настройки календаря по его UUID в интеграции, настройка направления, автозапуска, политики и ожидаемой ревизии |
| POST | `/sync-configs/{id}/sync` | Ставит задачу и возвращает 202 с `jobId`. Режим `incremental` или `full_resync`. |
| GET | `/jobs/{id}`, `/connections/{id}/history` | Задача и история подключения. У истории есть `limit` и `cursor`. |
| GET | `/conflicts` | Конфликты владельца с курсором и лимитом |
| POST | `/conflicts/{id}/resolve` | `keep_internal`, `accept_external` или `dismiss` |
| POST | `/webhooks/{providerKey}` | Уведомление провайдера, 202 после проверки и постановки задачи |
| GET | `/calendar-events` | События локальной проекции владельца. Поддерживает `syncConfigId`, `cursor` и `limit`. |
| POST | `/sync-configs/{id}/events` | Создание локального события выбранного календаря |
| PUT, DELETE | `/sync-configs/{id}/events/{eventId}` | Изменение или удаление записи с `expectedRevision` |

`Idempotency-Key` обязателен при инициализации, повторном подключении и ручном запуске. Совпадающий запрос возвращает прежний OAuth-переход, подключение или задачу. Другое тело с тем же ключом возвращает `409 idempotency_conflict`. Ответ на OAuth сохраняется на 10 минут, остальные квитанции — на сутки. Прямой ответ при повторе возвращает данные ранее созданного подключения. OAuth возвращает только URL авторизации и срок жизни. Пароли приложений входят только в запрос на подключение. В ответе списка календарей `id` — UUID ресурса сервиса для записи настроек, `externalResourceId` — ID/URL внешнего календаря для отображения и диагностики. Для записи `expectedRevision` отсутствует при создании конфигурации и обязателен при её изменении. Цель `personal_calendar/default` соответствует [решению 0061](../../../docs/decisions/0061-integration-personal-calendar-projection.md).

[Полная спецификация](../../../docs/integrations/11-api-specification.md)

Внутренний `GET /internal/v1/operations/overview` отдаёт операционную сводку без пользовательских данных. Снаружи доступен через `/api/v1/admin/operations/sources/integrations` с ролью admin.
