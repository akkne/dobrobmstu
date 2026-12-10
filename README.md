# Университетский портал

Студенты смотрят расписание и получают сообщения, преподаватели подбирают аудитории и подают заявки, администраторы принимают решения. Локальный ИИ-помощник отвечает по доступным пользователю данным.

Внешние запросы портала принимает [API Gateway на .NET](backend/api_gateway/docs/README.md). Регистрацию, вход и восстановление доступа выполняет [SSO на .NET и PostgreSQL](backend/sso/README.md). Первый проверяемый результат разработки — войти под тестовым аккаунтом, выбрать группу, сверить ближайшую пару с ответом помощника и выйти. Весь путь должен работать без интернета.

| Где искать | Что там находится |
| --- | --- |
| [План бэкенда](docs/backend-plan.md) | Серверные компоненты, их стек, данные и этапы разработки |
| [Карта документации](docs/README.md) | Требования, проектные решения и правила разработки |
| [Задачи пользователей](docs/features-description.md) | Обязательный минимум, профильные сценарии и критерии приёмки |
| [Общий контракт API](docs/api-schema.md) | Предлагаемый интерфейс портала |
| `frontend/`, `backend/<service_name>/` | Каталоги интерфейса и серверных микросервисов |
| [burmalstu для iOS и Android](app/README.md) | Мобильный клиент, настройка Gateway и приёмка |
| [Документация микросервиса](docs/microservices/README.md) | Порядок ведения собственного API и схемы БД |
| [tests/](tests/README.md), [тесты SSO](backend/sso/tests/README.md) | Сквозные проверки портала и тесты отдельных микросервисов |

[Messenger](backend/messenger/docs/README.md) обслуживает переписку портала вне лекций. С конфигурацией `infra/compose/compose.messenger.yaml` команды идут через Kafka, участники читают историю через Gateway.

[Сервис нотификаций](backend/notifications/docs/README.md) принимает события Kafka, хранит ленту и планирует отправку. Запуск после настройки `.env` — `docker compose --project-directory . -f infra/compose/compose.yaml up -d --build notifications`.

[Telegram](backend/telegram_bot/docs/README.md) показывает расписание из учебного профиля, принимает вопросы к Copilot, доставляет уведомления и помогает восстановить пароль через привязанный личный чат.

Учебные сервисы доступны через API Gateway. Academic Directory хранит справочник и оценки, Scheduling — занятия и заявки, Personal Planner — личные записи и общие задания. Их изменения поступают через Kafka в AI Context. [Запуск учебного контура](infra/README.md#учебные-сервисы-и-доставка-в-ai-context) · [События и права чтения](docs/portal-events.md)

[Support Service](backend/support_service/docs/README.md) принимает заявки на доступ без входа. Для вошедших пользователей он запрашивает справку у AI Call и регистрирует обращения после подтверждения.

[Library Service](backend/library_service/README.md) принимает метаданные НТБ и передаёт версии карточек через Kafka для поиска помощником.

## Локальная работа

[Демостенд для жюри](infra/runbooks/jury.md) запускается одной командой из свежей копии репозитория.

Для локального запуска шлюза и SSO создайте .env из .env.example, задайте SSO_DB_PASSWORD и выполните `docker compose --project-directory . -f infra/compose/compose.yaml up -d --build api-gateway`. API доступен на http://localhost:8000, готовность проверяет GET /health/ready. По умолчанию SSO_EMAIL_ENABLED=false. [Запуск, создание администратора и тесты](backend/sso/docs/README.md) · [План портала](docs/roadmap.md)

[AI Call Service](backend/ai_call_service/docs/README.md) отвечает о занятиях через Gateway и SSO. Синхронизация университетских данных ожидает согласования; в пустой БД сервис сообщает об этом явно.

[Бронирование аудиторий](backend/classroom_reservation/docs/README.md) подключается оверлеем Compose к вкладке «Университет».

[Навигация по кампусу](frontend/lks/docs/campus-navigation.md) доступна из раздела «Университет» LKS. Она показывает корпуса кампуса, схемы этажей и пошаговый маршрут по зданию.
