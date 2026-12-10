# Support Service

Support Service на .NET 10 хранит обращения и предварительные черновики в собственной PostgreSQL 17. SSO подтверждает сессию. Kafka запускает фоновые запросы к AI Call и получает событие после подтверждения пользователем. AI Call выбирает справку из документов AI Context. Личный кабинет показывает результат на `/tickets`.

| Материал | Содержание |
| --- | --- |
| [HTTP и Kafka](api-schema.md) | Поля и состояния, правила повтора, служебная очередь |
| [Схема PostgreSQL](database-schema.md) | Черновики, обращения и outbox |
| [Метрики](metrics.md) | Контроль возраста очереди и доли ответов. Экспорт запланирован |

Администратор ведёт подтверждённые обращения в рабочей очереди. Владелец обращения видит публичный статус и переписку через ЛКС. Сводка очереди и сравнение периодов читаются из PostgreSQL. [Рабочие показатели](metrics.md#рабочая-очередь)

## Запуск

Для заявок на доступ без AI задайте `SUPPORT_DB_PASSWORD`. Запустите базовый Compose с [оверлеем заявок на доступ](../../../infra/compose/compose.support-access.yaml).

```bash
docker compose --project-directory . -f infra/compose/compose.yaml -f infra/compose/compose.support-access.yaml up -d --build lks
```

Форма доступна на `/auth?mode=recovery&support=1`. После отправки она показывает номер заявки. Администратор находит этот номер в `GET /api/v1/support/staff/tickets` и получает контакт для ответа. Оба варианта установки используют один том `support-pg` в пределах проекта Compose. При полном запуске выберите следующий оверлей.

В `.env` задайте настройки [учебного контура и локального AI](../../../infra/README.md), пароль `SUPPORT_DB_PASSWORD` и два независимых ключа `SUPPORT_AI_KEY` и `SUPPORT_DOCUMENTS_KEY`. Для каждого значения можно использовать `openssl rand -hex 32`. Подготовьте модель и том по [инструкции AI Call](../../ai_call_service/docs/README.md).

```bash
docker compose --project-directory . -f infra/compose/compose.yaml -f infra/compose/compose.academic.yaml -f infra/compose/compose.ai.yaml -f infra/compose/compose.support.yaml config --quiet
docker compose --project-directory . -f infra/compose/compose.yaml -f infra/compose/compose.academic.yaml -f infra/compose/compose.ai.yaml -f infra/compose/compose.support.yaml up -d --build lks
```

При старте Support Service применяет миграции EF Core. Внутренний `GET http://support-service:8080/health/ready` проверяет доступность БД. Gateway маршрутизирует только `/api/v1/support/*`. Если модель или документы временно недоступны, обработчик пробует трижды. Паузы перед следующими попытками составляют 10 и 30 секунд. Личный кабинет позволяет подтвердить или отозвать черновик после исчерпания попыток.

Установки с прежним Portal Service сохраняют его API и SQLite. Старые записи остаются в прежнем хранилище, для переноса истории понадобится отдельная миграция. Служебная очередь принятых обращений доступна администраторам через [HTTP](api-schema.md) и событие Kafka. Отдельный интерфейс сотрудника и изменение статуса работ выходят за пределы этого этапа.

## Проверки

```bash
dotnet restore backend/support_service/SupportService.slnx
dotnet format backend/support_service/SupportService.slnx --no-restore --verify-no-changes
dotnet build backend/support_service/SupportService.slnx --no-restore
SUPPORT_TEST_DATABASE='Host=localhost;Database=postgres;Username=postgres;Password=local-test' \
  dotnet test backend/support_service/SupportService.slnx --no-build
```

Учётной записи тестовой PostgreSQL нужны права `CREATEDB`. Проверки создают и удаляют собственную временную БД. В браузере откройте `/tickets` с действующей сессией, запросите справку, переключите RU/EN и проверьте отображение исходного документа. Для одного обращения выберите сохранение и перечитайте историю после обновления страницы. Для другого выберите отзыв и убедитесь, что запись исчезла из истории.
