# Локальный мониторинг портала

Для нового стенда подготовьте корневой `.env` по [инструкции запуска](../README.md). До первого старта задайте в нём `GRAFANA_ADMIN_PASSWORD` (например, используйте результат `openssl rand -hex 24`). Grafana создаёт пользователя `admin` при инициализации тома. На существующем стенде используйте его прежние имя проекта, файл окружения, профили и все оверлеи. Добавьте последним `-f infra/compose/compose.observability.yaml`.

Docker монтирует настройки из `infra/observability/` только для чтения. Если Docker Desktop не имеет доступа к папке репозитория, скопируйте содержимое `infra/observability/` в доступную ему папку и задайте её абсолютный путь в `OBSERVABILITY_CONFIG_DIR` в файле окружения. Обновляйте эту копию при изменении конфигурации.

Для базового стенда выполните из корня:

```bash
docker compose --project-directory . \
  -f infra/compose/compose.yaml -f infra/compose/compose.observability.yaml \
  up -d --build api-gateway prometheus loki grafana
```

При первом запуске с нуля соберите также образ SSO для одноразового мигратора согласно [паспорту SSO](../../backend/sso/docs/README.md). Для сбора числа сообщений добавьте [оверлей Messenger](../compose/compose.messenger.yaml) и запустите Messenger с его зависимостями. Prometheus обнаруживает его по DNS в сети `sso-api`.

1. Откройте [панель портала](http://127.0.0.1:13001/d/portal-operations/) и войдите как `admin` с паролем из файла окружения. Порт меняется через `GRAFANA_PORT`. Внешних портов у Prometheus и Loki нет.
2. Выполните `curl -s -o /dev/null -w '%{http_code}\n' http://127.0.0.1:8000/api/v1/users/me` без cookie. Ожидается 401. При другом порте Gateway подставьте его адрес.
3. В Grafana Explore выберите Prometheus. В течение минуты запрос `sum(portal_gateway_request_duration_seconds_count{operation="other",status_class="4xx"})` должен показать как минимум одну попытку. Для проверки приращения снимите значение до и после следующего запроса. Для графиков скорости и p95 нужны как минимум две точки экспорта и трафик в выбранном интервале.
4. В Explore выберите Loki и выполните `{service_name="api-gateway"} |= "status=401"`. Последняя запись должна содержать `operation=other status=401`. Журнал относится к операциям API Gateway.
5. Если включён Messenger, проверьте `up{job="messenger"}` (ожидается 1) и `messenger_messages_saved_total` (ноль допустим для пустой БД). После отключения сервиса и обновления DNS цель исчезает. Состояние опроса самого Prometheus показывает `up{job="prometheus"}`.

Prometheus хранит ряды семь дней, Loki удаляет записи старше семи дней с помощью compactor. Три именованных тома сохраняют ряды, журнал и настройки Grafana при пересоздании контейнеров. Параметры подключения к источникам и панель берутся из [конфигурации в репозитории](../observability/). Если панель пуста, проверьте интервал времени, наличие запросов через шлюз и вывод `docker compose logs` для `api-gateway`, `prometheus`, `loki` и `grafana` с тем же набором файлов.
