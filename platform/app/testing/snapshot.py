import hashlib
import json
from datetime import date, datetime

REQUIRED = (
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

USER_ROLES = {"student", "teacher", "admin"}
LESSON_STATUSES = {"scheduled", "cancelled", "moved"}
LESSON_KINDS = {"lecture", "practice", "lab"}
TICKET_STATUSES = {"open", "in_progress", "resolved", "closed"}
BOOKING_STATUSES = {"pending", "approved", "rejected", "cancelled"}
BOOKING_KINDS = {"room", "transfer"}
DOCUMENT_AUDIENCES = {"all", "student", "teacher", "admin"}


def _ordered(starts: object, ends: object) -> bool:
    try:
        return datetime.fromisoformat(ends) > datetime.fromisoformat(starts)
    except (ValueError, TypeError):
        return False


def validate(data: dict) -> list[str]:
    errors: list[str] = []

    for key in REQUIRED:
        if not isinstance(data.get(key), list):
            errors.append(f"Отсутствует или некорректен раздел '{key}'")

    if errors:
        return errors

    try:
        group_ids = {g["id"] for g in data["groups"]}
        user_ids = {u["id"] for u in data["users"]}
        building_ids = {b["id"] for b in data["buildings"]}
        floor_ids = {f["id"] for f in data["floors"]}
        room_ids = {r["id"] for r in data["rooms"]}
        subject_ids = {s["id"] for s in data["subjects"]}
        week_ids = {w["id"] for w in data["weeks"]}
        lesson_ids = {x["id"] for x in data["lessons"]}
        service_ids = {s["id"] for s in data["services"]}
        document_ids = {d["id"] for d in data["documents"]}
        message_ids = {m["id"] for m in data["messages"]}
    except (KeyError, TypeError):
        return ["Каждая запись раздела должна содержать строковый 'id'"]

    for user in data["users"]:
        if user.get("role") not in USER_ROLES:
            errors.append(f"Пользователь {user.get('id')}: недопустимая роль")
        if user.get("group_id") is not None and user["group_id"] not in group_ids:
            errors.append(f"Пользователь {user.get('id')}: несуществующая группа")

    for floor in data["floors"]:
        if floor.get("building_id") not in building_ids:
            errors.append(f"Этаж {floor.get('id')}: несуществующий корпус")

    for room in data["rooms"]:
        if room.get("floor_id") not in floor_ids:
            errors.append(f"Аудитория {room.get('id')}: несуществующий этаж")

    for week in data["weeks"]:
        if week.get("parity") not in ("odd", "even"):
            errors.append(f"Неделя {week.get('id')}: недопустимая чётность")

        try:
            date.fromisoformat(week.get("start", ""))
        except ValueError:
            errors.append(f"Неделя {week.get('id')}: некорректная дата начала")

    for lesson in data["lessons"]:
        lid = lesson.get("id")

        if lesson.get("teacher_id") not in user_ids:
            errors.append(f"Занятие {lid}: несуществующий преподаватель")
        if lesson.get("room_id") not in room_ids:
            errors.append(f"Занятие {lid}: несуществующая аудитория")
        if lesson.get("week_id") not in week_ids:
            errors.append(f"Занятие {lid}: несуществующая неделя")
        if lesson.get("subject_id") not in subject_ids:
            errors.append(f"Занятие {lid}: несуществующий предмет")
        if lesson.get("status") not in LESSON_STATUSES:
            errors.append(f"Занятие {lid}: недопустимый статус")
        if lesson.get("kind") not in LESSON_KINDS:
            errors.append(f"Занятие {lid}: недопустимый тип")
        if not _ordered(lesson.get("starts_at"), lesson.get("ends_at")):
            errors.append(f"Занятие {lid}: некорректный интервал времени")

    for link in data["lesson_groups"]:
        if link.get("lesson_id") not in lesson_ids:
            errors.append("Привязка группы к занятию: несуществующее занятие")
        if link.get("group_id") not in group_ids:
            errors.append("Привязка группы к занятию: несуществующая группа")

    for ticket in data["tickets"]:
        tid = ticket.get("id")

        if ticket.get("owner_id") not in user_ids:
            errors.append(f"Обращение {tid}: несуществующий владелец")
        if ticket.get("service_id") not in service_ids:
            errors.append(f"Обращение {tid}: несуществующая служба")
        if ticket.get("room_id") is not None and ticket["room_id"] not in room_ids:
            errors.append(f"Обращение {tid}: несуществующая аудитория")
        if ticket.get("status") not in TICKET_STATUSES:
            errors.append(f"Обращение {tid}: недопустимый статус")

        history = ticket.get("history") or []

        if not history or history[-1].get("status") != ticket.get("status"):
            errors.append(f"Обращение {tid}: история статусов не согласована")

    for booking in data["bookings"]:
        bid = booking.get("id")

        if booking.get("owner_id") not in user_ids:
            errors.append(f"Заявка {bid}: несуществующий владелец")
        if booking.get("room_id") not in room_ids:
            errors.append(f"Заявка {bid}: несуществующая аудитория")
        if booking.get("kind") not in BOOKING_KINDS:
            errors.append(f"Заявка {bid}: недопустимый тип")
        if booking.get("status") not in BOOKING_STATUSES:
            errors.append(f"Заявка {bid}: недопустимый статус")
        if (booking.get("kind") == "transfer") != (
            booking.get("lesson_id") is not None
        ):
            errors.append(f"Заявка {bid}: lesson_id обязателен только для переноса")
        if booking.get("lesson_id") is not None and booking["lesson_id"] not in (
            lesson_ids
        ):
            errors.append(f"Заявка {bid}: несуществующее занятие")
        if not _ordered(booking.get("starts_at"), booking.get("ends_at")):
            errors.append(f"Заявка {bid}: некорректный интервал времени")

    for message in data["messages"]:
        mid = message.get("id")

        if message.get("sender_id") not in user_ids:
            errors.append(f"Сообщение {mid}: несуществующий отправитель")

        recipient, group = message.get("recipient_id"), message.get("group_id")

        if (recipient is None) == (group is None):
            errors.append(f"Сообщение {mid}: укажите получателя либо группу")
        if recipient is not None and recipient not in user_ids:
            errors.append(f"Сообщение {mid}: несуществующий получатель")
        if group is not None and group not in group_ids:
            errors.append(f"Сообщение {mid}: несуществующая группа")

    for receipt in data["receipts"]:
        if receipt.get("message_id") not in message_ids:
            errors.append("Отметка о прочтении: несуществующее сообщение")
        if receipt.get("user_id") not in user_ids:
            errors.append("Отметка о прочтении: несуществующий пользователь")

    for document in data["documents"]:
        if document.get("audience") not in DOCUMENT_AUDIENCES:
            errors.append(f"Документ {document.get('id')}: недопустимая аудитория")

    for version in data["document_versions"]:
        if version.get("document_id") not in document_ids:
            errors.append("Версия документа: несуществующий документ")

    return errors


def fingerprint(data: dict) -> str:
    encoded = json.dumps(data, sort_keys=True, ensure_ascii=False, default=str)

    return hashlib.sha256(encoded.encode()).hexdigest()
