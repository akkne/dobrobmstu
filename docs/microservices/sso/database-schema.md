# База SSO

PostgreSQL 17 принадлежит SSO. EF Core строит миграции из [модели](../../../backend/sso/Infrastructure/IdentityDatabase.cs). Начальная миграция [InitialIdentity](../../../backend/sso/Infrastructure/Migrations/20261209144643_InitialIdentity.cs) создаёт четыре таблицы. Все поля обязательны.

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

Применение миграций входит в запуск Compose. Для создания следующей миграции используйте `dotnet ef migrations add <имя> --project backend/sso --output-dir Infrastructure/Migrations` с инструментом dotnet-ef 10.x. Перед обновлением сохраните копию БД. Для восстановления верните согласованную копию данных и соответствующую версию сервиса. Интеграционные тесты создают отдельные базы с уникальными именами, применяют миграции дважды, проверяют соответствие модели и удаляют только свою БД. [Команды запуска](README.md)
