# Импорт занятий и проверка API

Команды выполняются в Bash через шлюз или напрямую на Scheduling. Задайте `BASE`, токены `ADMIN_TOKEN`, `TEACHER_TOKEN`, `STUDENT_TOKEN` и UUID аккаунта преподавателя `TEACHER_ACCOUNT_ID`. Пример использует группу `ivt-21`, подгруппу `physics-a`, дисциплину `physics-autumn` и аудиторию `room-204` из Academic Directory. Студент должен иметь действующее членство в подгруппе. Для переноса преподавателю нужны доступ к занятию в Directory и назначение teacherAccountId в самом занятии.

```bash
BASE=${BASE:-http://localhost:8080}
cmd() {
  local method=$1 token=$2 path=$3 key=$4 body=$5
  curl --fail-with-body --silent --show-error -X "$method" "$BASE/api/v1/$path" \
    -H "Authorization: Bearer $token" -H "Idempotency-Key: $key" \
    -H 'Content-Type: application/json' --data-binary "$body"
}
```

**Регистрация доступной для бронирования аудитории.** Scheduling читает её карточку из Directory. Привязанная к занятию или заявке аудитория регистрируется также автоматически.

```bash
cmd PUT "$ADMIN_TOKEN" admin/scheduling/rooms/room-204 sync-room-204-v1 '{}'
```

**Импорт экземпляра занятия.** Один PUT соответствует одному стабильному ID. Для массовой загрузки пригоден файл JSON Lines с уже развёрнутыми занятиями. Создайте файл и выполните цикл. Для следующей редакции в строке укажите текущую `revision`. При сетевом сбое повторите ту же строку с тем же ключом. Потребуется jq.

```bash
jq -nc --arg teacher "$TEACHER_ACCOUNT_ID" '{
  id:"physics-lab-01", revision:0, title:"Лабораторная по физике",
  groupIds:["ivt-21"], subgroupIds:["physics-a"], offeringId:"physics-autumn",
  teacherAccountId:$teacher, roomId:"room-204", seriesId:"physics-labs",
  recurrenceAt:"2026-12-15T10:00:00+03:00",
  startsAt:"2026-12-15T10:00:00+03:00", endsAt:"2026-12-15T11:30:00+03:00"
}' > lessons.jsonl

while IFS= read -r line; do
  id=$(jq -er .id <<< "$line") || break
  rev=$(jq -er .revision <<< "$line") || break
  cmd PUT "$ADMIN_TOKEN" "admin/scheduling/lessons/$id" "import-$id-$rev" \
    "$(jq -c 'del(.id)' <<< "$line")" || break
done < lessons.jsonl
```

**Расписание и снимок для помощника.** Внутренний маршрут обращается напрямую к сервису через SCHEDULING_URL.

```bash
curl -fsSG "$BASE/api/v1/groups/ivt-21/schedule" -H "Authorization: Bearer $STUDENT_TOKEN" \
  --data-urlencode 'from=2026-12-15T00:00:00+03:00' --data-urlencode 'to=2026-12-16T00:00:00+03:00'
curl -fsS "${SCHEDULING_URL:-http://localhost:8080}/internal/v1/context/lesson/physics-lab-01" \
  -H "Authorization: Bearer $STUDENT_TOKEN"
```

**Перенос и отмена.** Новый интервал в той же аудитории освобождается от прежнего размещения внутри транзакции. Одобрение меняет ревизию занятия с 1 на 2.

```bash
request=$(cmd POST "$TEACHER_TOKEN" requests move-lab-01 \
  '{"kind":"transfer","lessonId":"physics-lab-01","roomId":"room-204","startsAt":"2026-12-15T12:00:00+03:00","endsAt":"2026-12-15T13:30:00+03:00"}' | jq -er .id)
cmd POST "$ADMIN_TOKEN" "requests/$request/decision" approve-move-01 '{"decision":"approve","revision":1}'
curl -fsS "$BASE/api/v1/requests/$request" -H "Authorization: Bearer $TEACHER_TOKEN"
cmd POST "$ADMIN_TOKEN" admin/scheduling/lessons/physics-lab-01/cancel cancel-lab-01 '{"revision":2}'
```

**Самостоятельная бронь и отзыв заявки автором.**

```bash
curl -fsSG "$BASE/api/v1/rooms" -H "Authorization: Bearer $TEACHER_TOKEN" \
  --data-urlencode 'from=2026-12-16T09:00:00Z' --data-urlencode 'to=2026-12-16T10:00:00Z' --data capacity=10
request=$(cmd POST "$TEACHER_TOKEN" requests booking-01 \
  '{"kind":"booking","roomId":"room-204","startsAt":"2026-12-16T09:00:00Z","endsAt":"2026-12-16T10:00:00Z"}' | jq -er .id)
cmd POST "$TEACHER_TOKEN" "requests/$request/cancel" cancel-booking-01 '{"revision":1}'
```
