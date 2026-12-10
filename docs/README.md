# Карта документации

[Демостенд для жюри](../infra/runbooks/jury.md) — чистый локальный запуск, тестовые аккаунты и диагностика.

[API Gateway](../backend/api_gateway/docs/README.md) — внешний адрес, маршруты и [метрики состояния портала](../backend/api_gateway/docs/metrics.md).

[SSO](../backend/sso/docs/README.md) — запуск, контракт управления аккаунтами, модель данных и проверка восстановления пароля.

[Messenger](../backend/messenger/docs/README.md) — переписка вне лекций, команды Kafka, история и [метрика сохранённых сообщений](../backend/messenger/docs/metrics.md).

[Платформа интеграций](../backend/integrations/docs/README.md) — запуск, календарные подключения и [метрики](../backend/integrations/docs/metrics.md).

[Сервис нотификаций](../backend/notifications/docs/README.md) — настройки, лента, доставка через Kafka и запуск.

[Telegram](../backend/telegram_bot/docs/README.md) — расписание, Copilot и доставка. [Метрики](../backend/telegram_bot/docs/metrics.md).

[Учебный справочник](academic-directory.md) и [личный планировщик](personal-planner.md) — проект моделей, прав доступа и API для учебных групп, расписания и личного календаря.

[События портала, уведомления и контекст ИИ](portal-events.md) — инфраструктура пяти сервисов, три источника Kafka, доставка пользователям и поиск через Elasticsearch.

[Онлайн-лекции](live-lectures/README.md) — приглашения, участники, чат, звук, камера и демонстрация экрана, [запуск клиента](live-lectures/FRONTEND.md) и план разработки.

[Academic Directory](../backend/academic_directory/docs/README.md), [Scheduling](../backend/scheduling/docs/README.md), [Personal Planner](../backend/planner/docs/README.md) и [AI Context](../backend/ai_context/docs/README.md) — запуск, HTTP API, миграции и обработка учебных событий Kafka.

[Журнал успеваемости](gradebook.md) — личные оценки, журнал пары и порядок проверки доступа.

[Панель администратора](admin-workspace.md) — сводка, обращение от поступления до решения, очередь бронирования и управление аккаунтами.

[Support Service](../backend/support_service/docs/README.md) — обращения в службы, документы AI Context и Kafka. [Метрики](../backend/support_service/docs/metrics.md).

[Навигация по кампусу в LKS](../frontend/lks/docs/campus-navigation.md) — источники, статус планов корпусов и построение маршрута.

[Routing Service](../backend/routing/docs/README.md) — каталог кампусов, поэтажные планы, граф проходов и публикация новых корпусов.

[Library Service](../backend/library_service/docs/README.md) — поставка карточек НТБ, каталог и [метрики импорта и доставки](../backend/library_service/docs/metrics.md).

| Документ | Когда обновлять |
| --- | --- |
| [План бэкенда](backend-plan.md) | Границы серверных компонентов, текущий и целевой стек, владельцы данных и этапы |
| [Метрики бэкенда](metrics.md) | При выборе показателей для администратора и эксплуатации и при добавлении измерений в сервис |
| [Функции](features-description.md), [карта экранов](screens.md), [план](roadmap.md) | При изменении пользовательского сценария или объёма этапа |
| [Архитектура](architecture.md), [стек](tech-stack.md) | При выборе границ, зависимостей и технологий |
| [Стиль кода](code-style.md), [дизайн-система](design-system.md), [DESIGN.md](DESIGN.md) | При изменении общих правил реализации и интерфейса |
| [Общий API](api-schema.md), [API и БД отдельного микросервиса](microservices/README.md) | В PR с изменением контракта или миграцией |
| [Журнал решений](decisions/README.md) | При каждом принятом решении |
| [Платформа интеграций и карточки моделей](integrations/README.md) | Архитектура внешних сервисов (Google/Apple Calendar и др.) и регламент AI-адаптеров |
| [Git и CI](git/README.md), [Docker и выкладка](../infra/README.md) | При изменении проверок, настроек репозитория или порядка запуска |
| [Сквозная приёмка](../tests/README.md), [проверки сервиса](../backend/sso/tests/README.md) | При изменении ожидаемого результата или порядка проверки |

[AI Call Service](../backend/ai_call_service/docs/README.md) — локальные вопросы, проекции, блокеры синхронизации и [метрики ответа](../backend/ai_call_service/docs/metrics.md).

[Classroom Reservation](../backend/classroom_reservation/docs/README.md) — подбор, бронирование и календарь аудитории. [Метрики](../backend/classroom_reservation/docs/metrics.md)
