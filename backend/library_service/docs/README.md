# Library Service

Сервис использует .NET 10, EF Core, собственную PostgreSQL 17 и общую Kafka. AI Context обновляет существующий поисковый индекс. AI Call проверяет текущую сессию и вызывает прежний API AI Context. Подробные аннотации, УДК, ссылки на чтение и обложки хранятся в записи владельца.

[API](api-schema.md) · [База данных](database-schema.md) · [События Kafka](kafka.md) · [Метрики](metrics.md) · [Решение LIB-001](../../../docs/decisions/0091-library-service.md)

## Запуск

Выполните из корня репозитория в Bash. Установите в `.env` обычные пароли SSO, AI, учебных сервисов и AI Context, ключ `CONTEXT_SERVICE_KEY`, отдельный `LIBRARY_DB_PASSWORD` и `LIBRARY_METADATA_DIR`. Директория должна существовать на хосте Docker и быть доступна на чтение пользователю контейнера. Для первой проверки используйте пустую директорию и небольшую согласованную выборку.

```bash
library=(docker compose --project-directory .
  -f infra/compose/compose.yaml
  -f infra/compose/compose.ai.yaml
  -f infra/compose/compose.academic.yaml
  -f infra/compose/compose.ai-context.yaml
  -f infra/compose/compose.library.yaml)
"${library[@]}" config --quiet
"${library[@]}" up -d --build api-gateway ai-call-service library-service
"${library[@]}" exec -T library-service curl -fsS http://127.0.0.1:8080/ready
"${library[@]}" exec -T library-service dotnet LibraryService.dll import-report
```

При добавлении слоя к работающей установке используйте её имя Compose-проекта, параметры и именованные тома. Сначала пересоберите AI Context и дождитесь создания `library.events.v1` через `academic-topics`. Затем запустите `library-service`. Порт Library Service доступен внутри Docker. Для AI Call сохраняется штатный запрос помощника, например `Каталог: линейная алгебра` или `ISBN: 978-5-8114-0671-5`.

| Настройка | Назначение |
| --- | --- |
| `LIBRARY_DB_PASSWORD` | Пароль отдельной PostgreSQL Library Service |
| `LIBRARY_METADATA_DIR` | Директория на хосте Docker, монтируется в `/catalog` только для чтения |
| `LIBRARY_SCAN_SECONDS` | Интервал сканирования, по умолчанию 15 секунд |

При запуске вне Compose задайте `ConnectionStrings__Database`, `Kafka__BootstrapServers`, `Library__ImportPath` и при необходимости `Library__ScanSeconds`. Пустой путь отключает сканирование.

## Поставка с volga-stand-02

На стенде задайте `LIBRARY_METADATA_DIR=/home/stud/bmstu-library/data` после согласования массового импорта с НТБ и проверки прав на чтение. При контейнерах на другом сервере передайте выбранную выборку по SSH с учётной записью оператора в подготовленную директорию. Например, выполните на хосте назначения:

```bash
rsync -a --include='*.json' --exclude='*' \
  stud@volga-stand-02:/home/stud/bmstu-library/data/metadata_records/ "$LIBRARY_METADATA_DIR/"
```

Сервис сначала ищет `metadata_records/*.json`. Если поддиректория отсутствует, читает `metadata.json` или отдельные `*.json` в корне. Файл содержит одну карточку или массив карточек, предел файла 64 МиБ. Выгружайте завершённый JSON через атомарное переименование временного файла. `books.json`, CSV и список ссылок служат сборщику. Удаление файла и отсутствие ID в неполной выгрузке сохраняют текущую книгу.

Название, авторы, рубрики и издатель нормализуются по пробелам. Поисковая проекция передаёт первые 12 авторов и 16 рубрик. Для записи с несколькими ISBN передаётся первый нормализованный ISBN, исходный массив остаётся в метаданных. Все нормализованные ISBN сверяются с другими карточками. Совпадение отклоняет новую версию с причиной `duplicate_isbn`. ISBN пяти демонстрационных карточек зарезервированы за их ID. Пустые необязательные поля остаются пустыми. При отметке о требуемом входе книга получает `restricted`, в остальных случаях `catalog`. `retrievedAt` означает время фиксации версии в Library Service. Поле `publisher` передаётся при наличии явного значения в выгрузке.

НТБ определяет доступ к чтению. Публичная карточка подтверждает происхождение метаданных. Перед массовым запуском согласуйте с НТБ канал, объём, условия обработки и публикации. Используйте подготовленную выгрузку. [Каталог НТБ](https://library.bmstu.ru/Catalog) · [Исходное решение по доступу](../../ai_context/docs/library.md)

## Отзыв и восстановление

```bash
"${library[@]}" exec -T library-service dotnet LibraryService.dll revoke bmstu-594268
"${library[@]}" exec -T library-service dotnet LibraryService.dll import-report
"${library[@]}" exec -T kafka /opt/kafka/bin/kafka-consumer-groups.sh \
  --bootstrap-server kafka:9092 --group ai-context-v1 --describe
```

Отзыв сохраняет карточку и фиксирует новую версию. Повторный отзыв и последующий импорт исходного файла оставляют её отозванной. Отчёт содержит число уникальных импортированных книг, число отозванных, очередь публикации и накопленный список отклонений с причинами. Повтор чтения той же отклонённой карточки из того же файла с той же причиной не создаёт вторую строку. Исправленную поставку сервис обработает при изменении файла. После устранения конфликта зависимого ISBN перезапуск также повторно проверит исходные карточки.

Если Kafka остановилась, импорт продолжает пополнять outbox. Восстановите брокер и топик с прежними данными. Отправка возобновится автоматически, в том числе после перезапуска Library Service. Сохраняйте тома PostgreSQL и Kafka и резервные копии обеих PostgreSQL. Если утрачен индекс, используйте штатную переиндексацию из AI Context. Если запись отклонена потребителем, проверьте причину в его карантине и после устранения повторите доставку штатной командой. События Kafka имеют срок хранения брокера. При восстановлении AI Context используйте его резервную копию и сохранённые смещения/журнал Kafka.

[Восстановление AI Context](../../ai_context/docs/database-schema.md#восстановление-поиска) · [Карантин и повтор](../../ai_context/docs/README.md)

## Проверки

```bash
dotnet restore backend/library_service/LibraryService.slnx
dotnet format backend/library_service/LibraryService.slnx --no-restore --verify-no-changes
dotnet build backend/library_service/LibraryService.slnx --no-restore
dotnet test backend/library_service/LibraryService.slnx --no-build
gh workflow run verify-ai-context.yml --ref feat/library-service -f library=true
```

Изолированный workflow использует PostgreSQL, Kafka, Elasticsearch, SSO и AI Call. Ollama подменяется существующей тестовой фикстурой. Вопросы `Каталог:` и `ISBN:` проходят по штатному пути поиска литературы AI Call. Скрипт проверяет обновление и отзыв, повтор Kafka, сохранение outbox при перезапуске и доступность API после восстановления брокера.

[Сценарий приёмки](../../../tests/library/acceptance.py) · [Ручная проверка GitHub Actions](../../../.github/workflows/verify-library.yml)

Агрегаты импорта и доставки доступны панели администратора через Gateway. [Метрики](metrics.md)
