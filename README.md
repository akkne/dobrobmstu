# Университетский портал

Студенты смотрят расписание и получают сообщения, преподаватели подбирают аудитории и подают заявки, администраторы принимают решения. Локальный ИИ-помощник отвечает по доступным пользователю данным.

Внешние запросы портала принимает [API Gateway на .NET](backend/api_gateway/docs/README.md). Регистрацию, вход и восстановление доступа выполняет [SSO на .NET и PostgreSQL](backend/sso/README.md). Первый проверяемый результат разработки — войти под тестовым аккаунтом, выбрать группу, сверить ближайшую пару с ответом помощника и выйти. Весь путь должен работать без интернета.

| Где искать | Что там находится |
| --- | --- |
| [План бэкенда](docs/backend-plan.md) | 13 сервисов, их стек, данные и этапы разработки |
| [Карта документации](docs/README.md) | Требования, проектные решения и правила разработки |
| [Задачи пользователей](docs/features-description.md) | Обязательный минимум, профильные сценарии и критерии приёмки |
| [Общий контракт API](docs/api-schema.md) | Предлагаемый интерфейс портала |
| `frontend/`, `backend/<service_name>/` | Каталоги интерфейсов и серверных микросервисов |
| [Документация микросервиса](docs/microservices/README.md) | Порядок ведения собственного API и схемы БД |
| [tests/](tests/README.md), [тесты SSO](backend/sso/tests/README.md) | Сквозные проверки портала и тесты отдельных микросервисов |

## Запуск сайта локально через Docker

Установите и запустите [Docker Desktop](https://www.docker.com/products/docker-desktop/) (Mac/Windows) либо Docker Engine с Compose plugin (Linux). В терминале из корня проекта выполните:

```bash
cp .env.example .env
```

Откройте `.env` и задайте непустое локальное значение `SSO_DB_PASSWORD` (например, `local-dev-password`). Затем соберите и запустите сайт и необходимые ему серверные компоненты:

```bash
docker compose up -d --build lks
```

Откройте интерфейс: <http://localhost:3000>. API доступен на <http://localhost:8000>; готовность проверяется запросом `GET /health/ready`. Compose автоматически запустит PostgreSQL, применит миграции SSO и поднимет API Gateway и Portal Service. Первое скачивание базовых образов и сборка могут занять несколько минут.

Полезные команды:

```bash
docker compose ps
docker compose logs -f lks api-gateway sso portal-service
docker compose down
```

Команда `down` останавливает контейнеры, но оставляет данные в томах. Чтобы удалить локальную базу и начать заново, используйте `docker compose down -v`.

[Настройка шлюза и проверка API](backend/api_gateway/docs/README.md) · [SSO, создание администратора и тесты](backend/sso/docs/README.md) · [Инфраструктура Docker](infra/README.md)

[Сервис нотификаций](backend/notifications/docs/README.md) принимает события Kafka, хранит ленту и планирует отправку. Запуск после настройки `.env` — `docker compose up -d --build notifications`.

[Telegram-бот расписания](backend/telegram_bot/docs/README.md) присылает расписание на завтра и напоминает о парах выбранной группы.

[AI Call Service](backend/ai_call_service/docs/README.md) отвечает о занятиях через Gateway и SSO. Синхронизация университетских данных ожидает согласования; в пустой БД сервис сообщает об этом явно.
