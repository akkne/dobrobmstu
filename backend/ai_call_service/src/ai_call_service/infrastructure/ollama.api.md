# Контракт OllamaPlanner

Порт: `Planner.plan(question: str, now: aware datetime, language: str) -> Plan`, `Planner.check() -> None`. Локальный HTTP API Ollama; SDK не используется, версия API из OpenAPI — 0.1.0, фактическая версия сервера фиксируется оператором. Источники и дата проверки — в [карточке](../../../../../docs/integrations/ollama-qwen3.5-4b.md).

`POST /api/show`: JSON `{model: string}`. Потребляются `model_info` object с `general.parameter_count: integer > 0`, `capabilities: string[]`, содержащий completion/tools. Точный count — обязательное условие допуска адаптера; поле в model_info расширяемое и не гарантировано каждой версией API/артефакта. Нет точного count — model_parameters_rejected, округлённый details.parameter_size не используется. При capabilities vision учитывается также точный размер projector_info, иначе допуск закрыт.

`POST /api/chat`: `{model:string,messages:[{role:"system",content:string},{role:"user",content:string}],format:JSONSchema,stream:false,think:false,keep_alive:string|integer,options:{temperature:number,num_ctx:integer,num_predict:integer}}`. Модель получает enum операций, вопрос, язык и локальную дату. Authorization, cookie, SQL, database URL, строки проекций, userId/groupId и результаты предыдущих вопросов не добавляются.

`keep_alive` передаётся числом для `-1` и `0`, а интервалы передаются строкой, например `30m` или `24h`.

Ответ: `{done:true,done_reason:"stop",message:{content:string}}`, прочие поля статистики игнорируются. content разбирается как JSON `{operation:"next_lesson"|"next_lesson_teacher"|"schedule_on_date"|"unsupported",day:YYYY-MM-DD|null}`; оба поля обязательны, лишние запрещены. Только schedule_on_date допускает/требует day. Никаких свободных имён инструментов, SQL или аргументов авторизации. Ответ не используется как текст пользователю.

При запуске backend вызывает `check()` в фоне для прогрева. `check()` проверяет metadata и выполняет два синтетических RU/EN запроса о преподавателе ближайшей пары, ожидая next_lesson_teacher и day=null. Structured output проверяется по схеме, tools — декларацией metadata (произвольные tool_calls не исполняются). Это узкая проверка совместимости, не замена приёмочного набора реальных вопросов. Backend ограничивает число одновременно обрабатываемых запросов и очередь через собственную конфигурацию. Обычные вызовы Ollama могут выполняться параллельно. Ошибки транспорта/JSON провайдера — model_unavailable; неверная структура/операция/усечение — model_invalid_response. Нет повторов, async polling, idempotency key или долговременного хранения. Размер тела ответа ограничен 1 MiB, иначе отказ. Внешний request cancellation распространяется на async HTTP.

Наблюдений с целевого сервера ещё нет. Чтобы изменить провайдера, реализовать новый Planner и заменить регистрацию в сборке зависимостей; доменный сценарий и PostgreSQL не меняются.

При разборе личного планирования модель получает схему локальных часов в формате `HH:mm:00` и пример извлечения исходных фрагментов даты и времени. Сценарий сверяет эти фрагменты с сообщением и применяет часовой пояс Planner к результату. [Решение о локальном времени](../../../../../docs/decisions/0105-ai-planner-local-clock.md)
