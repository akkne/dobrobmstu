# Контракт · Расписание и бронирование

Проект v1 от 2026-12-10. Все операции ниже запланированы. Публичные пути приведены относительно `/api/v1`, внутренние — полностью. [Общие типы, доступ и ошибки](../../../docs/api-schema.md).

| Операция | Вход / доступ | Результат |
| --- | --- | --- |
| GET /groups/{groupId}/schedule | Доступ к группе, from и to со смещением | 200, занятия с id, title, startsAt, endsAt, room |
| GET /rooms | Преподаватель/администратор, from, to, capacity, equipment | 200, подходящие помещения |
| POST /requests | Преподаватель, kind, roomId, startsAt, endsAt, lessonId для переноса | 201, id и pending |
| GET /requests/{id} | Автор или уполномоченный администратор | 200, состояние и revision |
| POST /requests/{id}/decision | Администратор, decision и revision | 200 при фиксации, 409 при пересечении или устаревшей версии |
| POST /requests/{id}/cancel | Автор, revision | 200 и cancelled |

Команды заявок принимают Idempotency-Key. Повтор с исходным телом возвращает сохранённый результат. Издатель передаёт LessonRescheduled, LessonCancelled, BookingApproved в `scheduling.events.v1`. Для переноса нужны прежние и новые интервалы и аудитории.
