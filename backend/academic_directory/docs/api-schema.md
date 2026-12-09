# Контракт · Учебный справочник

Проект v1 от 2026-12-10. Все операции ниже запланированы. Публичные пути приведены относительно `/api/v1`, внутренние — полностью. [Общие типы, доступ и ошибки](../../../docs/api-schema.md).

[Тела и доступ для операций справочника](../../../docs/academic-directory.md). Чтение: `GET /academic/me`, `/academic/me/offerings`, `/groups`, `/groups/{groupId}`, `/groups/{groupId}/members`, `/offerings/{offeringId}`, `/teachers`, `/teachers/{teacherId}`, `/directory/rooms/{roomId}`. Изменения: `POST /admin/academic/group-transfers` и `POST /admin/academic/group-role-assignments` с проверкой администраторской роли и периода полномочий.

Предложение для оценок: `GET /academic/me/grades?offeringId=…` возвращает 200 и собственные записи с assessmentId, offeringId, value, scale и assessedAt. Источник и интерфейс ввода оценок открыты. Истёкшая сессия даёт 401, отсутствие данных при успешном чтении — пустой список.

Публикует изменения членства, ролей и помещений в `academic-directory.events.v1`. [Версия, ключ и повтор события](../../../docs/portal-events.md).
