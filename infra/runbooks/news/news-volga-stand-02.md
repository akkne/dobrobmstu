# Развёртывание News на volga-stand-02

Процедура рассчитана на действующий проект Compose с SSO, Gateway и AI Call Service. Сборка и запуск разрешаются оператором в согласованное окно. Проверки совместимости проводились на локальном стенде и по итоговой конфигурации Compose. На сервере требуется подтвердить фактические домены, ресурсы, набор файлов Compose и доступность текущих сервисов.

## 1. Инвентаризация до запуска

Определите имя действующего проекта по меткам контейнера Gateway. Если Gateway несколько, выберите тот, который обслуживает нужный стенд.

```bash
docker compose version
docker buildx version
docker ps --filter label=com.docker.compose.service=api-gateway \
  --format 'table {{.ID}}\t{{.Names}}\t{{.Ports}}'
docker inspect --format '{{index .Config.Labels "com.docker.compose.project"}} {{index .Config.Labels "com.docker.compose.project.working_dir"}} {{index .Config.Labels "com.docker.compose.project.config_files"}}' "$gateway"
docker ps -a --filter "label=com.docker.compose.project=$project"
docker volume ls --filter "label=com.docker.compose.project=$project"
docker volume inspect ai-ollama-models --format '{{.Name}}'
docker info --format '{{.DockerRootDir}}'
df -h "$docker_root"
free -h
```

Задайте `gateway` по первому выводу, `project` по метке и `docker_root` по `docker info`. Снимите список текущих ID контейнеров и томов. Отдельно запишите текущий статус SSO, Assistant и Notifications, если этот сервис установлен. Для AI Call на текущем Gateway исходная проверка — `/health/assistant/ready`. Убедитесь, что выбранный порт `PORTAL_PAGES_PORT` свободен на loopback и его может проксировать существующий TLS ingress.

Подготовьте отдельный checkout согласованной ревизии. Сохраните прежний checkout, конфигурацию входного прокси и исходный набор Compose-файлов в том же порядке. Для новой команды воспроизведите список файлов из действующего проекта, включая локальные overrides. Проверьте, что bind mounts, при необходимости, ссылаются на прежние данные. Перед сборкой сохраните локальную ссылку на прежний образ Gateway. Она нужна, даже если сборка заменит обычный тег.

```bash
previous_gateway="volga-gateway-before-news:$(date +%Y%m%d-%H%M%S)"
docker image tag "$(docker inspect --format '{{.Image}}' "$gateway")" "$previous_gateway"
```

Не меняйте имя проекта. Этот параметр связывает обновление с существующими контейнерами, сетью и томами. Сохраните `ai-ollama-models`, тома AI DB и SSO. Для News Compose создаёт отдельные `<project>_news-data` и `<project>_news-objects`. Если они уже существуют, подтвердите, что это ожидаемые данные предыдущего развертывания News. Не используйте `down -v`, `--remove-orphans` или очистку томов.

## 2. Внешние адреса и реквизиты

Добавьте в используемый файл окружения только новые значения News и Portal Pages. Значения в примере условные. Подставьте фактические DNS-имена, доступные пользователю из браузера.

```dotenv
NEWS_PORTAL_ORIGIN=https://news.example.test
PORTAL_ACCOUNT_URL=https://account.example.test/auth
PORTAL_PAGES_PORT=8008
```

- `NEWS_PORTAL_ORIGIN` — точный внешний HTTPS origin редакции. Укажите нестандартный порт, если он есть в URL. Оставьте адрес без пути и завершающего слеша. Он сверяется с браузерным `Origin` при записи через cookie. Loopback и адреса контейнеров подходят только для локального теста.
- `PORTAL_ACCOUNT_URL` — полный внешний HTTPS URL существующего входа в личный кабинет, в текущей версии `/auth`. Проверьте из браузера, что адрес ведёт на рабочую страницу входа. На разных доменах браузер хранит cookie отдельно. Для редактирования на домене News используется `/login` с той же учётной записью SSO.
- Отдельный домен News упрощает маршрутизацию. Направьте его целиком через существующий TLS ingress на `127.0.0.1:8008` или выбранный `PORTAL_PAGES_PORT`. News Caddy уже направляет `/api/v1/*` и `/health/*` в Gateway. Так сохраняется один внешний origin и передаются `Origin`, `Cookie`, `Set-Cookie` и `Range`. Для загрузки ingress должен пропускать тело размером до максимального файла плюс 64 КиБ. При значениях по умолчанию это чуть больше 500 МиБ. Учитывайте восьмиминутный бюджет загрузки, пропускайте multipart потоково.
- Задайте `NEWS_DB_PASSWORD`, `NEWS_MINIO_ROOT_USER`, `NEWS_MINIO_ROOT_PASSWORD`, `NEWS_S3_ACCESS_KEY` и `NEWS_S3_SECRET_KEY`. Используйте выделенные случайные значения, например hex-пароли. Учётные записи MinIO root и News должны отличаться. Существующие реквизиты SSO, AI, Kafka и академического стека сохраняются.

## 3. Порядок запуска

Пример для действующего проекта с `infra/compose/compose.yaml` и `infra/compose/compose.ai.yaml`. Замените список `base_files` фактическим списком. Если используется академический профиль, сохраните `infra/compose/compose.academic.yaml` и прежние overrides. Не добавляйте профили, которых нет на работающем сервере.

```bash
base_files=(-f "$release_dir/infra/compose/compose.yaml" -f "$release_dir/infra/compose/compose.ai.yaml")
dc=(docker compose --project-directory "$release_dir" --env-file "$env_file" -p "$project"
    "${base_files[@]}" -f "$release_dir/infra/compose/compose.news.yaml" -f "$release_dir/infra/compose/compose.portal-pages.yaml")
"${dc[@]}" config --quiet
"${dc[@]}" config --format json | jq -r '
  .services["news-service"].environment.NEWS_PORTAL_ORIGIN,
  .services["portal-pages"].environment.PORTAL_ACCOUNT_URL'
"${dc[@]}" ps -a
COMPOSE_PARALLEL_LIMIT=1 "${dc[@]}" build news-service news-minio news-minio-init portal-pages api-gateway
"${dc[@]}" pull news-db news-redis portal-edge
"${dc[@]}" up -d --no-build --no-deps --wait news-db news-redis news-minio
"${dc[@]}" run --rm --no-deps news-migrate
"${dc[@]}" run --rm --no-deps news-minio-init
"${dc[@]}" up -d --no-build --no-deps --wait news-service
```

Обе одноразовые команды должны завершиться с кодом 0. Проверьте готовность News до переключения Gateway.

```bash
"${dc[@]}" exec -T news-service curl -fsS http://127.0.0.1:8080/health/ready
"${dc[@]}" up -d --no-build --no-deps api-gateway
"${dc[@]}" up -d --no-build --no-deps portal-pages portal-edge
```

Из существующего стека эта последовательность пересоздаёт только Gateway. В момент его переключения возможен короткий перерыв общих маршрутов. `--no-deps` ограничивает запуск и пересоздание выбранными сервисами. Compose может создать пустые объявленные сети и тома для этой конфигурации, если их ещё нет. Предварительно убедитесь, что зависимости Gateway уже работают или осознанно выключены. Запуск Gateway обычной командой Compose сохранит его прежний граф и запустит Notifications с Kafka, если они требуются выбранной конфигурацией. Источник о [поведении Compose при обновлении сервиса](https://docs.docker.com/compose/how-tos/production/).

## 4. Проверка и откат

1. Проверьте через loopback Gateway прежние `GET /health/ready`, `GET /health/assistant/ready` и используемые до обновления маршруты. Укажите фактический `GATEWAY_PORT`. Если используется академический стек, проверьте его прежний авторизованный запрос. Внутренний AI Context сохраняет собственную сеть, PostgreSQL и Elasticsearch.
2. Проверьте через HTTPS `GET /health/news/ready`, `GET /api/v1/news?limit=6`, открытие лендинга, CTA личного кабинета и вход редактора. С разрешённой тестовой учётной записью проверьте сохранение черновика, загрузку небольшого файла и Range через внешний ingress.
3. Сравните ID действующих контейнеров и томов с исходным списком. Кроме Gateway, ID ранее работающих сервисов в этой процедуре должны совпасть.

При откате верните прежнюю маршрутизацию входного прокси. Для восстановления Gateway используйте исходный Compose-набор и последний локальный override, содержащий `services.api-gateway.image` со значением `previous_gateway`. Запускайте в исходном проекте с `up -d --no-build --no-deps --pull never api-gateway`. Затем остановите только `portal-edge`, `portal-pages` и `news-service`. Тома News сохраните. [Резервное копирование и восстановление данных](../../../backend/news/docs/README.md#резервное-копирование-и-откат).

## Проверенная совместимость

| Сочетание | Результат |
| --- | --- |
| Базовый стек и News | Граф Gateway сохраняет SSO и Notifications. Сухой запуск выбирает Notifications, его PostgreSQL, Kafka и подготовку топиков |
| Academic, AI Call и News в обеих очередностях | Проверено через Docker Compose config. Сохранены адреса владельцев, граф AI Context, сеть AI Call и внешний том Ollama. С профилем Telegram существующие зависимости сохранены |
| Classroom, Messenger и News в обеих очередностях | Сохранены маршруты и граф Messenger. Прежний `!override` снимал зависимости Notifications и Messenger, если News стоял последним |
| Операционные настройки PR №25 | Смоделированы на актуальной базе. `POSTGRES_IMAGE` применяется к News, SSO и AI DB при наличии правки №25. Сохраняются `unless-stopped` и `restart: "no"` для одноразовых задач. Сам PR №25 открыт с конфликтами к `main`. Откладывайте его применение до актуализации и отдельной приёмки |

Используйте AI Context из `infra/compose/compose.academic.yaml`. Исторический [PR №46](https://github.com/akkne/dobrobmstu/pull/46) добавляет одноимённый сервис с другим хранилищем и контрактом. Его overlay в эту процедуру не входит. Совместимость проверяет конфигурацию Compose, запуск существующего Ollama с GPU и полный совместный нагрузочный прогон остаются проверками на сервере. Наличие образов определяйте по фактически работающим контейнерам. Не подставляйте общий тег PostgreSQL или digest Ollama из другого окружения в рамках выкладки News.

## Ресурсы

| Ресурс | План для News и публичного портала |
| --- | --- |
| CPU | Зарезервировать запас в 2 логических CPU при обычной работе, до 4 при параллельной валидации медиа или сборке. FFmpeg и qpdf работают на CPU. GPU и VRAM News не использует |
| RAM | Запас 2 ГиБ в работе поверх действующего стека. Для локальной сборки предусмотреть минимум 4 ГиБ свободного запаса и последовательные сборки. Замер на локальном Linux-контейнерном стенде дал около 320 МиБ в покое суммарно для News, PostgreSQL, MinIO, Redis, Next.js и Caddy. Это нижняя граница наблюдения, а не пик под нагрузкой |
| Docker-диск | Планировать не менее 20 ГиБ свободного места для первой сборки и кэша, отдельно от растущих данных и бэкапов. Сумма размеров шести runtime-образов на локальном стенде около 0,6 ГБ на ARM64 без учёта дедупликации. При двух одновременных загрузках по 500 МиБ требуется около 1 ГиБ временного места в DockerRootDir. При увеличении лимитов считать два максимальных файла |
| Данные | Размер MinIO считать по исходным вложениям с запасом не менее 25% на рост. Отдельно оставить место PostgreSQL, WAL и логам. Резервную копию PostgreSQL и бакета хранить вне рабочих томов, с отдельным бюджетом по политике хранения |

Указанные значения — стартовый резерв для News, а не оценка общей нагрузки сервера. Перед выкладкой сверяйте фактический запас на volga-stand-02 под действующей нагрузкой Ollama, Kafka и Elasticsearch. Если резерва для сборки нет, используйте заранее собранные образы согласованной ревизии.
