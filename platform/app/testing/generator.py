import argparse
import csv
import hashlib
import json
from datetime import UTC, datetime, timedelta
from pathlib import Path
from random import Random

from faker import Faker

from app.testing.content import (
    CONTEXTS,
    DETAILS,
    DOCUMENTS,
    QUESTIONS,
    REQUESTS,
    SERVICES,
    SUBJECTS,
)

BASE = datetime(2026, 9, 7, 5, tzinfo=UTC)
WEEK_OFFSET = {"small": 13}


def generate(
    seed: int = 42,
    size: str = "small",
    *,
    students: int | None = None,
    teachers: int | None = None,
    groups: int | None = None,
    rooms: int | None = None,
    weeks: int | None = None,
) -> dict:
    defaults = (2000, 150, 80, 300, 18) if size == "demo" else (40, 8, 4, 18, 3)
    ns, nt, ng, nr, nw = [
        x if x is not None else d
        for x, d in zip(
            (students, teachers, groups, rooms, weeks),
            defaults,
            strict=True,
        )
    ]

    if min(ns, nt, ng, nr, nw) < 1 or ns < ng or nr < ng:
        raise ValueError("Объемы положительны; студентов и аудиторий не меньше групп")

    if ng > min(nt, nr) * 6:
        raise ValueError(
            "Для шести пар в день недостаточно преподавателей или аудиторий",
        )

    fake = Faker("ru_RU")
    fake.seed_instance(seed)
    rng = Random(seed)
    data: dict = {
        key: []
        for key in (
            "groups",
            "users",
            "buildings",
            "floors",
            "rooms",
            "subjects",
            "weeks",
            "lessons",
            "lesson_groups",
            "services",
            "tickets",
            "bookings",
            "messages",
            "receipts",
            "documents",
            "document_versions",
        )
    }
    data["groups"] = [
        {
            "id": f"g-{i:03}",
            "name": (
                f"{['ИВТ', 'ИС', 'ИБ', 'РТ'][i % 4]}-{1 + (i // 4) % 2}{i // 8 + 1:02}"
            ),
        }
        for i in range(ng)
    ]
    group_ids = [g["id"] for g in data["groups"]]
    membership = group_ids + rng.choices(
        group_ids,
        weights=[rng.uniform(0.7, 1.4) for _ in group_ids],
        k=ns - ng,
    )
    max_group = max(membership.count(g) for g in group_ids)

    for role, count in (("admin", 1), ("teacher", nt), ("student", ns)):
        for i in range(count):
            data["users"].append(
                {
                    "id": f"{role}-{i + 1:04}",
                    "username": f"{role}{i + 1}",
                    "name": fake.name(),
                    "role": role,
                    "active": True,
                    "group_id": membership[i] if role == "student" else None,
                },
            )

    nb = min(3, nr)

    for b in range(nb):
        data["buildings"].append(
            {
                "id": f"b-{b}",
                "name": [
                    "Главный учебный корпус",
                    "Радиотехнический корпус",
                    "Библиотечный корпус",
                ][b],
                "address": f"Кампус Прибрежный, строение {b + 1}",
            },
        )

        for f in range(1, 4):
            data["floors"].append(
                {"id": f"b-{b}-f-{f}", "building_id": f"b-{b}", "number": f},
            )

    floor_counts: dict[str, int] = {}

    for i in range(nr):
        b, f = i % nb, (i // nb) % 3 + 1
        fid = f"b-{b}-f-{f}"
        slot = floor_counts.get(fid, 0)
        floor_counts[fid] = slot + 1
        data["rooms"].append(
            {
                "id": f"r-{i:03}",
                "number": f"{b + 1}-{f:02}-{slot + 1:02}"
                if b == 1
                else f"{f}{slot + 1:02}",
                "floor_id": fid,
                "capacity": max(
                    rng.choice([20, 25, 30, 40, 50, 60, 80, 120]),
                    max_group if i < ng else 0,
                ),
                "equipment": rng.sample(
                    ["projector", "computers", "whiteboard", "speakers"],
                    2,
                ),
                "geometry": {"x": slot * 90, "y": 20, "width": 70, "height": 65},
            },
        )

    for i, name in enumerate(SUBJECTS):
        data["subjects"].append({"id": f"s-{i}", "name": name})

    week_offset = WEEK_OFFSET.get(size, 0)

    for i, w in enumerate(range(week_offset, week_offset + nw)):
        data["weeks"].append(
            {
                "id": f"w-{i + 1:02}",
                "number": i + 1,
                "start": (BASE + timedelta(weeks=w)).date().isoformat(),
                "parity": "odd" if w % 2 == 0 else "even",
            },
        )
        batch_size = min(nr, nt, ng)

        for day in range(5):
            for g in range(ng):
                batch, slot = divmod(g, batch_size)
                start = BASE + timedelta(
                    weeks=w,
                    days=day + batch // 6,
                    minutes=100 * (batch % 6),
                )
                lid = f"l-{i:02}-{day}-{g:03}"
                data["lessons"].append(
                    {
                        "id": lid,
                        "subject_id": f"s-{rng.randrange(len(SUBJECTS))}",
                        "teacher_id": f"teacher-{slot + 1:04}",
                        "room_id": f"r-{slot:03}",
                        "week_id": f"w-{i + 1:02}",
                        "starts_at": start.isoformat(),
                        "ends_at": (start + timedelta(minutes=90)).isoformat(),
                        "kind": ["lecture", "practice", "lab"][day % 3],
                        "status": "scheduled",
                        "version": 1,
                        "changes": [],
                    },
                )
                data["lesson_groups"].append(
                    {"lesson_id": lid, "group_id": f"g-{g:03}"},
                )

    lessons = data["lessons"]

    if len(lessons) >= 5 and ng > 1:
        lessons[0]["status"] = "cancelled"
        lessons[1]["status"] = "moved"
        lessons[1]["changes"] = [
            {"room_id": lessons[1]["room_id"], "reason": "Контрольный перенос"}
        ]
        lessons[1]["room_id"] = data["rooms"][-1]["id"]
        lessons[2]["changes"] = [
            {"teacher_id": lessons[2]["teacher_id"], "reason": "Замена преподавателя"}
        ]
        lessons[2]["teacher_id"] = "teacher-0001"
        lessons[3]["room_id"] = lessons[2]["room_id"]
        lessons[3]["starts_at"] = lessons[2]["starts_at"]
        lessons[3]["ends_at"] = lessons[2]["ends_at"]
        data["lesson_groups"].append(
            {
                "lesson_id": lessons[4]["id"],
                "group_id": "g-000" if lessons[4]["id"].endswith("001") else "g-001",
            },
        )
        data["lesson_groups"] = list(
            {
                (x["lesson_id"], x["group_id"]): x for x in data["lesson_groups"]
            }.values(),
        )

    group_sizes = {g: membership.count(g) for g in group_ids}
    group_students: dict[str, list[str]] = {g: [] for g in group_ids}

    for idx, gid in enumerate(membership):
        group_students[gid].append(f"student-{idx + 1:04}")

    for lesson in lessons[:5]:
        attendance = sum(
            group_sizes[link["group_id"]]
            for link in data["lesson_groups"]
            if link["lesson_id"] == lesson["id"]
        )
        room = data["rooms"][int(lesson["room_id"].split("-")[1])]
        room["capacity"] = max(room["capacity"], attendance)

    teaching_rooms = [
        i for i, room in enumerate(data["rooms"]) if room["capacity"] >= max_group
    ]
    batches = (ng + batch_size - 1) // batch_size

    for i, w in enumerate(range(week_offset, week_offset + nw)):
        for day in range(5):
            for pair in range(1, min(3, 6 // batches)):
                teachers = rng.sample(range(1, nt + 1), batch_size)
                rooms = rng.sample(teaching_rooms, batch_size)

                for g in range(ng):
                    if rng.random() < 0.12:
                        continue

                    batch, slot = divmod(g, batch_size)
                    start = BASE + timedelta(
                        weeks=w,
                        days=day,
                        minutes=100 * (pair * batches + batch),
                    )
                    lid = f"l-{i:02}-{day}-{ng * pair + g:03}"
                    data["lessons"].append(
                        {
                            "id": lid,
                            "subject_id": f"s-{rng.randrange(len(SUBJECTS))}",
                            "teacher_id": f"teacher-{teachers[slot]:04}",
                            "room_id": f"r-{rooms[slot]:03}",
                            "week_id": f"w-{i + 1:02}",
                            "starts_at": start.isoformat(),
                            "ends_at": (start + timedelta(minutes=90)).isoformat(),
                            "kind": rng.choice(["lecture", "practice", "lab"]),
                            "status": "scheduled",
                            "version": 1,
                            "changes": [],
                        },
                    )
                    data["lesson_groups"].append(
                        {"lesson_id": lid, "group_id": f"g-{g:03}"},
                    )

    data["services"] = [{"id": i, "name": n, "description": d} for i, n, d in SERVICES]

    for i in range(10):
        owner = f"student-{1 if i < 2 else rng.randint(1, ns):04}"
        created = BASE - timedelta(days=rng.randrange(7))
        if i < 2:
            states = ["open"]
        else:
            states = rng.choice(
                [
                    ["open"],
                    ["open", "in_progress"],
                    ["open", "in_progress", "resolved"],
                ],
            )
        history = [
            {
                "status": state,
                "at": (created + timedelta(hours=j)).isoformat(),
                "actor": owner if j == 0 else "admin-0001",
            }
            for j, state in enumerate(states)
        ]
        data["tickets"].append(
            {
                "id": f"t-seed-{i}",
                "owner_id": owner,
                "service_id": SERVICES[i % 5][0],
                "room_id": f"r-{0 if i < 2 else rng.randrange(nr):03}",
                "text": rng.choice(REQUESTS[SERVICES[i % 5][0]]).capitalize() + ".",
                "status": states[-1],
                "version": len(states),
                "created_at": created.isoformat(),
                "history": history,
            },
        )

    consultation = BASE + timedelta(weeks=WEEK_OFFSET["small"], days=2, hours=8)
    data["bookings"].append(
        {
            "id": "b-seed-1",
            "owner_id": "teacher-0001",
            "kind": "room",
            "lesson_id": None,
            "room_id": "r-000",
            "starts_at": consultation.isoformat(),
            "ends_at": (consultation + timedelta(hours=1)).isoformat(),
            "status": "pending",
            "reason": "Консультация перед защитой лабораторных работ",
            "version": 1,
            "created_at": (consultation - timedelta(days=5)).isoformat(),
            "original": None,
        },
    )
    data["messages"].append(
        {
            "id": "m-seed-1",
            "sender_id": "teacher-0001",
            "recipient_id": None,
            "group_id": "g-000",
            "text": (
                "К следующей паре подготовьте отчёт по первой лабораторной работе. "
                "Вопросы разберём на консультации."
            ),
            "sent_at": BASE.isoformat(),
        },
    )
    notices = [
        (
            "В четверг после второй пары состоится консультация по расчётной "
            "работе. Возьмите с собой черновики."
        ),
        (
            "В библиотеку поступили дополнительные экземпляры учебника по "
            "электротехнике. Выдача по читательскому билету."
        ),
        (
            "Напоминаю о защите практических работ в пятницу. Список замечаний "
            "отправил каждому отдельно."
        ),
        (
            "Ваше обращение принято в учебный офис. Справку можно будет забрать "
            "завтра после 14:00."
        ),
        (
            "На следующей неделе занятие начнём с разбора задач по вероятности. "
            "Подготовьте вопросы по домашней работе."
        ),
    ]

    for i, text in enumerate(notices, 2):
        data["messages"].append(
            {
                "id": f"m-seed-{i}",
                "sender_id": "teacher-0001",
                "recipient_id": "student-0001" if i % 2 == 0 else None,
                "group_id": f"g-{i % ng:03}" if i % 2 else None,
                "text": text,
                "sent_at": (BASE + timedelta(hours=i)).isoformat(),
            },
        )

    if size == "demo":
        teacher_ids = [f"teacher-{i + 1:04}" for i in range(nt)]
        student_ids = [f"student-{i + 1:04}" for i in range(ns)]
        room_ids = [r["id"] for r in data["rooms"]]
        movable = [lesson for lesson in lessons[6:] if lesson["status"] == "scheduled"]
        approval_start = max(
            datetime.fromisoformat(lesson["ends_at"]) for lesson in lessons
        ) + timedelta(days=7)
        booking_reasons = [
            "Консультация перед защитой",
            "Дополнительное занятие по курсовой работе",
            "Репетиция выступления студенческого совета",
            "Пересдача контрольной работы",
            "Встреча кураторов группы",
        ]

        for i in range(1, 200):
            status = rng.choices(
                ["pending", "approved", "rejected", "cancelled"],
                weights=[35, 35, 15, 15],
            )[0]
            start = BASE + timedelta(
                days=rng.randrange(-7, 7 * nw),
                hours=rng.choice([8, 10, 12, 14, 16]),
                minutes=rng.choice([0, 30]),
            )
            end = start + timedelta(minutes=rng.choice([30, 60, 90]))

            if movable and rng.random() < 0.1:
                lesson = rng.choice(movable)
                owner, lesson_id = lesson["teacher_id"], lesson["id"]
                kind, reason = "transfer", "Перенос занятия"
            else:
                owner = rng.choice(student_ids + teacher_ids)
                lesson_id, kind = None, "room"
                reason = rng.choice(booking_reasons)

            room_id = rng.choice(room_ids)
            original = None

            if status == "approved":
                duration = end - start
                start = approval_start + timedelta(minutes=100 * i)
                end = start + duration

                if kind == "transfer":
                    original = {
                        key: lesson[key]
                        for key in (
                            "room_id",
                            "starts_at",
                            "ends_at",
                            "version",
                            "status",
                        )
                    }
                    room_id = lesson["room_id"]
                    lesson["changes"] = [*lesson["changes"], original]
                    lesson["starts_at"] = start.isoformat()
                    lesson["ends_at"] = end.isoformat()
                    lesson["status"] = "moved"
                    lesson["version"] += 1
                    movable.remove(lesson)

            data["bookings"].append(
                {
                    "id": f"b-seed-{i + 1}",
                    "owner_id": owner,
                    "kind": kind,
                    "lesson_id": lesson_id,
                    "room_id": room_id,
                    "starts_at": start.isoformat(),
                    "ends_at": end.isoformat(),
                    "status": status,
                    "reason": reason,
                    "version": 1 if status == "pending" else 2,
                    "created_at": (
                        start - timedelta(days=rng.randrange(1, 10))
                    ).isoformat(),
                    "original": original,
                },
            )

        for i in range(10, 500):
            owner = rng.choice(student_ids)
            created = BASE - timedelta(days=rng.randrange(60))
            states = rng.choice(
                [
                    ["open"],
                    ["open", "in_progress"],
                    ["open", "in_progress", "resolved"],
                    ["open", "closed"],
                    ["open", "in_progress", "resolved", "closed"],
                ],
            )
            history = [
                {
                    "status": state,
                    "at": (created + timedelta(hours=j)).isoformat(),
                    "actor": owner if j == 0 else "admin-0001",
                }
                for j, state in enumerate(states)
            ]
            service = SERVICES[i % 5][0]
            data["tickets"].append(
                {
                    "id": f"t-seed-{i}",
                    "owner_id": owner,
                    "service_id": service,
                    "room_id": (
                        f"r-{rng.randrange(nr):03}" if rng.random() < 0.6 else None
                    ),
                    "text": rng.choice(REQUESTS[service]).capitalize() + ".",
                    "status": states[-1],
                    "version": len(states),
                    "created_at": created.isoformat(),
                    "history": history,
                },
            )

        senders = [*teacher_ids, "admin-0001"]

        for i in range(7, 2000):
            sender = rng.choice(senders)
            direct = rng.random() < 0.4
            recipient = rng.choice(student_ids) if direct else None
            group = None if direct else rng.choice(group_ids)
            data["messages"].append(
                {
                    "id": f"m-seed-{i}",
                    "sender_id": sender,
                    "recipient_id": recipient,
                    "group_id": group,
                    "text": rng.choice(notices),
                    "sent_at": (BASE + timedelta(hours=i)).isoformat(),
                },
            )

            if rng.random() < 0.5:
                reader = recipient if direct else rng.choice(group_students[group])
                data["receipts"].append(
                    {
                        "message_id": f"m-seed-{i}",
                        "user_id": reader,
                        "read_at": (BASE + timedelta(hours=i + 1)).isoformat(),
                    },
                )

    for did, title, audience, texts in DOCUMENTS:
        data["documents"].append(
            {"id": f"doc-{did}", "title": title, "audience": audience, "version": 1},
        )
        data["document_versions"].append(
            {
                "document_id": f"doc-{did}",
                "version": 1,
                "updated_at": BASE.isoformat(),
                "fragments": [
                    {"id": f"doc-{did}-p-{j + 1}", "text": text}
                    for j, text in enumerate(texts)
                ],
            },
        )

    return {
        "metadata": {"version": "1.1.0", "seed": seed, "size": size, "synthetic": True},
        **data,
    }


def maps(data: dict) -> dict:
    nodes, edges, plans = [], [], []
    used = {room["id"] for room in data["rooms"]}

    def auxiliary(prefix: str, identifier: str) -> str:
        candidate = f"{prefix}-{identifier}"

        while candidate in used:
            candidate = "_" + candidate

        used.add(candidate)

        return candidate

    stairs = {floor["id"]: auxiliary("stair", floor["id"]) for floor in data["floors"]}
    entrances = {}

    for floor in data["floors"]:
        rooms = [r for r in data["rooms"] if r["floor_id"] == floor["id"]]
        fid = floor["id"]
        stair = stairs[fid]
        nodes.append(
            {"id": stair, "kind": "stairs", "floor_id": fid, "x": -20, "y": 110},
        )
        previous = stair

        for room in rooms:
            corridor = auxiliary("corridor", room["id"])
            nodes.append(
                {
                    "id": corridor,
                    "kind": "corridor",
                    "floor_id": fid,
                    "x": room["geometry"]["x"] + 35,
                    "y": 110,
                },
            )
            nodes.append(
                {
                    "id": room["id"],
                    "kind": "room",
                    "room_id": room["id"],
                    "floor_id": fid,
                    "x": room["geometry"]["x"] + 35,
                    "y": 85,
                },
            )
            edges.extend(
                [
                    {"from": previous, "to": corridor, "weight": 9, "kind": "corridor"},
                    {"from": corridor, "to": room["id"], "weight": 2.5, "kind": "door"},
                ],
            )
            previous = corridor

        plans.append({"floor": floor, "rooms": rooms})

        lower = max(
            (
                candidate
                for candidate in data["floors"]
                if candidate["building_id"] == floor["building_id"]
                and candidate["number"] < floor["number"]
            ),
            key=lambda candidate: candidate["number"],
            default=None,
        )

        if lower is not None:
            edges.append(
                {
                    "from": stairs[lower["id"]],
                    "to": stair,
                    "weight": 5,
                    "kind": "stairs",
                }
            )
        else:
            entrances[floor["building_id"]] = stair

    connected = [
        building for building in data["buildings"] if building["id"] in entrances
    ]

    for a, b in zip(connected, connected[1:], strict=False):
        edges.append(
            {
                "from": entrances[a["id"]],
                "to": entrances[b["id"]],
                "weight": 30,
                "kind": "passage",
            },
        )

    return {
        "version": "1.1.0",
        "directed": False,
        "units": "meters",
        "nodes": nodes,
        "edges": edges,
        "plans": plans,
    }


def export(data: dict, output: Path) -> None:
    for directory in ("fixtures", "maps", "documents", "datasets"):
        (output / directory).mkdir(parents=True, exist_ok=True)

    def dump(value: object) -> str:
        return json.dumps(value, ensure_ascii=False, indent=2) + "\n"

    (output / "fixtures" / "university.json").write_text(dump(data))

    for old in (output / "maps").glob("b-*-f-*.svg"):
        old.unlink()

    graph = maps(data)
    (output / "maps" / "campus.json").write_text(dump(graph))

    for plan in graph["plans"]:
        width = max((r["geometry"]["x"] + 90 for r in plan["rooms"]), default=160)
        shapes = []

        for r in plan["rooms"]:
            g = r["geometry"]
            shapes.append(
                f'<g id="{r["id"]}">'
                f'<rect x="{g["x"]}" y="20" width="70" height="65" '
                'fill="#e8efff" stroke="#234"/>'
                f'<text x="{g["x"] + 6}" y="52" font-size="12">'
                f"{r['number']}</text></g>",
            )

        svg = (
            '<svg xmlns="http://www.w3.org/2000/svg" '
            f'viewBox="-30 0 {width + 30} 140">'
            '<rect x="-20" y="90" '
            f'width="{width}" height="35" fill="#ddd"/>'
            f"{''.join(shapes)}</svg>\n"
        )
        (output / "maps" / f"{plan['floor']['id']}.svg").write_text(svg)

    for doc in data["documents"]:
        v = next(v for v in data["document_versions"] if v["document_id"] == doc["id"])
        (output / "documents" / f"{doc['id']}.json").write_text(dump({**doc, **v}))

    for table in ("rooms", "users", "lessons"):
        records = data[table]

        with (output / "fixtures" / f"{table}.csv").open("w", newline="") as handle:
            writer = csv.DictWriter(handle, fieldnames=records[0].keys())
            writer.writeheader()
            for record in records:
                values = {}

                for key, value in record.items():
                    if isinstance(value, (dict, list)):
                        value = json.dumps(value, ensure_ascii=False)

                    values[key] = value

                writer.writerow(values)

    export_training(output / "datasets", data)
    files = sorted(
        [
            output / "fixtures" / "university.json",
            *(
                output / "fixtures" / f"{name}.csv"
                for name in ("rooms", "users", "lessons")
            ),
            output / "maps" / "campus.json",
            *(output / "maps" / f"{floor['id']}.svg" for floor in data["floors"]),
            *(output / "documents" / f"{doc['id']}.json" for doc in data["documents"]),
            output / "datasets" / "requests_train.csv",
            output / "datasets" / "questions_open.json",
        ],
    )
    (output / "SHA256SUMS").write_text(
        "".join(
            f"{hashlib.sha256(p.read_bytes()).hexdigest()}  {p.relative_to(output)}\n"
            for p in files
        ),
    )


def export_training(output: Path, data: dict) -> None:
    rng = Random(data["metadata"]["seed"])
    rows = []
    seen: set[str] = set()

    while len(rows) < 3000:
        service = rng.choices([s[0] for s in SERVICES], weights=[30, 22, 20, 16, 12])[0]
        context = rng.choice(CONTEXTS).format(room=rng.choice(data["rooms"])["number"])
        request = rng.choice(REQUESTS[service])
        detail = rng.choice(DETAILS)
        text = rng.choice(
            [
                f"{context}: {request}. {detail}",
                f"Здравствуйте! {context.lower()} {request}. {detail}",
                f"{request.capitalize()}. Это произошло {context.lower()}. {detail}",
                f"Прошу помочь: {request}. {detail} "
                f"{context} столкнулись с этим снова.",
            ],
        )

        if text in seen:
            continue

        seen.add(text)
        rows.append(
            {"id": f"req-{len(rows) + 1:04}", "text": text, "service_id": service},
        )

    with (output / "requests_train.csv").open("w", newline="") as handle:
        writer = csv.DictWriter(handle, fieldnames=["id", "text", "service_id"])
        writer.writeheader()
        writer.writerows(rows)

    (output / "questions_open.json").write_text(
        json.dumps(
            [{"id": f"q-{i + 1:02}", "question": q} for i, q in enumerate(QUESTIONS)],
            ensure_ascii=False,
            indent=2,
        )
        + "\n",
    )


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--seed", type=int, default=42)
    parser.add_argument("--size", choices=["small", "demo"], default="small")
    parser.add_argument("--output", type=Path, default=Path("../data"))

    for name in ("students", "teachers", "groups", "rooms", "weeks"):
        parser.add_argument(f"--{name}", type=int)

    args = vars(parser.parse_args())
    output = args.pop("output")
    data = generate(**args)

    export(data, output)


if __name__ == "__main__":
    main()
