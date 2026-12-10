# База SSO

PostgreSQL 17 принадлежит SSO. EF Core строит миграции из [модели](../src/Infrastructure/IdentityDatabase.cs). Начальная миграция [InitialIdentity](../src/Infrastructure/Migrations/20261209144643_InitialIdentity.cs) создаёт четыре таблицы. Все поля обязательны.

| Таблица | Данные и ограничения |
| --- | --- |
| Accounts | UUID Id (PK), уникальный нормализованный Email varchar(254), DisplayName varchar(100), PasswordHash и Role типа text, EmailVerified и Disabled типа boolean |
| Sessions | UUID Id (PK), AccountId (FK с индексом), AccessHash и RefreshHash (text, уникальный индекс на каждом), AccessUntil и RefreshUntil (timestamptz) |
| EmailActions | UUID Id (PK), AccountId (FK), Purpose и TokenHash типа text, ExpiresAt (timestamptz). Уникальны TokenHash и пара AccountId/Purpose |
| MockPaymentMailbox | UUID EmailActionId (PK и FK), Recipient и Token типа text. Тестовое письмо хранит код для локального получателя. Доступ через БД |

```mermaid
erDiagram
    Accounts ||--o{ Sessions : owns
    Accounts ||--o{ EmailActions : requests
    EmailActions ||--|| MockPaymentMailbox : delivers
```

Удаления по внешним ключам каскадные. Ротация обновляет обе суммы SHA-256 в одной строке. Пароли хешируются PasswordHasher ASP.NET Core Identity с солью. Каждый сценарий выполняется в транзакции SERIALIZABLE, включая проверку прав. Сервис повторяет операции при конфликте сериализации до трёх попыток. Погашение либо замена кода удаляет и тестовое письмо. Истёкшие записи не дают доступа.

Применение миграций входит в запуск Compose. Для создания следующей миграции используйте `dotnet ef migrations add <имя> --project backend/sso/src --output-dir Infrastructure/Migrations` с инструментом dotnet-ef 10.x. Перед обновлением сохраните копию БД. Для восстановления верните согласованную копию данных и соответствующую версию сервиса. Интеграционные тесты создают отдельные базы с уникальными именами, применяют миграции дважды, проверяют соответствие модели и удаляют только свою БД. [Команды запуска](README.md)

## Источники и проект расширения

Email, имя и пароль приходят из формы регистрации или команды администратора. Пароль преобразуется в хеш; роль, блокировка, сроки и хеши токенов записывает SSO. Изменения подтверждения почты и восстановления поступают по одноразовому коду.

## Учебные данные аккаунта

Миграция [StudentProfile](../src/Infrastructure/Migrations/20261210123546_StudentProfile.cs) добавляет в `Accounts` nullable-колонки `StudentFullName` (varchar(100)), `StudentGroupId` и `StudentGroupName` (varchar(128)), `StudentIdNumber` (varchar(64)) и `StudyMode` (varchar(16)). У прежних аккаунтов все пять значений остаются пустыми до заполнения учебных данных. При создании или изменении SSO пишет пять значений одной транзакцией. Название и ID группы подтверждает [справочник расписания](../../portal_service/docs/api-schema.md#проверка-названия-группы). Номер билета хранится строкой, форму обучения задаёт машинный код из [контракта](api-schema.md#учебные-данные).

## TelegramLinks

Строка привязана к `Accounts.Id` через первичный и внешний ключ `AccountId`. При удалении аккаунта привязка удаляется каскадно. Необязательный `ChatId` уникален, `Language` содержит `ru` или `en`, `LinkId` меняется при погашении и импорте. Уникальный `ChallengeHash` хранит SHA-256 одноразового кода, `ChallengeExpiresAt` хранит срок действия. Успешное погашение очищает оба поля в транзакции.

`SetupStep` хранит текущий шаг первичной настройки (`language` или `group`). Для завершённых и существовавших до миграции привязок поле равно `null`. `ScheduleGroupId` хранит выбранную для просмотра группу длиной до 128 символов и заполняется при выборе или подтверждении группы. Учебное членство ведёт Academic Directory.

Миграция `TelegramPasswordReset` добавляет необязательные `PasswordResetHash` (SHA-256 в hex, varchar(64) с уникальным индексом) и `PasswordResetExpiresAt` (timestamptz). Имеющиеся привязки сохраняются. Открытое значение выдаётся боту при выпуске. Отвязка удаляет строку. Перепривязка, смена пароля и изменение доступа очищают поля сброса. Исторический `EmailActions.Purpose=ResetPassword` больше не принимается.

Таблица Accounts хранит необязательные LeadGroupId до 128 символов, ContactEmail до 254 и Avatar до 350 000. Основной профиль SSO не сериализует контактный адрес и аватар.
