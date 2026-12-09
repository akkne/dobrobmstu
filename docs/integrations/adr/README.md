# Журнал архитектурных решений (ADR) Integration Platform

| № | Решение | Статус | Дата |
| --- | --- | --- | --- |
| 0001 | [Граница сервиса `backend/integrations` и модульная архитектура](0001-service-boundary-and-modular-architecture.md) | Принято | 2026-12-09 |
| 0002 | [Прямые адаптеры провайдеров вместо сторонних агрегаторов](0002-direct-providers-vs-unified-aggregators.md) | Принято | 2026-12-09 |
| 0003 | [Стратегия интеграции с Apple Calendar через CalDAV и ICS](0003-apple-calendar-caldav-and-ics-strategy.md) | Принято | 2026-12-09 |
| 0004 | [Capability-based контракты провайдеров](0004-capability-based-provider-contracts.md) | Принято | 2026-12-09 |
| 0005 | [Очереди на PostgreSQL (`SKIP LOCKED`) и Kafka Outbox](0005-postgresql-jobs-locks-and-kafka-outbox.md) | Принято | 2026-12-09 |
| 0006 | [Envelope Encryption (AES-256-GCM) и распределённый refresh mutex](0006-envelope-encryption-and-credential-isolation.md) | Принято | 2026-12-09 |
| 0007 | [Трёхсторонний diff конфликтов с резервной копией и 3-уровневый Sync Loop Guard](0007-three-way-sync-conflict-resolution-and-loop-prevention.md) | Принято | 2026-12-09 |
| 0008 | [Подавление рассылки приглашений участникам и lossless round-trip](0008-attendee-notification-suppression-and-roundtrip-fidelity.md) | Принято | 2026-12-09 |

Общепортальная сводная запись зафиксирована в [решении 0022](../../decisions/0022-integration-platform.md).
