# Контракт · Учебный справочник

Проект v1 от 2026-12-10. Все операции ниже запланированы. Публичные пути приведены относительно `/api/v1`, внутренние — полностью. [Общие типы, доступ и ошибки](../../../docs/api-schema.md).

[Тела и доступ для операций справочника](../../../docs/academic-directory.md). Чтение: `GET /academic/me`, `/academic/me/offerings`, `/groups`, `/groups/{groupId}`, `/groups/{groupId}/members`, `/offerings/{offeringId}`, `/teachers`, `/teachers/{teacherId}`, `/directory/rooms/{roomId}`. Изменения: `POST /admin/academic/group-transfers` и `POST /admin/academic/group-role-assignments` с проверкой администраторской роли и периода полномочий.

Оценки из PostgreSQL: `GET /academic/me/grades?offeringId=…` возвращает 200 и собственные записи с gradeId, assessmentId, offeringId, value, scale и assessedAt. Истёкшая сессия даёт 401, отсутствие данных при успешном чтении — пустой список.

Публикует изменения членства, ролей и помещений в `academic-directory.events.v1`. [Версия, ключ и повтор события](../../../docs/portal-events.md).

## Ведомость оценок в админ-панели

Все пути ниже требуют активной сессии SSO с ролью admin. Предлагаемая схема строки: studentProfileId, offeringId, assessmentId, value, scale — строки; assessedAt — ISO 8601 со смещением. Сервер выставляет gradeId, revision и updatedBy. Студент читает только свои строки через `GET /academic/me/grades`.

| Метод и путь | Вход | Результат |
| --- | --- | --- |
| GET /admin/academic/grades, GET /admin/academic/grades/{id} | Список с cursor, фильтрами studentProfileId, offeringId, либо ID записи | 200, страница или строка ведомости |
| POST /admin/academic/grades | Одна полная строка | 201, gradeId и revision; существующая строка для той же попытки даёт 409 |
| PATCH /admin/academic/grades/{id} | revision и изменённые value, scale или assessedAt | 200, обновлённая строка; устаревшая ревизия даёт 409 |
| DELETE /admin/academic/grades/{id} | If-Match с ревизией | 204, строка исчезает из ведомости и из выдачи студента |
| POST /admin/academic/grades/import | multipart/form-data, поле file (CSV), заголовок Idempotency-Key | 200, importId, created, updated. При ошибке данных — 400 с номером строки и полем, весь файл отклоняется |

Проект формата CSV использует UTF-8, запятую и строку заголовков. Пример с условными идентификаторами:

```csv
studentProfileId,offeringId,assessmentId,value,scale,assessedAt
student-17,physics-autumn,lab-1,8,points-10,2026-12-10T10:00:00+03:00
```

Импорт проверяет все строки и ссылки до фиксации. Новая тройка studentProfileId/offeringId/assessmentId создаёт оценку, существующая обновляется; два одинаковых ключа внутри файла — ошибка. Импорт и его результат фиксируются одной транзакцией. Повтор с тем же ключом и идентичным файлом возвращает исходный результат, с изменённым файлом — 409. В пилоте оператор загружает выгрузку ведомости из админки или CRM вручную.
