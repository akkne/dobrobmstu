# Технологический стек

| Часть | Соглашение для реализации |
| --- | --- |
| Интерфейс | Клиент звонков в frontend/calling использует Next.js App Router, React, строгий TypeScript и Tailwind CSS 4. ESLint, сборка и Playwright входят в ручной прогон Verify project. [Запуск и версии](live-lectures/FRONTEND.md) |
| Сервер | C#/.NET, Go и Python. Каждый микросервис фиксирует свой язык, поддерживаемую версию среды, зависимости и команды запуска в собственном каталоге |
| API Gateway | ASP.NET Core 10 и YARP 2.3. Маршруты и адреса сервисов задаются конфигурацией |
| Данные | Database per service. Для SSO выбраны PostgreSQL 17, Npgsql и миграции EF Core 10 |
| Транспорт событий | Apache Kafka (`apache/kafka:latest`, одноузловой KRaft). Сервис уведомлений — .NET 10, EF Core, PostgreSQL и Confluent.Kafka |
| Учебные данные и планировщик | `academic_directory`, `scheduling` и `planner` используют собственные базы PostgreSQL, каждый кэширует чтение в Redis и публикует события через Kafka. [Инфраструктура и потоки](portal-events.md) |
| Потребители учебных событий | AI Context читает Kafka и хранит историю и проекции в PostgreSQL, поисковый индекс — в Elasticsearch. Notifications хранит ленту и задания доставки в своей PostgreSQL. [Решение по AI Context](decisions/0026-ai-context-storage.md) |
| Звонки (действующие) | Контроллер live_lectures на Go, pgx и PostgreSQL 17, отдельный chat_service на Go с MongoDB replica set и закрытым S3-хранилищем MinIO, Janus VideoRoom и coturn для WebRTC, Caddy с HTTP/3 для API. [Запуск](live-lectures/RUN.md) |
| Звонки и чат (цель) | Обмен событиями через общую Kafka запланирован. Сейчас Go-контроллер и Go-чат проверяют доступ и подтверждают отзыв по внутреннему HTTP API |
| Новости (цель) | News на .NET с PostgreSQL, Redis и S3 |
| Messenger | .NET 10, Kafka, отдельная MongoDB 8 в режиме replica set и Redis для истории. [Запуск](../backend/messenger/docs/README.md) |
| Telegram и доставка | Telegram на Python, Notifications на .NET с Kafka и PostgreSQL. Привязкой Telegram владеет SSO. Доступны лента и Telegram Bot API. Мобильный push запланирован |
| Каталог НТБ | Library Service использует .NET 10, PostgreSQL 17 и Kafka outbox. Поисковая проекция хранится в AI Context |
| Навигация по кампусам | Routing на .NET 10 с EF Core и PostgreSQL 17. Векторная геометрия хранится в `jsonb`. [Схема БД](../backend/routing/docs/database-schema.md) |
| Помощник (действующий) | Python 3.12/FastAPI, собственные проекции PostgreSQL 17, локальный Ollama, лимит до 8 млрд параметров включительно |
| Помощник (цель) | AI Call на Python, Ollama с локальной моделью до 8 млрд параметров включительно, API контекста. Конкретный артефакт выбирается перед интеграцией |
| Проверки | Unit и integration на уровне микросервиса, e2e через портал. Правила инструментов по языкам приведены в стиле кода |
| Мониторинг | OpenTelemetry на API Gateway, Prometheus для метрик Gateway и Messenger, Loki для журнала операций, Grafana для графиков и поиска. [Локальный запуск](../infra/runbooks/observability.md) |
| Окружение | Docker Compose для локального запуска, GitHub Actions для автослияния PR и ручного прогона проверок. SSO собирается и проверяется с PostgreSQL 17 |

[Стиль кода](code-style.md) · [Журнал решений](decisions/README.md)

[Полный план бэкенда и статус каждого компонента](backend-plan.md)
