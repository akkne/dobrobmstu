# Хранение Classroom Reservation

Бронь хранится в PostgreSQL Scheduling как строка Requests с kind=booking, status=approved и revision=1. Запись интервала, квитанции и события BookingApproved происходит в одной транзакции. Существующие таблицы, индексы и миграции Scheduling покрывают сценарий без изменения схемы.

Поиск и календарь читают активные Lessons и подтверждённые Requests. Карточка аудитории обновляется из Academic Directory. [Схема Scheduling](../../scheduling/docs/database-schema.md)
