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
