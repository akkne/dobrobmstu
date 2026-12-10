# Docker и локальная выкладка

## Структура

- [compose/](compose/) — базовый Compose и оверлеи сервисов. [Тестовые оверлеи](compose/tests/) сгруппированы по контурам.
- [images/](images/) — контексты сборки [Caddy](images/caddy/), [Janus](images/janus/) и [coturn](images/coturn/) для онлайн-лекций.
- [runbooks/](runbooks/) — инструкции по выкладке [AI Context](runbooks/ai/ai-context-rollout.md), [личного планирования](runbooks/ai/ai-personal-planning-rollout.md) и [News](runbooks/news/news-volga-stand-02.md).

## Первоначальная настройка

[Демостенд для жюри](runbooks/jury.md) автоматически готовит окружение и запускает локальные сервисы.

Выполняйте команды из корня репозитория и указывайте `--project-directory .`. Так Compose использует корневой `.env`, имя проекта и пути к исходникам. Базовый файл `infra/compose/compose.yaml` указывайте первым через `-f` или `COMPOSE_FILE`, затем добавляйте оверлеи в порядке для нужного контура. Для существующего стенда обновите пути в командах, скриптах и `COMPOSE_FILE`, сохранив прежние имя проекта, порядок оверлеев, профили и файл окружения.

Добавь Dockerfile и .dockerignore в каталоги приложений. В контекст сборки исключи зависимости, локальные настройки, секреты и результаты предыдущей сборки. Укажи порт каждого процесса в [.env.example](../.env.example). Приложения внутри контейнеров должны слушать на всех интерфейсах. Передай необходимые серверные параметры в [Compose](compose/compose.yaml). Для постоянных данных определи именованные тома. Для каждого появившегося микросервиса укажи контекст сборки backend/<service_name>, его собственное хранилище, команду миграций и проверку готовности. Шлюз работает без хранилища. Команда `docker compose --project-directory . -f infra/compose/compose.yaml up -d --build api-gateway` запускает sso-db, применяет миграции через sso-migrate, затем запускает SSO и шлюз. Внешний порт публикует шлюз. [Настройка шлюза](../backend/api_gateway/docs/README.md) [Запуск и проверка SSO](../backend/sso/docs/README.md)

Для проверки Kafka запускайте `docker compose --project-directory . -f infra/compose/compose.yaml up -d --build notifications`. Внутренний брокер `kafka:9092` хранит записи и смещения в томе `kafka-data`. [Команды проверки потребителя](../backend/notifications/docs/README.md)

## Образы PostgreSQL и восстановление после перезагрузки

`POSTGRES_IMAGE` в корневом `.env` задаёт один образ для `sso-db`, `ai-call-db` и, при запуске онлайн-лекций, `live-db`. По умолчанию используется `postgres:17`. У каждой базы свой прежний именованный том. Для существующих томов выбирайте образ PostgreSQL 17. Смена старшей версии требует отдельной миграции данных.

На целевом стенде проверены следующие образы. Скопируйте нужные значения в существующий `.env` после проверки, что они подходят всем включённым профилям.

```dotenv
POSTGRES_IMAGE=postgres@sha256:97fb53376be3e4fb1a8a61421daa69dcc3bf2fa39bda3259f5245f9a455af1a9
OLLAMA_IMAGE=ollama/ollama@sha256:8079c3b9ed3c128e1eb2f5f59157f5ad895b7050eb8a9fcd4c06f496b282c3fd
```

Ollama по этому digest имеет версию 0.40.21. Для применения настроек запустите обычный `docker compose up -d` с тем же именем проекта, набором Compose-файлов, профилями и списком сервисов, что и при первоначальной выкладке. Compose пересоздаст контейнеры с изменившейся конфигурацией и подключит существующие тома. Сохраните исходные реквизиты подключения и внешний том `ai-ollama-models`. Команды удаления томов для этого обновления не нужны.

На Ubuntu проверьте, что Docker запускается при загрузке (`systemctl is-enabled docker`). Docker поднимет существующие постоянные контейнеры с `restart: unless-stopped`. Контейнеры, остановленные оператором, останутся остановленными. Одноразовые миграции, создание топиков Kafka и инициализация MongoDB имеют `restart: "no"`. При явном `docker compose up` Compose снова проверяет зависимости; после перезагрузки Docker восстанавливает контейнеры самостоятельно и не ждёт их в порядке `depends_on`. Готовность нужно измерять по HTTP, поскольку статус `running` появляется раньше. [Политики перезапуска Docker](https://docs.docker.com/engine/containers/start-containers-automatically/) · [Порядок запуска Compose](https://docs.docker.com/compose/how-tos/startup-order/)

Для проверки плановой перезагрузки на отдельном стенде до и после загрузки выполните команды ниже из каталога развёрнутого проекта. Пример использует AI overlay и стандартный порт Gateway. Для проекта без AI используйте только основной Compose-файл и первую HTTP-проверку. Подставьте имя проекта и порт, если они менялись при выкладке.

```bash
docker compose --project-directory . -f infra/compose/compose.yaml -f infra/compose/compose.ai.yaml ps -a
curl --fail --retry 30 --retry-all-errors --retry-delay 2 --max-time 10 http://127.0.0.1:8000/health/ready
curl --fail --retry 12 --retry-all-errors --retry-delay 5 --max-time 300 http://127.0.0.1:8000/health/assistant/ready
```

После перезагрузки выполните проверку перед любым `docker compose up`, чтобы проверить именно автоматическое восстановление. Ожидается HTTP 200 на обоих маршрутах. AI readiness включает загрузку модели и пробы RU/EN, поэтому может восстановиться позже SSO. `sso-migrate` и `ai-call-migrate` должны остаться в `Exited (0)`; при сравнении до и после их время запуска должно совпасть. Если зависимость не восстановилась, проверьте состояние и логи её контейнера перед ручным запуском. [Запуск и диагностика AI](../backend/ai_call_service/docs/README.md)

## Обновление после слияния

1. Выполни `docker compose ls` и определи имя работающего проекта. Проверь контейнеры этого проекта командой `docker ps --filter label=com.docker.compose.project=<имя>`. Если сервисы приложений отсутствуют, проверь процессы, запущенные напрямую из репозитория. Если приложения остановлены, пропусти выкладку.
2. Обнови работающий экземпляр версией из `main`. При автообновлении исходников проверь результат. При изменении зависимостей или конфигурации пересобери затронутый сервис тем же способом, которым он запущен. Для Compose укажи корень репозитория через `--project-directory`, прежнее имя проекта и обновлённые пути к файлам, затем выполни `up -d --build <сервис>`. При изменении схемы примени миграции. Сохрани локальные данные и тома.
3. Проверь API, открытие интерфейса и изменённый пользовательский сценарий по фактическому адресу. Запиши адрес и результат.

## Серверное окружение

Среда размещения будет выбрана при подготовке первой выкладки. В рабочей инструкции зафиксируй адрес, способ доставки настроек, применение миграций и проверку после обновления. Реальные секреты храни вне репозитория.

## Приёмка локального запуска

При сдаче основы укажи проверенные версии инструментов, команды подготовки зависимостей и локальных ресурсов ИИ, миграций, создания трёх синтетических аккаунтов и запуска. Опиши получение тестовых реквизитов и сброс только демонстрационного состояния. Пройди основной путь при отключённой внешней сети, запиши адреса, команды проверки и результат повторного прогона после сброса.

## Учебные сервисы и доставка в AI Context

Учебный контур использует отдельные базы. После включения overlay заполните справочник, привяжите учебные профили к UUID существующих аккаунтов SSO и загрузите занятия. Данные работающего фасада ЛКС остаются в его томе. [Примеры наполнения](../backend/academic_directory/docs/commands.md)

В .env задайте четыре пароля PostgreSQL и CONTEXT_SERVICE_KEY из раздела infra/compose/compose.academic.yaml в [.env.example](../.env.example). Для каждого значения используйте `openssl rand -hex 32`. Из корня проекта запустите учебный контур вместе со шлюзом и SSO.

```bash
docker compose --project-directory . -f infra/compose/compose.yaml -f infra/compose/compose.academic.yaml up -d --build api-gateway academic-directory scheduling planner ai-context
docker compose --project-directory . -f infra/compose/compose.yaml -f infra/compose/compose.academic.yaml ps
```

Шлюз принимает публичные запросы на http://localhost:8000. AI Context доступен другим сервисам по http://ai-context:8080 в сети Compose. Kafka хранит предметные события в трёх топиках с тремя партициями каждый. У каждого издателя отдельные PostgreSQL и Redis в собственной сети. У AI Context есть собственные PostgreSQL и Elasticsearch. Данные PostgreSQL, брокера и индекса переживают пересоздание контейнеров в именованных томах.

## Messenger

В `.env` задайте разные пароли `MESSENGER_MONGO_ADMIN_PASSWORD` и `MESSENGER_DB_PASSWORD`. Для каждого выполните `openssl rand -hex 32`. Второй пароль входит в MongoDB URI. Первый запуск создаёт ключ репликации, одноузловой replica set, прикладного пользователя MongoDB и топик с тремя партициями. Повторный запуск сохраняет данные и применяет индексы.

```bash
docker compose --project-directory . -f infra/compose/compose.yaml -f infra/compose/compose.messenger.yaml up -d --build api-gateway
```

Для работающего экземпляра добавьте `-f infra/compose/compose.messenger.yaml` к его текущему набору файлов Compose и сохраните имя проекта. Шлюз переключит раздел `/api/v1/messenger` с локального фасада на Messenger. Сервис начинает с пустой собственной БД. [Контракт, команды проверки и метрики](../backend/messenger/docs/README.md)

## Classroom Reservation

Для уже работающего LKS добавьте `infra/compose/compose.classroom.yaml` к текущей конфигурации с тем же именем проекта и существующим файлом .env. Этот оверлей добавляет Classroom Reservation, Scheduling и Academic Directory со своими томами. Для установленного академического стека сервис уже включён в `infra/compose/compose.academic.yaml`. [Настройка, регистрация аудиторий и проверка](../backend/classroom_reservation/docs/README.md)

## Обращения в службы

Добавьте `infra/compose/compose.support.yaml` после учебного и AI-оверлеев. Для работающего экземпляра используйте текущие имя проекта и набор файлов Compose, добавив недостающие оверлеи. Укажите новые настройки в `.env`, затем пересоберите `lks` и зависимости. [Запуск и проверка](../backend/support_service/docs/README.md)

Для заявок о доступе с экрана входа достаточно `infra/compose/compose.support-access.yaml` и `SUPPORT_DB_PASSWORD`. Этот вариант публикует форму подачи и очередь администратора без AI Call и его зависимостей. [Порядок запуска](../backend/support_service/docs/README.md#запуск)

## News

Новостной стек подключается через `infra/compose/compose.news.yaml`. В нём собственные сети и тома PostgreSQL и MinIO. Redis хранит временные подписи. Команды запуска, диагностики и согласованной резервной копии в [паспорте News](../backend/news/docs/README.md).

Публичный интерфейс и редакция добавляются через `infra/compose/compose.portal-pages.yaml`. TLS завершается внешним reverse proxy. [Инструкции и восстановление](../frontend/static-pages/README.md).

[Регламент развёртывания на volga-stand-02](runbooks/news/news-volga-stand-02.md).
