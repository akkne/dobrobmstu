# Scheduling

Сервис расписания и бронирования на ASP.NET Core 10. PostgreSQL хранит конкретные занятия, заявки, решения и исходящие события. Kafka доставляет изменения, Redis ускоряет чтение расписания. Метрики одобренных переносов, конфликтов и очереди публикации доступны по данным PostgreSQL.

[Запуск](docs/README.md) · [API](docs/api-schema.md) · [Примеры команд и импорта](docs/commands.md) · [Схема БД](docs/database-schema.md) · [Метрики](docs/metrics.md) · [Проверки](tests/README.md)
