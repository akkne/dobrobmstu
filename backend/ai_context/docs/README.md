# Контекст ИИ

AI Context читает Kafka и предоставляет AI Call проверенные прямо у владельцев факты. Работает на ASP.NET Core 10, использует собственную PostgreSQL с EF Core/Npgsql и производный индекс Elasticsearch. Внешний шлюз этому сервису не требуется.

| Настройка окружения | Назначение или значение по умолчанию |
| --- | --- |
| ConnectionStrings__Database | Обязательная строка подключения к собственной PostgreSQL. При запуске выполняются EF-миграции |
| Context__ServiceKey | Обязательный внутренний секрет AI Call и AI Context |
| Context__QuarantineKey | Необязательный ключ AES в Base64 для архива отклонённых сообщений. См. правила восстановления |
| Kafka__BootstrapServers | kafka:9092, группа ai-context-v1 |
| Elasticsearch__BaseUrl, Elasticsearch__Index | http://elasticsearch:9200 и ai-context-v1 |
| Sso__BaseUrl | http://sso:8080 |
| Directory__BaseUrl | http://academic-directory:8080 |
| Scheduling__BaseUrl | http://scheduling:8080 |
| Planner__BaseUrl | http://planner:8080 |
| ASPNETCORE_HTTP_PORTS | 8080 |

Запуск из каталога `backend/ai_context` с переменными из таблицы

```bash
dotnet restore AiContext.slnx
dotnet run --project src/AiContext.csproj
```

Сборка образа с контекстом этого каталога

```bash
docker build -t ai-context:local .
```

Подключите контейнер к внутренней сети с БД, брокером, поиском, SSO и владельцами. HTTP-запросы адресуются `http://ai-context:8080`. Внешняя публикация порта для работы сервиса не требуется. Готовность `GET /health/ready` проверяет БД. Ошибка Elasticsearch откладывает задания индексации и даёт 503 для текстового поиска. Точное чтение продолжает обращаться к владельцу.

Топики `academic-directory.events.v1`, `scheduling.events.v1` и `planner.events.v1` создаются на брокере перед запуском. Для новой группы чтение начинается с самого раннего доступного offset. Сведения о предшествующей истории требуют снимка и согласованных позиций от издателей. Автоматический импорт таких снимков пока отсутствует. Возврат предшествующих значений при смене аудитории потребует отдельного разрешения на конкретную историческую версию.

Ошибки и длительность отправок в Elasticsearch доступны через .NET Meter, подключение экспортёра зависит от окружения. [Метрики](metrics.md) · [API и примеры](api-schema.md) · [Таблицы и переиндексация](database-schema.md) · [Проверки](../tests/README.md) · [События портала](../../../docs/portal-events.md)

[Подборка литературы и импорт](library.md) · [Развёртывание помощника](../../../infra/runbooks/ai/ai-context-rollout.md)

## Документы для обращений

AI Context поставляет [двуязычный набор памяток](../src/Support/SupportDocuments.json) для учебного офиса, ИТ-поддержки, эксплуатации и библиотеки. В первой версии это справочные описания типовых вопросов. При обновлении текста сохраняйте ID и меняйте версию. Укажите официальные документы университета в наборе после их предоставления и проверки владельцем процедуры. Доступ AI Call включает [оверлей обращений](../../../infra/compose/compose.support.yaml). Тексты пользовательских обращений в AI Context не передаются. [Служебный контракт](api-schema.md#документы-для-обращений)
