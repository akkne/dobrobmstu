# Владение базой и резервное восстановление

Выделенная MongoDB replica set livechat с базой live_lecture_chat принадлежит chat_service. В Compose том live-chat хранит базу, live-mongo-key — ключ межузловой аутентификации. Процессы других приложений не подключены к сети chat-data и не получают пароль MongoDB. Инициализатор создаёт пользователя live_chat с правом readWrite только на эту базу.

Коллекция chatRooms хранит номер последнего сообщения, ревизию доступа и закрытие комнаты. Коллекция messages хранит все подтверждённые сообщения. Уникальны индекс (roomId, seq) и ключ повторной отправки (roomId, authorId, clientMessageId). Перечисление полей и порядок транзакции приведены в [модели данных](../../../docs/live-lectures/DATA.md). Порядок проверок рестарта, mongodump и восстановления в отдельную базу приведён в [инструкции](../../../docs/live-lectures/RUN.md).

## Источники и запланированные вложения

Текст и clientMessageId даёт отправитель, подтверждённые roomId, authorId, имя и допуск — Calling, seq и sentAt назначает Chat. Для файлов предлагаются attachmentId, roomId, messageId, uploaderId, objectKey, displayName, mediaType, sizeBytes и status. MongoDB хранит метаданные, закрытый S3 — содержимое загрузки. Скачивание требует актуального допуска к комнате. Для Kafka фиксируются обработанные eventId и последняя room revision. Миграция языка должна читать существующие текстовые сообщения без вложений.
