import hashlib
import json
from collections import defaultdict
from datetime import date
from typing import Annotated, Any, Literal, Self

from pydantic import (
    AwareDatetime,
    BaseModel,
    ConfigDict,
    Field,
    StrictBool,
    StrictInt,
    StrictStr,
    ValidationError,
    model_validator,
)

Identifier = Annotated[
    StrictStr,
    Field(min_length=1, max_length=200, pattern=r"^[A-Za-z0-9_-][A-Za-z0-9_.:-]*$"),
]
Plain = Annotated[StrictStr, Field(pattern=r"^[^\x00]*$")]
Text = Annotated[Plain, Field(min_length=1)]
Version = Annotated[StrictInt, Field(ge=1, le=2147483647)]
LessonStatus = Literal["scheduled", "cancelled", "moved"]
TicketStatus = Literal["open", "in_progress", "resolved", "closed"]
BookingStatus = Literal["pending", "approved", "rejected", "cancelled"]


class Record(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True, allow_inf_nan=False)


class Entity(Record):
    id: Identifier


class Group(Entity):
    name: Text


class User(Entity):
    username: Annotated[Text, Field(max_length=100)]
    name: Text
    role: Literal["student", "teacher", "admin"]
    group_id: Identifier | None
    active: StrictBool


class Building(Entity):
    name: Text
    address: Plain


class Floor(Entity):
    building_id: Identifier
    number: Annotated[StrictInt, Field(ge=-2147483648, le=2147483647)]


class Geometry(Record):
    x: float
    y: float
    width: Annotated[float, Field(gt=0)]
    height: Annotated[float, Field(gt=0)]


class Room(Entity):
    number: Text
    floor_id: Identifier
    capacity: Annotated[StrictInt, Field(ge=1, le=2147483647)]
    equipment: list[Text]
    geometry: Geometry


class Subject(Entity):
    name: Text


class Week(Entity):
    number: Version
    start: date
    parity: Literal["odd", "even"]


class Interval(Record):
    starts_at: AwareDatetime
    ends_at: AwareDatetime

    @model_validator(mode="after")
    def ordered(self) -> Self:
        if self.ends_at <= self.starts_at:
            raise ValueError("Конец должен быть позже начала")

        return self


class Original(Interval):
    room_id: Identifier
    version: Version
    status: LessonStatus


class Change(Record):
    room_id: Identifier | None = None
    teacher_id: Identifier | None = None
    starts_at: AwareDatetime | None = None
    ends_at: AwareDatetime | None = None
    version: Version | None = None
    status: LessonStatus | None = None
    reason: Plain | None = None
    cancelled_booking_id: Identifier | None = None

    @model_validator(mode="after")
    def ordered(self) -> Self:
        if (self.starts_at is None) != (self.ends_at is None):
            raise ValueError("История должна содержать обе границы интервала")

        if self.starts_at is not None and self.ends_at <= self.starts_at:
            raise ValueError("Некорректный интервал истории")

        return self


class Lesson(Entity, Interval):
    subject_id: Identifier
    teacher_id: Identifier
    room_id: Identifier
    week_id: Identifier
    kind: Literal["lecture", "practice", "lab"]
    status: LessonStatus
    version: Version
    changes: list[Change]


class LessonGroup(Record):
    lesson_id: Identifier
    group_id: Identifier


class Service(Entity):
    name: Text
    description: Plain


class History(Record):
    status: TicketStatus
    at: AwareDatetime
    actor: Identifier


class Ticket(Entity):
    owner_id: Identifier
    service_id: Identifier
    room_id: Identifier | None
    text: Annotated[Text, Field(max_length=10000)]
    status: TicketStatus
    version: Version
    created_at: AwareDatetime
    history: Annotated[list[History], Field(min_length=1)]


class Booking(Entity, Interval):
    owner_id: Identifier
    kind: Literal["room", "transfer"]
    lesson_id: Identifier | None
    room_id: Identifier
    status: BookingStatus
    reason: Annotated[Text, Field(max_length=2000)]
    version: Version
    created_at: AwareDatetime
    original: Original | None

    @model_validator(mode="after")
    def state(self) -> Self:
        if (self.kind == "transfer") != (self.lesson_id is not None):
            raise ValueError("lesson_id обязателен только для переноса")

        expected = {
            "pending": {1},
            "approved": {2},
            "rejected": {2},
            "cancelled": {2, 3},
        }

        if self.version not in expected[self.status]:
            raise ValueError("Версия не соответствует жизненному циклу заявки")

        applied = self.kind == "transfer" and (
            self.status == "approved"
            or self.status == "cancelled"
            and self.version == 3
        )

        if applied != (self.original is not None):
            raise ValueError(
                "original обязателен только для ранее подтверждённого переноса"
            )

        return self


class Message(Entity):
    sender_id: Identifier
    recipient_id: Identifier | None
    group_id: Identifier | None
    text: Annotated[Text, Field(max_length=10000)]
    sent_at: AwareDatetime

    @model_validator(mode="after")
    def recipient(self) -> Self:
        if (self.recipient_id is None) == (self.group_id is None):
            raise ValueError("Укажите ровно одного получателя")

        return self


class Receipt(Record):
    message_id: Identifier
    user_id: Identifier
    read_at: AwareDatetime


class Fragment(Record):
    id: Annotated[Identifier, Field(max_length=100)]
    text: Annotated[Text, Field(max_length=30000)]


class Document(Entity):
    title: Text
    audience: Literal["all", "student", "teacher", "admin"]
    version: Version


class DocumentVersion(Record):
    document_id: Identifier
    version: Version
    updated_at: AwareDatetime
    fragments: Annotated[list[Fragment], Field(min_length=1, max_length=100)]


class NativeSnapshot(Record):
    metadata: dict[str, Any] = Field(default_factory=dict)
    groups: list[Group]
    users: list[User]
    buildings: list[Building]
    floors: list[Floor]
    rooms: list[Room]
    subjects: list[Subject]
    weeks: list[Week]
    lessons: list[Lesson]
    lesson_groups: list[LessonGroup]
    services: list[Service]
    tickets: list[Ticket]
    bookings: list[Booking]
    messages: list[Message]
    receipts: list[Receipt]
    documents: list[Document]
    document_versions: list[DocumentVersion]


def validate(data: dict) -> list[str]:
    try:
        snapshot = NativeSnapshot.model_validate_json(json.dumps(data, allow_nan=False))
    except ValidationError as error:
        return [
            ".".join(str(part) for part in item["loc"]) + ": " + item["msg"]
            for item in error.errors(include_input=False, include_url=False)[:100]
        ]
    except (ValueError, TypeError):
        return ["Snapshot должен содержать только корректные JSON-значения"]

    errors = []

    def unique(rows, keys, label):
        result = {}

        for row in rows:
            key = tuple(getattr(row, name) for name in keys)

            if key in result:
                errors.append(f"{label}: повтор ключа {key}")

            result[key] = row

        return result

    entities = {}

    for name in (
        "groups",
        "users",
        "buildings",
        "floors",
        "rooms",
        "subjects",
        "weeks",
        "lessons",
        "services",
        "tickets",
        "bookings",
        "messages",
        "documents",
    ):
        rows = getattr(snapshot, name)
        entities[name] = {
            key[0]: row for key, row in unique(rows, ("id",), name).items()
        }

    unique(snapshot.users, ("username",), "Логины")
    unique(snapshot.floors, ("building_id", "number"), "Этажи")
    unique(snapshot.weeks, ("number",), "Номера недель")
    unique(snapshot.weeks, ("start",), "Даты недель")
    unique(snapshot.lesson_groups, ("lesson_id", "group_id"), "Связи групп")
    unique(snapshot.receipts, ("message_id", "user_id"), "Прочтения")
    unique(snapshot.document_versions, ("document_id", "version"), "Версии документов")

    def reference(table, key, label, role=None):
        obj = entities[table].get(key)

        if obj is None or role is not None and obj.role != role:
            errors.append(f"{label}: отсутствует допустимый объект {table}:{key}")

        return obj

    for user in snapshot.users:
        if user.group_id is not None:
            reference("groups", user.group_id, user.id)

    for floor in snapshot.floors:
        reference("buildings", floor.building_id, floor.id)

    for room in snapshot.rooms:
        reference("floors", room.floor_id, room.id)

        if len(room.equipment) != len(set(room.equipment)):
            errors.append(f"{room.id}: оборудование повторяется")

    group_map = defaultdict(set)

    for link in snapshot.lesson_groups:
        reference("lessons", link.lesson_id, "Связь группы")
        reference("groups", link.group_id, "Связь группы")
        group_map[link.lesson_id].add(link.group_id)

    for lesson in snapshot.lessons:
        reference("users", lesson.teacher_id, lesson.id, "teacher")
        reference("rooms", lesson.room_id, lesson.id)
        reference("subjects", lesson.subject_id, lesson.id)
        reference("weeks", lesson.week_id, lesson.id)

        for change in lesson.changes:
            if change.room_id is not None:
                reference("rooms", change.room_id, lesson.id)
            if change.teacher_id is not None:
                reference("users", change.teacher_id, lesson.id, "teacher")
            if change.cancelled_booking_id is not None:
                reference("bookings", change.cancelled_booking_id, lesson.id)

    transitions = {
        "open": {"in_progress", "closed"},
        "in_progress": {"resolved", "open"},
        "resolved": {"closed", "in_progress"},
        "closed": set(),
    }

    for ticket in snapshot.tickets:
        reference("users", ticket.owner_id, ticket.id)
        reference("services", ticket.service_id, ticket.id)

        if ticket.room_id is not None:
            reference("rooms", ticket.room_id, ticket.id)

        if (
            ticket.version != len(ticket.history)
            or ticket.history[-1].status != ticket.status
        ):
            errors.append(f"{ticket.id}: версия и статус не согласованы с историей")

        first = ticket.history[0]

        if (
            first.status != "open"
            or first.actor != ticket.owner_id
            or first.at != ticket.created_at
        ):
            errors.append(f"{ticket.id}: некорректная начальная запись истории")

        for previous, current in zip(ticket.history, ticket.history[1:], strict=False):
            if current.status not in transitions[previous.status]:
                errors.append(f"{ticket.id}: недопустимый переход истории")

        for index, item in enumerate(ticket.history):
            reference("users", item.actor, ticket.id, "admin" if index else None)

    for message in snapshot.messages:
        sender = reference("users", message.sender_id, message.id)

        if message.recipient_id is not None:
            reference("users", message.recipient_id, message.id)
        if message.group_id is not None:
            reference("groups", message.group_id, message.id)

            if (
                sender
                and sender.role == "student"
                and sender.group_id != message.group_id
            ):
                errors.append(f"{message.id}: студент пишет в чужую группу")

    for receipt in snapshot.receipts:
        message = reference("messages", receipt.message_id, "Прочтение")
        reader = reference("users", receipt.user_id, "Прочтение")

        if (
            message
            and reader
            and not (
                reader.role == "admin"
                or reader.id in (message.sender_id, message.recipient_id)
                or message.group_id is not None
                and reader.group_id == message.group_id
            )
        ):
            errors.append("Прочтение: сообщение недоступно пользователю")

    versions = defaultdict(set)

    for version in snapshot.document_versions:
        reference("documents", version.document_id, "Версия документа")
        unique(
            version.fragments,
            ("id",),
            f"Фрагменты {version.document_id}:{version.version}",
        )
        versions[version.document_id].add(version.version)

    for document in snapshot.documents:
        available = versions[document.id]

        if (
            not available
            or document.version not in available
            or document.version != max(available)
            or min(available) != 1
            or len(available) != document.version
        ):
            errors.append(f"{document.id}: неполная или несогласованная история версий")

    active_lessons = defaultdict(list)
    teacher_lessons = defaultdict(list)
    group_lessons = defaultdict(list)
    approved_rooms = defaultdict(list)

    for lesson in snapshot.lessons:
        if lesson.status != "cancelled":
            active_lessons[lesson.room_id].append(lesson)
            teacher_lessons[lesson.teacher_id].append(lesson)

            for group in group_map[lesson.id]:
                group_lessons[group].append(lesson)

    def overlap(left, right):
        return left.starts_at < right.ends_at and left.ends_at > right.starts_at

    for booking in snapshot.bookings:
        owner = reference("users", booking.owner_id, booking.id)
        reference("rooms", booking.room_id, booking.id)

        if booking.created_at > booking.starts_at:
            errors.append(f"{booking.id}: заявка создана после начала интервала")

        if booking.kind == "room" and booking.status == "approved":
            occupied = active_lessons[booking.room_id] + approved_rooms[booking.room_id]

            if any(overlap(booking, other) for other in occupied):
                errors.append(
                    f"{booking.id}: подтверждённая бронь пересекается с занятостью"
                )

            approved_rooms[booking.room_id].append(booking)

        if booking.lesson_id is None:
            continue

        lesson = reference("lessons", booking.lesson_id, booking.id)

        if (
            owner
            and lesson
            and not (
                owner.role == "admin"
                or owner.role == "teacher"
                and owner.id == lesson.teacher_id
            )
        ):
            errors.append(f"{booking.id}: инициатор не имеет права на перенос")

        original = booking.original

        if original is None or lesson is None:
            continue

        reference("rooms", original.room_id, booking.id)
        applied_version = original.version + 1

        if original.status == "cancelled" or lesson.version < applied_version:
            errors.append(f"{booking.id}: перенос не согласован с версией занятия")

        if not any(
            change.room_id == original.room_id
            and change.starts_at == original.starts_at
            and change.ends_at == original.ends_at
            and change.version == original.version
            and change.status == original.status
            for change in lesson.changes
        ):
            errors.append(f"{booking.id}: original отсутствует в истории занятия")

        if booking.status == "approved" and lesson.version == applied_version:
            if (
                lesson.status != "moved"
                or lesson.room_id != booking.room_id
                or lesson.starts_at != booking.starts_at
                or lesson.ends_at != booking.ends_at
            ):
                errors.append(f"{booking.id}: подтверждённый перенос не применён")

            occupied = (
                active_lessons[lesson.room_id] + teacher_lessons[lesson.teacher_id]
            )

            for group in group_map[lesson.id]:
                occupied.extend(group_lessons[group])

            if any(
                other.id != lesson.id and overlap(lesson, other) for other in occupied
            ):
                errors.append(f"{booking.id}: подтверждённый перенос создаёт конфликт")

        if booking.status == "cancelled":
            if not any(
                change.cancelled_booking_id == booking.id for change in lesson.changes
            ):
                errors.append(
                    f"{booking.id}: отсутствует запись отмены в истории занятия"
                )
            if lesson.version < applied_version + 1:
                errors.append(f"{booking.id}: отмена не отражена в версии занятия")
            if lesson.version == applied_version + 1 and (
                lesson.room_id != original.room_id
                or lesson.starts_at != original.starts_at
                or lesson.ends_at != original.ends_at
                or lesson.status != original.status
            ):
                errors.append(f"{booking.id}: исходное занятие не восстановлено")

    return errors[:100]


def fingerprint(data: dict) -> str:
    encoded = json.dumps(data, sort_keys=True, ensure_ascii=False, default=str)

    return hashlib.sha256(encoded.encode()).hexdigest()


def normalized(data: dict) -> dict:
    snapshot = NativeSnapshot.model_validate_json(json.dumps(data, allow_nan=False))

    return snapshot.model_dump(mode="json", exclude_unset=True)
