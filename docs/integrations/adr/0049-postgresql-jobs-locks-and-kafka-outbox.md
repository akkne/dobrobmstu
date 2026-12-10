# ADR-0049: Очереди на PostgreSQL (`SKIP LOCKED`) и Kafka Outbox

- **Статус:** Принято
- **Дата:** 2026-12-09

## Контекст
Платформе требуются отложенные повторы с exponential backoff, дедупликация задач по `SyncConfigId`, эксклюзивные аренды на синхронизацию одного календаря, Dead Letter Queue и публикация событий уведомлений. В проекте уже используются PostgreSQL 17 и Apache Kafka (`infra/compose/compose.yaml`).

## Рассмотренные альтернативы
1. **Добавить Redis + Hangfire/BullMQ или RabbitMQ:** вводит новый stateful-брокер и точку отказа в `infra/compose/compose.yaml`, при этом состояние маппингов и блокировок всё равно лежит в PostgreSQL.
2. **PostgreSQL `IntegrationSyncJobs` + `FOR UPDATE SKIP LOCKED` + частичный уникальный индекс дедупликации + Transactional Outbox в существующую Kafka.**

## Решение
Реализовать очередь фоновых задач и планировщик внутри PostgreSQL 17 (`IntegrationSyncJobs` с `SKIP LOCKED` и `UX_Jobs_ActiveDeduplication`), а для событийной интеграции с другими микросервисами (`notifications`, `schedule`) использовать таблицу `IntegrationOutboxMessages` и публикацию в существующую **Apache Kafka** (`integrations.events.v1`).

## Компромиссы и последствия
- **Плюсы:** транзакционная атомарность постановки задачи, обновления курсора и отправки события без 2PC; ноль новых инфраструктурных зависимостей в Compose.
- **Минусы:** при очень высоких нагрузках (> 1000 jobs/sec) потребуется партиционирование или пересмотр транспорта очереди, что для масштаба университетского портала на горизонте MVP/Production является избыточным.
