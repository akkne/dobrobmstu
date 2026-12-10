# AI‑003 на volga-stand-02

Дедлайн приёмки — 11 декабря 2026 года, 01:00 по Самаре (UTC+4). AI‑003 зависит от AI‑002. Перед обновлением пройдите [приёмку AI‑002](ai-context-rollout.md) и запишите SHA принятого релиза AI‑002 для отката. Используйте прежние имя Compose-проекта, файл окружения, секреты и тома. Команды рассчитаны на Bash на Ubuntu и выполняются оператором в согласованное окно.

## Проверка зависимостей перед миграцией

Запустите из checkout принятой версии. Если порт Gateway изменён, задайте `AI_GATEWAY_URL` адресом текущего Gateway.

```bash
set -euo pipefail
ai=(docker compose --project-directory . -f infra/compose/compose.yaml -f infra/compose/compose.ai.yaml -f infra/compose/compose.academic.yaml -f infra/compose/compose.ai-context.yaml)
gateway=${AI_GATEWAY_URL:-http://127.0.0.1:8000}
"${ai[@]}" config --quiet

wait_ok() {
  local limit=$1 label=$2 remaining
  shift 2
  local deadline=$((SECONDS + limit))
  while (( (remaining = deadline - SECONDS) > 0 )); do
    if timeout --kill-after=1s "$((remaining < 10 ? remaining : 10))s" "$@"; then
      return 0
    fi
    (( deadline - SECONDS > 2 )) || break
    sleep 2
  done
  printf 'За %s с не пройдена проверка %s\n' "$limit" "$label" >&2
  return 1
}

planner_ready() {
  wait_ok 120 Planner "${ai[@]}" exec -T ai-call-service python -c \
    'from urllib.request import urlopen; urlopen("http://planner:8080/health/ready", timeout=3).close()'
}

check_portal() {
  wait_ok 90 Gateway/SSO curl -fsS --max-time 3 "$gateway/health/ready"
  wait_ok 120 AI-Call curl -fsS --max-time 5 "$gateway/health/assistant/ready"
  local lks_address
  lks_address=$("${ai[@]}" port lks 3000)
  wait_ok 90 LKS curl -fsS --max-time 3 -o /dev/null "http://$lks_address/auth"
}

wait_ok 90 Planner-PostgreSQL "${ai[@]}" exec -T planner-db sh -c \
  'pg_isready -U "$POSTGRES_USER" -d "$POSTGRES_DB"'
wait_ok 60 Planner-Redis "${ai[@]}" exec -T planner-redis sh -c \
  'test "$(redis-cli --raw ping)" = PONG'
wait_ok 90 Planner-Kafka "${ai[@]}" exec -T kafka /opt/kafka/bin/kafka-topics.sh \
  --bootstrap-server kafka:9092 --describe --topic planner.events.v1
wait_ok 120 Directory-Scheduling-Context-Ollama "${ai[@]}" exec -T ai-call-service python -c '
from urllib.request import urlopen
for url in ("http://academic-directory:8080/health/ready",
            "http://scheduling:8080/health/ready",
            "http://ai-context:8080/health/ready",
            "http://ollama:11434/api/tags"):
    with urlopen(url, timeout=2):
        print(url)
'
wait_ok 90 Elasticsearch "${ai[@]}" exec -T context-search curl -fsS --max-time 4 \
  'http://127.0.0.1:9200/_cluster/health?wait_for_status=yellow&timeout=2s'
planner_ready
check_portal
```

При тайм-ауте завершите обновление до запуска миграции. Проверьте `"${ai[@]}" ps` и логи соответствующей зависимости. Статус процессов дополняет проверка реальным тестовым запросом к календарю `GET /api/v1/me/calendar?from=...&to=...` через Gateway. Ответ должен содержать ожидаемую запись и статусы `available` для Scheduling и Directory.

## Резервная копия Planner

Выполните в том же сеансе до запуска нового образа Planner. Укажите приватный каталог с достаточным местом вне Git-репозитория через `PLANNER_BACKUP_DIR`. Дамп содержит личные данные. Снимок отражает состояние БД на момент начала копирования. Для восстановления с минимальной потерей данных согласуйте паузу на запись.

```bash
: "${PLANNER_BACKUP_DIR:?Укажите приватный каталог резервных копий}"
umask 077
mkdir -p -- "$PLANNER_BACKUP_DIR"
df -h -- "$PLANNER_BACKUP_DIR"
partial=$(mktemp "$PLANNER_BACKUP_DIR/planner-before-ai003-$(date -u +%Y%m%dT%H%M%SZ)-XXXXXX")
backup="$partial.dump"

timeout --kill-after=5s 600s "${ai[@]}" exec -T planner-db sh -c \
  'pg_dump --format=custom --lock-wait-timeout=5s -U "$POSTGRES_USER" -d "$POSTGRES_DB"' > "$partial"
test -s "$partial"
timeout --kill-after=5s 120s "${ai[@]}" exec -T planner-db pg_restore --list \
  < "$partial" > "$partial.toc"
grep -q 'TABLE DATA.*Entries' "$partial.toc"
timeout --kill-after=5s 300s "${ai[@]}" exec -T planner-db pg_restore \
  --exit-on-error --file=/dev/null < "$partial"
mv -- "$partial" "$backup"
mv -- "$partial.toc" "$backup.toc"
sha256sum -- "$backup" > "$backup.sha256"
sha256sum --check "$backup.sha256"
```

Переходите к миграции только после успешной проверки архива. Запишите путь и SHA‑256 вместе с SHA релиза. Чтение архива проверяет формат и целостность данных, а пробное восстановление при необходимости выполняется в отдельной БД. Справка PostgreSQL: [pg_dump](https://www.postgresql.org/docs/17/app-pgdump.html), [pg_restore](https://www.postgresql.org/docs/17/app-pgrestore.html).

## Обновление

```bash
"${ai[@]}" up -d --no-deps --build planner
planner_ready
"${ai[@]}" up -d --no-deps --build ai-call-service lks
check_portal
"${ai[@]}" ps planner ai-call-service lks
```

Planner применяет миграцию `20261210120000_EventReceipts` при старте. AI Call сохраняет общий профиль Ollama. Переменная `LLM_PLANNING_OUTPUT_TOKENS` задаёт лимит вывода разбора пожеланий (1024 по умолчанию). Проверьте на RTX 3060 действующие значения модели, окна 8192, параллелизма и удержания из AI‑002.

В портале `/planner` добавьте событие «Завтра с 18:00 до 19:30 тренировка». Откройте календарь по ссылке из результата и перезагрузите страницу. Запросите план, подтвердите часть блоков и проверьте запись задач и интервалов. При конфликте получите новое предложение. Проверьте RU/EN и светлую и тёмную темы. Используйте [отдельные запросы приёмки Qwen](#приёмка-на-rtx-3060) вместе с итоговым отчётом.

Запустите [Verify AI Context](../../../.github/workflows/verify-ai-context.yml) с параметром `personal_planning=true`. Workflow поднимает настоящий Gateway, SSO, AI Call, Planner, Scheduling, Directory и PostgreSQL с тестовой фикстурой Ollama. Проверка с действующей Ollama на RTX 3060 проводится отдельно.

## Откат и проверка

Запишите ID известных записей и результаты чтения календаря до отката. Перед возвратом на AI‑002 обработайте незавершённые AI‑003 черновики в текущей версии либо дождитесь истечения 30 минут. Переключите checkout на заранее записанный принятый SHA AI‑002 и продолжите в том же Bash-сеансе с тем же проектом и четырьмя слоями Compose.

```bash
"${ai[@]}" config --quiet
"${ai[@]}" up -d --no-deps --build planner
planner_ready
"${ai[@]}" up -d --no-deps --build ai-call-service lks
check_portal
"${ai[@]}" ps planner ai-call-service lks
sha256sum --check "$backup.sha256"
```

Проверьте через Gateway в тестовой SSO-сессии `GET /api/v1/me/calendar?from=...&to=...` и `GET /api/v1/planner/tasks`. Сверьте статусы источников и ID ранее сохранённых записей. Проверьте в LKS штатный вопрос AI‑002 о расписании и библиотечный поиск. Если требуется восстановление из архива после инцидента, сначала сверяйте потери после момента дампа и проверяйте восстановление в отдельной БД. Откат приложения сохраняет таблицу квитанций и записанные события. Обратная миграция и заливка дампа поверх рабочего тома в штатный откат не входят.

## Приёмка на RTX 3060

Перед серией прогрейте действующую модель через штатную готовность AI Call. Снимите `nvidia-smi`, `GET http://127.0.0.1:11434/api/ps` и модель из `POST http://127.0.0.1:11434/api/show`. Зафиксируйте тег, число параметров, окно, VRAM, параллелизм и отсутствие fixture-контейнера. Для каждой строки отдельно запишите вход, фактический ответ или HTTP-код, состояние данных и время обработки. Полный набор запросов передаётся вместе с отчётом.
