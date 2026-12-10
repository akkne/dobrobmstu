# Запуск Scheduling

Сервис слушает порт 8080. При старте применяет миграции EF Core. Готовность `GET /health/ready` проверяет чтение собственной PostgreSQL. Отказ Kafka оставляет события в outbox, а отказ Redis переводит чтение расписания на PostgreSQL.

| Переменная | Назначение |
| --- | --- |
| `ConnectionStrings__Database` | Обязательная строка Npgsql. Пользователю БД нужны права на применение миграций |
| `Kafka__BootstrapServers` | Брокеры Kafka, по умолчанию `kafka:9092`. Топик `scheduling.events.v1` |
| `Redis__ConnectionString` | Собственный Redis или ACL на `scheduling:*`, по умолчанию `redis:6379` |
| `Sso__BaseUrl` | Доверенный origin, по умолчанию `http://sso:8080` |
| `Directory__BaseUrl` | Доверенный origin, по умолчанию `http://academic-directory:8080` |
| `ScheduleCatalog__GroupsFile` | Необязательный локальный JSON всех групп; при настройке импортируется при старте |
| `ScheduleCatalog__TeachersFile` | Дополнительный снимок расписания преподавателей. Выдача строится из группового файла, которого достаточно для работы |

Настройки валидируются при старте. Доверенный origin содержит схему HTTP(S), хост и необязательный порт. Из каталога `backend/scheduling` выполните команды с заданными переменными окружения.

```bash
dotnet restore Scheduling.slnx
dotnet run --project src/Scheduling.csproj
```

Контекст сборки Docker — каталог сервиса. В общей сети сервис доступен как `http://scheduling:8080`. Для самостоятельного запуска подключите контейнер к сети владельцев, PostgreSQL, Redis и Kafka, задайте `SERVICE_NETWORK`.

```bash
docker build -t scheduling:local .
docker run --rm --name scheduling --network "$SERVICE_NETWORK" -p 127.0.0.1:8080:8080 \
  -e ConnectionStrings__Database -e Kafka__BootstrapServers -e Redis__ConnectionString \
  -e Sso__BaseUrl -e Directory__BaseUrl scheduling:local
```

Оператор загружает нормализованные экземпляры занятий по стабильным ID. Для локального каталога импорт сохраняет групповой JSON в PostgreSQL и пересобирает каталог при старте Scheduling. Если групповой файл отсутствует, сервис сохраняет предыдущий импорт. Compose-монтирования источников настроены в `infra/compose/compose.academic.yaml`. JSON-файлы находятся в `schedule tables/` и исключены из Git.

Администратор SSO действует в масштабе установленного экземпляра. Региональные или факультетские области администрирования потребуют контракта Directory.

[API](api-schema.md) · [Команды и загрузка JSON Lines](commands.md) · [БД и кэш](database-schema.md) · [Метрики и запросы](metrics.md) · [Проверки](../tests/README.md)

Администратор получает очередь заявок, пересечения по аудитории и сравнение решений между периодами. [Показатели](metrics.md#очередь-в-панели-администратора)
