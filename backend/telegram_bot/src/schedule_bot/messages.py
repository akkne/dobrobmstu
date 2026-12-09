from .notifications import Notice
from .preferences import Language
from .schedule import Lesson

# A margin under Telegram's 4096-character message limit.
MESSAGE_LIMIT = 3800

COMMANDS = {
    "start": ("Начать", "Start"),
    "group": ("Выбрать группу и подписаться", "Choose a group and subscribe"),
    "tomorrow": ("Расписание на завтра", "Tomorrow's timetable"),
    "time": ("Напоминание перед первой парой", "Reminder before the first class"),
    "para": ("Напоминание перед остальными парами", "Reminder before later classes"),
    "grades": ("Подключить уведомления о баллах", "Set up module score alerts"),
    "lang": ("Язык сообщений", "Message language"),
    "help": ("Инструкция по использованию", "How to use the bot"),
    "stop": ("Отключить уведомления о расписании", "Stop timetable notifications"),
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


def render(notice: Notice, group: str, language: Language) -> list[str]:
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
