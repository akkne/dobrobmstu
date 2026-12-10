from collections.abc import Iterator, Sequence
from dataclasses import dataclass
from datetime import date, datetime, time, timedelta
from zoneinfo import ZoneInfo

from .portal import Language, Lesson

MOSCOW = ZoneInfo("Europe/Moscow")
MESSAGE_LIMIT = 3800

COMMANDS = {
    "start": ("Открыть меню", "Open menu"),
    "help": ("Помощь", "Help"),
    "reset_password": ("Восстановить пароль", "Reset password"),
}
QUESTION_PROMPT = (
    "Ответьте на это сообщение вопросом о занятиях вашей группы.",
    "Reply to this message with a question about your group's classes.",
)
GROUP_PROMPT = (
    "Ответьте на это сообщение полным номером или названием группы.",
    "Reply to this message with the full group code or name.",
)


@dataclass(frozen=True)
class Button:
    text: str
    data: str
    is_url: bool = False


Keyboard = Sequence[Sequence[Button]]


def local(language: Language, ru: str, en: str) -> str:
    return en if language == "en" else ru


def language_of(locale: str) -> Language:
    return "en" if locale.lower().split("-")[0] == "en" else "ru"


def day_start(day: date) -> datetime:
    return datetime.combine(day, time.min, MOSCOW)


def lesson_line(lesson: Lesson, language: Language) -> str:
    start, end = lesson.startsAt.astimezone(MOSCOW), lesson.endsAt.astimezone(MOSCOW)
    room = lesson.room or local(language, "аудитория не указана", "room not listed")
    return f"{start:%H:%M}–{end:%H:%M}  {lesson.title} · {room}"


def split_text(text: str) -> Iterator[str]:
    while text:
        if len(text.encode("utf-16-le")) <= 2 * MESSAGE_LIMIT:
            yield text
            return
        max_chars = len(
            text.encode("utf-16-le")[: 2 * MESSAGE_LIMIT].decode("utf-16-le", errors="ignore")
        )
        cut = text.rfind("\n", 0, max_chars) if max_chars < len(text) else max_chars
        if cut <= 0:
            cut = max_chars
        yield text[:cut]
        text = text[cut:].lstrip("\n")


def timetable(day: date, lessons: list[Lesson], language: Language) -> str:
    heading = local(language, "📅 Расписание на завтра", "📅 Tomorrow’s timetable")
    date_label = day.strftime(local(language, "%d.%m.%Y", "%Y-%m-%d"))
    lines = "\n".join(lesson_line(item, language) for item in lessons)
    empty = local(language, "Занятий нет.", "No classes.")
    return f"{heading}\n{date_label} · MSK\n\n{lines or empty}"


def tomorrow(now: datetime) -> date:
    return now.astimezone(MOSCOW).date() + timedelta(days=1)
