# AI‑003 на volga-stand-02

Дедлайн приёмки — 11 декабря 2026 года, 01:00 по Самаре (UTC+4). AI‑003 зависит от AI‑002. Перед включением пройдите [приёмку AI‑002](ai-context-rollout.md). Используйте прежние имя Compose-проекта, секреты, Ollama и тома. Новые пути уже покрывают маршруты Gateway для `/api/v1/assistant`, `/api/v1/planner` и `/api/v1/me/calendar` академического профиля.

## Обновление после приёмки

Из checkout принятой версии в Bash:

```bash
ai=(docker compose -f compose.yaml -f compose.ai.yaml -f compose.academic.yaml -f compose.ai-context.yaml)
"${ai[@]}" config --quiet
"${ai[@]}" ps planner scheduling academic-directory ai-call-service lks
"${ai[@]}" up -d --no-deps --build planner
"${ai[@]}" exec -T ai-call-service python -c 'from urllib.request import urlopen; print(urlopen("http://planner:8080/health/ready", timeout=5).status)'
"${ai[@]}" up -d --no-deps --build ai-call-service lks
curl -fsS http://127.0.0.1:8000/health/assistant/ready
"${ai[@]}" ps planner ai-call-service lks
```

Planner применяет миграцию `20261210120000_EventReceipts` при запуске. AI Call сохраняет общий профиль Ollama. Переменная `LLM_PLANNING_OUTPUT_TOKENS` задаёт лимит вывода разборщика пожеланий (1024 по умолчанию). Окно 8192, число параллельных запросов и удержание модели проверяются на целевом RTX 3060 по действующим значениям AI‑002.

В портале `/planner` добавьте событие «Завтра с 18:00 до 19:30 тренировка». Перейдите в календарь по ссылке из результата и перезагрузите страницу. Введите пожелания и подтвердите часть предложенных блоков. Проверьте наличие названия созданной задачи в ответе и в календаре. При новом конфликте получите новый черновик. Проверьте RU/EN и светлую и тёмную темы.

Workflow AI Context acceptance на зависимой ветке запускает AI‑002 и AI‑003 вместе. Он поднимает настоящий Gateway, SSO, AI Call, Planner, Scheduling, Directory и PostgreSQL. Для структурированного JSON используется отдельная тестовая фикстура Ollama. Проверка с действующей Ollama на RTX 3060 проводится отдельно.

## Откат

Переключите checkout на ранее принятую версию AI‑002 и с прежним Compose-проектом пересоберите Planner, AI Call и LKS. Перед откатом обработайте незавершённые AI‑003 черновики в текущей версии либо дождитесь истечения 30 минут. Таблица квитанций и записанные события остаются в БД. Обратная миграция для отката приложения не нужна.
