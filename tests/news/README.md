# Приёмка News

Тесты выполняются с реальными Gateway, SSO, PostgreSQL, Redis и MinIO. Для безопасного прогона используйте отдельное имя проекта Compose и чистые тома. `NEWS_PORTAL_ORIGIN` должен совпадать с `NEWS_BROWSER_ORIGIN`. HTTP `localhost` подходит для тестового Chromium. В опубликованном окружении сессии требуют HTTPS.

```sh
export COMPOSE_FILE=infra/compose/compose.yaml:infra/compose/compose.news.yaml:infra/compose/compose.portal-pages.yaml
docker compose --project-directory . up -d --build --wait news-service
docker compose --project-directory . up -d --build --no-deps api-gateway portal-pages
docker compose --project-directory . up -d --no-deps portal-edge
npm ci --prefix frontend
node frontend/node_modules/@playwright/test/cli.js install chromium
NEWS_BROWSER_ORIGIN=http://localhost:8008 NEWS_TEST_ADMIN_EMAIL=… NEWS_TEST_ADMIN_PASSWORD=… tests/news/run.sh
```

Тестовые реквизиты создаются существующей командой SSO `sso create-admin`. Playwright проверяет размеры 360–1920 px, RU/EN, смену темы, мобильную навигацию, реальный вход, черновик, Markdown round-trip, конфликт ревизии, загрузки изображений, PDF и видео, предпросмотр, публикацию, перемотку, снятие с публикации и выход. WebM-ролик — синтетический цветовой тест длительностью 1,2 секунды. MP4 проверяется отдельно в .NET. Используйте `recovery.py` только на loopback тестового стека.

```sh
state="$(mktemp)"
python3 tests/news/recovery.py setup "$state"
docker compose --project-directory . restart news-service news-db news-redis news-minio
curl --retry 10 --retry-delay 1 --retry-all-errors --fail http://localhost:8008/health/news/ready
python3 tests/news/recovery.py read "$state"
python3 tests/news/recovery.py cleanup "$state"
```

В GitHub Actions проверки можно запустить вручную через [Verify News portal](../../.github/workflows/verify-news.yml). Подробности эксплуатации приведены в [паспорте сервиса](../../backend/news/docs/README.md) и [документации портала](../../frontend/static-pages/README.md).
