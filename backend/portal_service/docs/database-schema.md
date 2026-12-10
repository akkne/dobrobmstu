# База данных Portal Service

Локальный фасад использует SQLite (`WAL`, `PRAGMA foreign_keys=ON`) с автоматической инициализацией схемы в [`sqlite_store.py`](../src/portal_service/infrastructure/sqlite_store.py).

## Таблицы

- `user_settings` — выбранная учебная группа пользователя (`user_id` PK).
- `tasks` — личные и групповые задачи (`id`, `owner_user_id`, `due_date`, `minutes`, `priority`, `category`, `status`, `done`, `revision`).
- `events` — личные и групповые события календаря (`id`, `day`, `start_time`, `end_time`, `kind`, `busy`).
- `planner_preferences` — предпочтительные окна подготовки (`start_time`, `end_time`, `weekends`, `time_zone`, `revision`).
- `study_blocks`, `plan_proposals` — черновики предложений ИИ-плана и подтверждённые учебные слоты.
- `booking_requests` — заявки на бронь/перенос аудиторий (`status`, `revision`, `decision_reason`).
- `idempotency_keys` — составной ключ `(user_id, scope, idem_key)` и `payload_hash` для защиты от дублей.
- `notes`, `conversations`, `messages`, `tickets`, `retake_requests`, `group_posts`, `meetings` — заметки, диалоги, обращения, пересдачи, объявления старосты и ссылки на конференции.

## Конкурентный доступ

Операции подтверждения плана, создания/одобрения/отмены заявок и отправки сообщений выполняются внутри `BEGIN IMMEDIATE` с проверкой `revision`, пересечения интервалов и хеша `Idempotency-Key`.

Таблица `message_attachments` хранит BLOB содержимого по ID сообщения с каскадным удалением. Таблица создаётся при открытии существующей базы. Новые начальные диалоги получают идентификатор с префиксом ID аккаунта, уже сохранённые записи не перенумеровываются.

При первом запуске после обновления SQLite выставляет `user_version = 1` в той же транзакции, в которой удаляет стартовые задачи и заметки без пользовательских изменений, стартовые сообщения и опустевшие сценарные диалоги. Диалоги с пользовательскими сообщениями остаются доступны как архив переписки. Новые рабочие пространства создаются пустыми.
