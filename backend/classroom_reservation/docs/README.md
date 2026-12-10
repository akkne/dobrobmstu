# Classroom Reservation

Сервис .NET 10 для поиска и прямого бронирования аудиторий во вкладке «Университет». Scheduling подтверждает сессию в SSO, сверяет карточку помещения с Academic Directory и фиксирует бронь в расписании. Поиск и календарь используют данные Scheduling.

## Запуск

В корневом .env заполните SSO_DB_PASSWORD, ACADEMIC_DIRECTORY_DB_PASSWORD и SCHEDULING_DB_PASSWORD из .env.example. Для основного локального портала подключите оверлей бронирования.

```bash
docker compose --project-directory . -f infra/compose/compose.yaml -f infra/compose/compose.classroom.yaml up -d --build lks
```

Если портал уже работает с `infra/compose/compose.academic.yaml`, используйте его вместо `infra/compose/compose.classroom.yaml`.

Создайте аудиторию через POST /api/v1/admin/academic/rooms, зарегистрируйте её через PUT /api/v1/admin/scheduling/rooms/{id} и загрузите актуальные занятия. Используйте [команды Scheduling](../../scheduling/docs/commands.md). До загрузки занятий календарь отражает зарегистрированные в Scheduling интервалы. В кабинете преподавателя откройте «Мои занятия → Забронировать аудиторию». В панели администратора кнопка находится в разделе «Брони и переносы», а в ЛКС администратора — также на странице «Подбор аудиторий». Укажите дату и время по Москве, найдите свободную аудиторию и подтвердите бронь. После подтверждения форма покажет расписание помещения.

Сервис слушает 8080 в сети Compose. Переменная `Scheduling__BaseUrl` задаёт доверенный HTTP(S) origin Scheduling. GET /health/ready проверяет готовность владельца расписания. Локально можно запустить `dotnet run --project src/ClassroomReservation.csproj` из каталога сервиса с заданным Scheduling__BaseUrl.

## Проверки

```bash
dotnet restore src/ClassroomReservation.csproj
dotnet format src/ClassroomReservation.csproj --verify-no-changes --no-restore
dotnet build src/ClassroomReservation.csproj --no-restore
```

На тестовой базе Scheduling проверьте свободный интервал, пересечение с парой и одновременное бронирование. Повторите успешную команду с тем же ключом и запросите календарь аудитории. Пройдите форму и конфликт в RU и EN. [Тесты Scheduling](../../scheduling/tests/README.md)

[HTTP](api-schema.md) · [Хранение](database-schema.md) · [Наблюдаемость](metrics.md)
