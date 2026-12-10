# Наполнение пустого справочника

Путь через Gateway — `/api/v1/admin/academic`. Для прямого обращения внутри Compose используйте `http://academic-directory:8080`. Для примера нужны Bash, curl, реальный UUID студента из SSO и access-токен администратора. Укажите их в переменных STUDENT_ACCOUNT_ID и ADMIN_TOKEN.

```bash
base="${DIRECTORY_URL:-http://localhost:8000}/api/v1"
post() {
  curl --fail-with-body -sS -X POST "$base/admin/academic/$1" \
    -H "Authorization: Bearer $ADMIN_TOKEN" -H 'Content-Type: application/json' --data "$2"
}
post groups '{"id":"ivt-21","name":"ИВТ-21","program":"Информатика","unit":"ИУ"}'
post groups '{"id":"ivt-22","name":"ИВТ-22"}'
post profiles "{\"id\":\"student-17\",\"accountId\":\"$STUDENT_ACCOUNT_ID\",\"name\":\"Алексей Иванов\"}"
post memberships '{"id":"member-17","studentProfileId":"student-17","groupId":"ivt-21","validFrom":"2026-09-01"}'
post offerings '{"id":"physics-autumn","name":"Физика","termId":"2026-autumn","groupIds":["ivt-21"]}'
post subgroups '{"id":"physics-a","name":"Лабораторная А","groupId":"ivt-21","offeringId":"physics-autumn"}'
post subgroup-memberships '{"id":"lab-member-17","subgroupId":"physics-a","studentProfileId":"student-17","validFrom":"2026-09-01"}'
post rooms '{"id":"room-204","number":"204","building":"Главный","capacity":24}'
post teachers '{"id":"teacher-1","name":"Анна Петрова","department":"Физика","officeRoomId":"room-204"}'
post teaching-assignments '{"id":"lecturer-1","teacherId":"teacher-1","offeringId":"physics-autumn","validFrom":"2026-09-01"}'
post group-role-assignments '{"id":"head-17","personId":"student-17","groupId":"ivt-21","role":"headman","validFrom":"2026-09-01"}'
post grades '{"studentProfileId":"student-17","offeringId":"physics-autumn","assessmentId":"lab-1","value":"8","scale":"points-10","assessedAt":"2026-12-10T10:00:00+03:00"}'
curl --fail-with-body "$base/academic/me/grades" -H "Authorization: Bearer $STUDENT_TOKEN"
```

Импорт ведомости с одной новой попыткой и исправлением существующей:

```bash
curl --fail-with-body "$base/admin/academic/grades/import" \
  -H "Authorization: Bearer $ADMIN_TOKEN" -H 'Idempotency-Key: physics-dec10-v1' \
  -F 'file=@-;filename=physics.csv;type=text/csv' <<'CSV'
studentProfileId,offeringId,assessmentId,value,scale,assessedAt
student-17,physics-autumn,lab-1,9,points-10,2026-12-10T10:00:00+03:00
student-17,physics-autumn,lab-2,"8,5",points-10,2026-12-10T11:00:00+03:00
CSV
```

Перевод:

```bash
post group-transfers '{"studentProfileId":"student-17","fromGroupId":"ivt-21","toGroupId":"ivt-22","effectiveOn":"2027-01-01"}'
```

Scheduling и Planner передают сессию пользователя на `GET http://academic-directory:8080/internal/v1/groups/ivt-21/access`. Ответ для действующего старосты из примера — `{"canRead":true,"canPublish":true,"subgroupIds":["physics-a"]}`. AI Context вызывает `GET /internal/v1/context/room/room-204` с той же сессией.
