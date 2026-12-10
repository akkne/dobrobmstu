# Проверки News Service

Из корня репозитория подготовьте отдельный PostgreSQL 17 с правом создавать тестовую БД. Набор создаёт и удаляет базу `news_test_<uuid>`. Значение `NEWS_TEST_CONNECTION` задаёт тестовый экземпляр, сам тест выбирает отдельное имя базы.

```bash
export NEWS_TEST_CONNECTION='Host=127.0.0.1;Port=55433;Database=postgres;Username=postgres;Password=ci-only'
dotnet restore backend/news/News.slnx
dotnet format backend/news/News.slnx --no-restore --verify-no-changes
dotnet build backend/news/News.slnx --no-restore
dotnet test backend/news/News.slnx --no-build
```

Проверки проходят через HTTP и настоящую PostgreSQL. В SSO-проверках ответы профиля контролирует тестовый транспорт. Миграция применяется дважды, затем модель сверяется со снимком и проверяется сохранность записей. Сценарий с двумя EF-контекстами проверяет отказ второй записи при совпадающем исходном состоянии. [Текущий API](../docs/api-schema.md).

Для медиа используйте отдельные тестовые MinIO и Redis и укажите `NEWS_S3_ENDPOINT`, `NEWS_S3_BUCKET`, `NEWS_S3_ACCESS_KEY`, `NEWS_S3_SECRET_KEY` и `NEWS_REDIS_CONNECTION`. На машине с тестовым процессом требуются FFmpeg (ffmpeg и ffprobe) и qpdf. Бакет создаётся заранее. Без этих настроек xUnit пропускает два сценария фактической загрузки. Удалите отдельный тестовый бакет после прогона, так как тесты пересоздают базы, а хранилище объектов используют совместно.

Проверки покрывают PNG, PDF, MP4, Range, обложку, порядок, чужой UUID вложения, закрытие публичного медиа при переводе в черновик, очистку и отклонение подменённого MIME и опасного Markdown.
