# API Routing Service

Версия 1 доступна через API Gateway под `/api/v1/routing`. Действующая сессия SSO передаётся через `Authorization: Bearer …` или cookie `__Host-sso`. Операции читают опубликованные снимки. Импорт и публикация доступны оператору через [команды сервиса](README.md#добавление-корпуса).

## Чтение и расчёт пути

Пути в таблице приведены относительно `/api/v1/routing`. ID объектов и ревизий — строки UUID. Названия, адреса и подписи представлены парами `{ ru, en }`.

| Операция | Вход | Результат |
| --- | --- | --- |
| `GET /campuses` | — | Массив кампусов с `id`, `slug`, `name`, `revisionId` |
| `GET /campuses/{campusId}` | Опциональный `revisionId` | Кампус с `mapId` (может быть `null`) и массивом `buildings`. У корпуса есть `id`, `code`, `kind`, `zoneCode`, `name`, `address`, `hasRoutes`, `mainEntrance` и упорядоченные этажи с `id`, `code`, `label`, `mapId`. `zoneCode`, `address`, `mainEntrance` и `mapId` допускают `null` |
| `GET /campuses/{campusId}/maps/{mapId}` | `revisionId` | `id`, `revisionId`, `kind` (`campus` или `floor`), `floorId`, `quality`, `width`, `height`, `features`. У примитива есть `id`, `kind`, `geometry` и опциональные привязки `buildingId`, `placeId`, `place`, `label`, `labelPoint`. Отсутствующие привязки приходят как `null` |
| `GET /campuses/{campusId}/places` | `revisionId`, опциональные `buildingId`, `floorId`, `q`, `cursor`, `limit` | `revisionId`, `items`, `nextCursor`. У элемента есть `id`, `kind` (`room` или `entrance`), `buildingId`, `floorId`, `code`, `name`, `directoryRoomId`, `isDefaultEntrance`, `canRoute` |
| `POST /campuses/{campusId}/routes` | `revisionId`, `fromPlaceId`, `toPlaceId`, `profile` (`standard` или `step_free`) в JSON | `revisionId`, `distanceMeters`, `durationSeconds`, последовательные `segments` и `steps` |

Размер страницы по умолчанию — 25. Допустимый диапазон — 1–100. Поиск `q` принимает до 180 символов и ищет подстроку в коде и названиях без учёта регистра после нормализации Unicode. `nextCursor` привязан к ревизии и фильтрам. Значение `null` означает конец выборки.

`canRoute` показывает наличие узла, связанного с разрешённым ребром хотя бы в одном направлении. Проходимость пары и выбранного профиля определяет расчёт. Начало и назначение должны принадлежать одному кампусу. Сервер минимизирует оценочное время.

### Форма маршрута

- Сегмент `line` содержит `mapId` и массив точек `points` с координатами `x` и `y`. Сегмент `transition` содержит `mode` и конечные точки `from`, `to` с `mapId`, `x`, `y`.
- Шаг содержит `kind`, `mapId`, `segmentIndex`, `place`, `targetMapId`, `targetFloor`. `start` и `arrive` передают название места. `continue` относится к линии. `stairs`, `elevator`, `entrance` и `passage` передают целевой план и его подпись, если он относится к этажу. Неприменимые поля приходят как `null`. При совпадении узлов начала и назначения приходит нулевая длина и время, пустой массив сегментов и шаг прибытия.

### Ошибки и повтор

Ответ об ошибке содержит `code`, `message`, `requestId`. Для обновлённой карты `revisionId` указывает актуальный снимок.

| HTTP | Код | Когда возникает |
| --- | --- | --- |
| `400` | `invalid_request` | Неверный формат, фильтр, профиль, курсор или размер страницы |
| `401` | `authentication_required` | Сессия отсутствует или истекла |
| `404` | `routing_object_not_found` | Кампус без публикации или объект вне области запроса |
| `409` | `map_revision_changed` | Переданная ревизия отличается от активной |
| `422` | `route_unavailable` | Для известных точек нет подтверждённого пути по выбранному профилю |
| `503` | `identity_unavailable`, `routing_unavailable` | Недоступность SSO или PostgreSQL |

Расчёт не создаёт ресурсов. Повтор в той же ревизии с теми же точками и профилем даёт тот же результат. ЛКС при `409` предлагает загрузить актуальную ревизию.

[Паспорт](README.md) · [Схема базы](database-schema.md) · [Общий API портала](../../../docs/api-schema.md)
