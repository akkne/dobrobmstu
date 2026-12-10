# Публичный портал и News Admin

Next.js 16 обслуживает лендинг на `/landing` и `/`, каталог `/news`, публикацию `/news/{id}`, вход редактора `/login` и админку `/admin/news`. Вся лента берётся из News Service через Gateway. При пустой выдаче показывается пустое состояние. Сбой News локализован в секции ленты и не закрывает лендинг.

При подключённом оверлее публичного портала адрес `/landing` в ЛКС ведёт на `/landing` по адресу из `NEWS_PORTAL_ORIGIN`. На локальном стенде лендинг доступен по адресу [http://localhost:8008/landing](http://localhost:8008/landing).

Язык и тема сохраняются в отдельных cookie. Содержимое публикаций остаётся в авторском виде. Inter загружается из локальных файлов. Редактор собирается отдельно для административного маршрута. Публичные вложения идут по контролируемым ссылкам News Service.

При открытии неизвестного адреса, отсутствующей или скрытой публикации портал показывает отдельный экран 404 без шапки, подвала и навигации. Экран использует сохранённые язык и тему.

[Регламент развёртывания на volga-stand-02](../../infra/runbooks/news/news-volga-stand-02.md).

## Запуск

Создайте отдельные реквизиты `NEWS_*` по `.env.example`. Для локального запуска задайте `NEWS_PORTAL_ORIGIN=http://localhost:8008`. Для опубликованного сервера задайте внешний HTTPS origin и направьте TLS reverse proxy на loopback `PORTAL_PAGES_PORT`. В Caddy API идёт напрямую к Gateway, поэтому большие загрузки не проходят через Next.js.

```sh
export COMPOSE_FILE=infra/compose/compose.yaml:infra/compose/compose.news.yaml:infra/compose/compose.portal-pages.yaml
docker compose --project-directory . up -d --build --wait news-service
docker compose --project-directory . up -d --build --no-deps api-gateway portal-pages
docker compose --project-directory . up -d --no-deps portal-edge
curl --fail http://localhost:8008/health/news/ready
```

Для работы с исходниками запустите Gateway с News overlay, выставьте `NEWS_PORTAL_ORIGIN` равным origin dev-сервера и выполните из корня репозитория:

```sh
npm ci --prefix frontend
PORTAL_API_ORIGIN=http://127.0.0.1:8000 npm --prefix frontend run dev --workspace @potok/portal
```

`PORTAL_ACCOUNT_URL` указывает на существующий вход LKS. По умолчанию это локальный `http://localhost:3000/auth`. Сборка и выдача `frontend/lks` остаются самостоятельными. Для внешнего каталога используйте зарегистрированный HTTPS-адрес существующего LKS. При размещении на разных доменах браузерные cookie имеют область каждого origin. Оба входа используют существующий SSO и одинаковые учётные записи.

## Проверка и ограничения

```sh
npm --prefix frontend run lint --workspace @potok/portal
npm --prefix frontend run typecheck --workspace @potok/portal
npm --prefix frontend run build --workspace @potok/portal
NEWS_BROWSER_ORIGIN=http://localhost:8008 NEWS_TEST_ADMIN_EMAIL=… NEWS_TEST_ADMIN_PASSWORD=… tests/news/run.sh
```

Редактор проверяет доступ по ответу API и показывает ошибку, если роль отозвана. Срок жизни cookie задаётся SSO. Предварительные экраны описаны в [LANDING-001](landing/README.md). [Админка](../admin/README.md) · [Запуск и откат News](../../backend/news/docs/README.md).

Сайт ограничивает источники контента CSP и запрещает встраивание страниц во фреймы. За содержание альтернативных описаний, структуру PDF и доступность речи в видео отвечает редакция. В v1 используется описание видео и возможность скачать файл. Отдельная загрузка субтитров отсутствует.
