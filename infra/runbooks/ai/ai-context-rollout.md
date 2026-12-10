# AI-002 на volga-stand-02

Демо-приемка — 11 декабря 2026 года, 01:00 по Самаре (UTC+4). Обновление выполняет оператор с текущим именем Compose-проекта и рабочим `.env`. Команды ниже запускаются из checkout прошедшей приемку версии. Они рассчитаны на Bash в Ubuntu 24.04.

## Перед обновлением

Сверьте имя хоста, активный Compose-проект, свободную память, место под Docker и состояние GPU. Для Elasticsearch overlay использует текущий образ 8.17.10, существующий том, 4 ГиБ на контейнер и heap 1 ГиБ.

```bash
hostname -s
docker compose ls
free -h
df -h "$(docker info --format '{{.DockerRootDir}}')"
docker stats --no-stream
nvidia-smi
```

Сохраните предшествующий Git SHA и копию используемого набора Compose-файлов. Укажите прежнее имя проекта в `COMPOSE_PROJECT_NAME`. Используйте имеющиеся пароли PostgreSQL, ключ Context и настройки Ollama. Если Context уже работал, сохраните используемый ключ в том числе для чтения его карантина Kafka. Для существующей модели и GPU проверьте значения `LLM_MODEL=qwen3.5:4b`, `LLM_CONTEXT_LENGTH=8192`, `LLM_MAX_PARAMETERS=8000000000`, `LLM_MAX_OUTPUT_TOKENS=512`, `LLM_MAX_CONCURRENT_REQUESTS=8`, `OLLAMA_NUM_PARALLEL=8`, `OLLAMA_KEEP_ALIVE=-1`. Overlay не меняет параметры и устройство Ollama. При отличиях потребуется отдельно сверить реальный профиль стенда и занятость VRAM.

## Обновление

```bash
base=(docker compose --project-directory . -f infra/compose/compose.yaml -f infra/compose/compose.ai.yaml -f infra/compose/compose.academic.yaml)
ai=( "${base[@]}" -f infra/compose/compose.ai-context.yaml )
"${ai[@]}" config --quiet
"${ai[@]}" ps --all
"${ai[@]}" up -d --wait --no-recreate kafka
"${ai[@]}" up --exit-code-from academic-topics --no-deps academic-topics
"${ai[@]}" up -d --no-recreate context-search academic-directory scheduling planner ai-context
"${ai[@]}" up -d --no-deps --build academic-directory scheduling ai-context
"${ai[@]}" ps academic-directory scheduling ai-context context-search
```

Последняя команда обновления владельцев включает текущий внутренний контракт преподавателя. AI Context применяет миграцию при старте. Если Elasticsearch уже работал, `--no-recreate` оставляет прежний контейнер и применённые к нему лимиты. В согласованное окно оператор может применить параметры Elasticsearch отдельно командой `"${ai[@]}" up -d --no-deps context-search`. Именованный том сохраняется. Другие рабочие сервисы и Ollama на этом шаге не пересоздаются.

Загрузите проверенную подборку из пяти карточек Библиотеки МГТУ. Повтор команды безопасен.

```bash
"${ai[@]}" exec -T ai-context sh -c   'cat > /tmp/bmstu-demo.json && dotnet AiContext.dll import-library /tmp/bmstu-demo.json'   < backend/ai_context/catalog/bmstu-demo.json
"${ai[@]}" up -d --no-deps --build ai-call-service lks
curl -fsS http://127.0.0.1:8000/health/assistant/ready
"${ai[@]}" ps ai-call-service ai-context context-search
docker stats --no-stream
```

Откройте помощник в портале под двумя разными тестовыми участниками с действующими SSO-сессиями. Сверьте ближайшую пару, преподавателя и расписание на дату с календарём Scheduling. Проверьте закрытую группу и отозванную сессию. Без выбранной группы выполните `Каталог: линейная алгебра` и `ISBN: 978-5-7038-6184-4`. Откройте ссылку карточки и проверьте пустую выдачу по `ISBN: 9780000000000`. Повторите быстрый вопрос в RU и EN, затем проверьте вопрос через связанный Telegram. Проверки искусственных отключений выполняются в изолированной среде, команды рабочие контейнеры стенда для этого не останавливают.

## Возврат к PostgreSQL AI Call

Уберите `infra/compose/compose.ai-context.yaml` из текущего набора файлов. Для сохранения нового образа используйте команды ниже. Для полного возврата к предыдущему выпуску используйте сохранённые SHA и Compose-файлы. Точные ответы старого адаптера зависят от состояния прежних проекций.

```bash
"${base[@]}" config --quiet
"${base[@]}" up -d --wait --no-recreate ai-call-db
"${base[@]}" run --rm --no-deps -T ai-call-migrate
"${base[@]}" up -d --no-deps ai-call-service
curl -fsS http://127.0.0.1:8000/health/assistant/ready
```

Не используйте `down -v` и не сбрасывайте версии Kafka и Elasticsearch. Каталог и его миграция совместимы с этим откатом режима AI Call.

## Изолированная сквозная проверка

Ручной workflow [Verify AI Context](../../../.github/workflows/verify-ai-context.yml) использует настоящие SSO, Scheduling, Directory, PostgreSQL, Kafka и Elasticsearch. Планировщик Ollama заменён явной тестовой фикстурой. В двух тестовых overlay порты Context и Kafka доступны только на loopback тестового runner. Перезапуск поиска, удаление тестовых индексов и отзыв записи выполняются только в одноразовой среде CI.

Индексы, созданные после обновления, используют русский анализатор текста. Существующий академический индекс сохраняет своё отображение. Для перехода на новый физический индекс оператор может установить `AI_CONTEXT_ACADEMIC_INDEX` и выполнить [переиндексацию](../../../backend/ai_context/docs/database-schema.md#восстановление-поиска) в согласованное окно.
