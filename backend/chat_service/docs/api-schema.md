# HTTP API сервиса сообщений

Внешние GET /api/v1/live-rooms/{roomId}/chat/messages и PUT /api/v1/live-rooms/{roomId}/chat/messages/{clientMessageId} маршрутизируются шлюзом в chat-service. Параметры курсоров, лимиты текста, DTO Message, авторизация и коды ошибок описаны в [контракте звонка](../../../docs/live-lectures/API.md). GET /health/ready доступен оператору внутри сети сервиса.

## Внутренний обмен

| Получатель | Операция и проверка | Результат |
| --- | --- | --- |
| live_lectures | GET /internal/chat-access/{roomId} при чтении, POST по тому же пути при отправке. Chat-service сам добавляет X-Chat-Service-Key и передаёт Bearer или SSO cookie пользователя, X-Live-Admission и Origin браузера. | 200 с roomId, userId, displayName, admissionId, isHost, revision, expiresAt. Запрет или истечение возвращает статус и код отказа. Недоступная проверка блокирует выдачу данных. |
| chat_service | PUT /internal/chat-rooms/{roomId}/barrier с X-Chat-Service-Key и JSON `{"revision":7,"closed":false}`. Вызывает контроллер после фиксации отзыва в PostgreSQL. | 204 после majority-записи в MongoDB. Ревизия монотонная, признак closed сохраняется при повторе или запоздалой команде. Неверный ключ — 404, некорректное тело — 400. |

Внешний шлюз пропускает только публичные маршруты. При обработке сообщения сервис сначала проверяет допуск, применяет транзакцию и перед выдачей ответа повторно проверяет членство. Автор и время определяются на сервере. Недоступность MongoDB даёт 503 chat_unavailable. При недоступном процессе чата шлюз возвращает свой 502 upstream_unavailable. Сообщения и токены не попадают в прикладные журналы.
