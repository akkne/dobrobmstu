# Контракт · Мессенджер портала

Проект v1 от 2026-12-10. Все операции ниже запланированы. Публичные пути приведены относительно `/api/v1`, внутренние — полностью. [Общие типы, доступ и ошибки](../../../docs/api-schema.md).

| Внешняя операция (проект) | Доступ и вход | Успех |
| --- | --- | --- |
| GET /messenger/conversations | Участник портала | 200, список своих диалогов |
| POST /messenger/conversations | Инициатор, memberIds, Idempotency-Key | 202, commandId |
| GET /messenger/conversations/{id}/messages | Член диалога, cursor/limit | 200, items с id, seq, authorId, text и sentAt |
| PUT /messenger/conversations/{id}/messages/{clientMessageId} | Член диалога, text | 202, commandId, статус выдаёт следующая операция |
| GET /messenger/commands/{id} | Инициатор команды | 200, applied с resourceId или rejected с code; до фиксации результата — 404 |

Проект топика `messenger.commands.v1`: Gateway публикует commandId, type, conversationId, actorId, clientMessageId при отправке и payload. Группа Messenger проверяет членство перед записью. Повтор того же ID и тела возвращает прежний результат, другое тело конфликтует. 202 выдаётся после подтверждения брокера. До обработки команды запрос статуса может вернуть 404. После 202 клиент повторяет чтение с задержкой либо переотправляет исходную команду с прежним ключом. Для команды другого инициатора статус всегда скрыт.
