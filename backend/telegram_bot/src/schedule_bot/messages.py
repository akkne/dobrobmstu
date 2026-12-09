from collections.abc import Sequence
from html import escape
from textwrap import wrap
from typing import Literal

from .notifications import Notice
from .preferences import Language
from .schedule import Lesson

# A margin under Telegram's 4096-character message limit.
MESSAGE_LIMIT = 3800
Button = tuple[str, str] | tuple[str, str, Literal["danger"]]
Keyboard = Sequence[Sequence[Button]]
TABLE_WIDTHS = (11, 20, 19)

COMMANDS = {
    "start": ("Начать", "Start"),
    "group": ("Выбрать группу и подписаться", "Choose a group and subscribe"),
    "tomorrow": ("Расписание на завтра", "Tomorrow's timetable"),
    "time": ("Напоминание перед первой парой", "Reminder before the first class"),
    "para": ("Напоминание перед остальными парами", "Reminder before later classes"),
    "grades": ("Подключить уведомления о баллах", "Set up module score alerts"),
    "lang": ("Язык сообщений", "Message language"),
    "help": ("Инструкция по использованию", "How to use the bot"),
}

PROMPTS = {
    "time": (
        "За сколько минут напомнить о первой паре? Введи от 0 до 180 или -1, чтобы отключить.",
        "How many minutes before the first class? Enter 0 to 180, or -1 to turn it off.",
    ),
    "para": (
        "За сколько минут напомнить об остальных парах? Введи от 0 до 180 или -1, чтобы отключить.",
        "How many minutes before later classes? Enter 0 to 180, or -1 to turn it off.",
    ),
}

HEADINGS = {
    "digest": ("📅 Расписание на завтра", "📅 Tomorrow’s timetable"),
    "first": ("🔔 Скоро начнётся учебный день", "🔔 Your first class is coming up"),
    "next": ("🔔 Скоро начнётся пара", "🔔 A class is coming up"),
}


def local(language: Language, ru: str, en: str) -> str:
    return en if language == "en" else ru


def lesson_text(lesson: Lesson, language: Language) -> str:
    missing = local(language, "не указано", "not listed")
    buildings, rooms, other = [], [], []
    for location in filter(None, map(str.strip, lesson.location.split(";"))):
        building, comma, room = location.rpartition(",")
        if comma and building.strip() and room.strip():
            buildings.append(building.strip())
            rooms.append(room.strip())
        else:
            other.append(location)
    title = f"{lesson.title} · {lesson.kind}" if lesson.kind else lesson.title
    lines = [
        f"🕒 {lesson.starts_at:%H:%M}–{lesson.ends_at:%H:%M}  {title}",
        f"{local(language, 'Аудитория', 'Room')}: {', '.join(rooms) or missing}",
        f"{local(language, 'Корпус', 'Building')}: {', '.join(dict.fromkeys(buildings)) or missing}",
        f"{local(language, 'Преподаватель', 'Teacher')}: {', '.join(lesson.teachers) or missing}",
    ]
    if other:
        lines.append(f"{local(language, 'Место', 'Location')}: {'; '.join(other)}")
    return "\n".join(lines)


def _units(text: str) -> int:
    return len(text.encode("utf-16-le")) // 2


def unsubscribe_keyboard(group: str, language: Language) -> Keyboard:
    label = local(language, f"Отписаться от {group}", f"Unsubscribe from {group}")
    return [[(label, f"unsubscribe:{group}", "danger")]]


def _border(left: str, middle: str, right: str) -> str:
    cells = ["─" * (width + 2) for width in TABLE_WIDTHS]
    return left + middle.join(cells) + right


def _table_row(values: tuple[str, str, list[str]]) -> str:
    columns = [
        wrap(values[0], width=TABLE_WIDTHS[0], break_long_words=True, break_on_hyphens=False)
        or [""],
        wrap(values[1], width=TABLE_WIDTHS[1], break_long_words=True, break_on_hyphens=False)
        or [""],
        [
            line
            for field in values[2]
            for line in (
                wrap(field, width=TABLE_WIDTHS[2], break_long_words=True, break_on_hyphens=False)
                or [""]
            )
        ],
    ]
    height = max(map(len, columns))
    rows = []
    for index in range(height):
        cells = [column[index] if index < len(column) else "" for column in columns]
        rows.append(
            "│ " + " │ ".join(cell.ljust(width) for cell, width in zip(cells, TABLE_WIDTHS)) + " │"
        )
    return "\n".join(rows)


def _table_lesson(lesson: Lesson, language: Language) -> tuple[str, str, list[str]]:
    missing = local(language, "не указано", "not listed")
    buildings, rooms, other = [], [], []
    for location in filter(None, map(str.strip, lesson.location.split(";"))):
        building, comma, room = location.rpartition(",")
        if comma and building.strip() and room.strip():
            buildings.append(building.strip())
            rooms.append(room.strip())
        else:
            other.append(location)
    kind = f" · {lesson.kind}" if lesson.kind else ""
    fields = [
        f"{local(language, 'Корпус', 'Building')}: {', '.join(dict.fromkeys(buildings)) or missing}",
        f"{local(language, 'Аудитория', 'Room')}: {', '.join(dict.fromkeys(rooms)) or missing}",
        f"{local(language, 'Преподаватель', 'Teacher')}: {', '.join(lesson.teachers) or missing}",
    ]
    if other:
        fields.append(f"{local(language, 'Место', 'Location')}: {'; '.join(other)}")
    return f"{lesson.starts_at:%H:%M}–{lesson.ends_at:%H:%M}", f"{lesson.title}{kind}", fields


def _render_digest(notice: Notice, group: str, language: Language) -> list[str]:
    heading = escape(local(language, *HEADINGS["digest"]), quote=False)
    header = f"<b>{heading}</b>\n{notice.day:%d.%m.%Y} · {escape(group, quote=False)} · MSK"
    if notice.lessons is None:
        return [
            f"{header}\n\n{escape(local(language, 'На эту дату нет данных расписания.', 'No timetable data for this date.'), quote=False)}"
        ]
    if not notice.lessons:
        return [
            f"{header}\n\n{escape(local(language, 'Занятий нет.', 'No classes.'), quote=False)}"
        ]

    labels = (
        local(language, "Время", "Time"),
        local(language, "Занятие", "Class"),
        local(language, "Информация", "Details"),
    )
    header_row = (
        "│ " + " │ ".join(label.ljust(width) for label, width in zip(labels, TABLE_WIDTHS)) + " │"
    )
    lesson_rows = [_table_row(_table_lesson(lesson, language)) for lesson in notice.lessons]

    top = _border("┌", "┬", "┐")
    separator = _border("├", "┼", "┤")
    bottom = _border("└", "┴", "┘")
    pages: list[str] = []
    page_rows: list[str] = []

    def page_text(table_rows: list[str]) -> str:
        body = [top, header_row, separator]
        for index, row in enumerate(table_rows):
            if index:
                body.append(separator)
            body.append(row)
        body.append(bottom)
        table = "\n".join(body)
        return f"{header}\n\n<pre>{escape(table, quote=False)}</pre>"

    for row in lesson_rows:
        candidate = [*page_rows, row]
        if page_rows and _units(page_text(candidate)) > MESSAGE_LIMIT:
            pages.append(page_text(page_rows))
            page_rows = [row]
        else:
            page_rows = candidate
    pages.append(page_text(page_rows))
    return pages


def render(notice: Notice, group: str, language: Language) -> list[str]:
    if notice.kind == "digest":
        return _render_digest(notice, group, language)

    header = f"{local(language, *HEADINGS[notice.kind])}\n{notice.day:%d.%m.%Y} · {group} · MSK"
    if notice.lessons is None:
        message = local(
            language, "На эту дату нет данных расписания.", "No timetable data for this date."
        )
        return [f"{header}\n\n{message}"]
    if not notice.lessons:
        message = local(language, "Занятий нет.", "No classes.")
        return [f"{header}\n\n{message}"]
    pages = []
    page = header
    for lesson in notice.lessons:
        block = lesson_text(lesson, language)
        limit = MESSAGE_LIMIT - _units(header) - 2
        if _units(block) > limit:
            block = (
                block.encode("utf-16-le")[: (limit - 1) * 2].decode("utf-16-le", errors="ignore")
                + "…"
            )
        if _units(page + "\n\n" + block) > MESSAGE_LIMIT:
            pages.append(page)
            page = header
        page += "\n\n" + block
    return [*pages, page]
