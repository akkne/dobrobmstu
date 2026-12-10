# Сервис уведомлений

.NET 10 принимает учебные события из Kafka, сохраняет их в собственной PostgreSQL и по настройкам адресата публикует задания Telegram и мобильных push. Лента портала доступна и при отключённом боте.

В ЛКС откройте «Настройки» → «Уведомления». Для каждого из шести типов выберите получение и интервал в минутах, затем сохраните изменения. Лента, привязанный Telegram и зарегистрированные мобильные устройства используют настройки одного аккаунта.

Подготовьте `.env` по [примеру](../../../.env.example). Для отдельного пароля PostgreSQL задайте NOTIFICATIONS_DB_PASSWORD, по умолчанию локальный стенд использует SSO_DB_PASSWORD. Запустите `docker compose --project-directory . -f infra/compose/compose.yaml up -d --build notifications api-gateway`. Для прямого запуска настройте ConnectionStrings__Notifications, Kafka__BootstrapServers и SSO_ORIGIN. Миграции применяются при старте.

```bash
dotnet restore backend/notifications/Notifications.slnx
dotnet format backend/notifications/Notifications.slnx --no-restore --verify-no-changes
dotnet build backend/notifications/Notifications.slnx --no-restore
dotnet test backend/notifications/Notifications.slnx --no-build
backend/notifications/tests/integration/consume-probe.sh
```

[HTTP и Kafka](api-schema.md) · [Модель хранения](database-schema.md) · [Бот](../../telegram_bot/docs/README.md)

[Проверка показателей в PostgreSQL](metrics.md) доступна оператору стенда.

Мобильная доставка включается параметром `NOTIFICATIONS_PUSH_ENABLED=true`. Если Expo-проект требует подпись серверных запросов, задайте `NOTIFICATIONS_EXPO_ACCESS_TOKEN` в окружении Notifications. Для локального тестового HTTP-адаптера можно задать `NOTIFICATIONS_EXPO_ORIGIN`. [Сценарии мобильной приёмки](../../../app/SCENARIOS.md)

Для панели администратора сервис предоставляет сводку доставки Telegram и push, задержку подтверждения и диагностический список проблемных заданий. [Метрики](metrics.md#панель-администратора)
