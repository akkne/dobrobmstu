from collections.abc import Callable
from dataclasses import replace
from datetime import datetime, time, timedelta
from hashlib import sha256
from secrets import token_urlsafe
from typing import Protocol

from .group_catalog import (
    GroupCatalog,
    course_label,
    department_label,
    faculty_label,
)
from .messages import PROMPTS, Keyboard, local, render, unsubscribe_keyboard
from .notifications import digest
from .preferences import Language, Preferences, PreferencesStore
from .schedule import MOSCOW, ScheduleFile
from .telegram import IncomingMessage


class Messenger(Protocol):
    async def send(
        self,
        chat_id: int,
        text: str,
        *,
        prompt: bool = False,
        keyboard: Keyboard | None = None,
        parse_mode: str | None = None,
    ) -> None: ...

    async def edit(self, chat_id: int, message_id: int, text: str, keyboard: Keyboard) -> None: ...

    async def answer_callback(self, callback_id: str) -> None: ...


class Commands:
    def __init__(
        self,
        store: PreferencesStore,
        schedule: ScheduleFile,
        messenger: Messenger,
        clock: Callable[[], datetime],
        digest_time: time,
    ) -> None:
        self.store = store
        self.schedule = schedule
        self.catalog = GroupCatalog(schedule)
        self._catalog_groups = schedule.groups
        self.messenger = messenger
        self.clock = clock
        self.digest_time = digest_time

    async def handle(self, message: IncomingMessage) -> None:
        if self.schedule.groups is not self._catalog_groups:
            self.catalog = GroupCatalog(self.schedule)
            self._catalog_groups = self.schedule.groups
        preferences = await self.store.get(message.chat_id)
        if message.callback_id:
            await self.messenger.answer_callback(message.callback_id)
            await self._handle_callback(message, preferences)
            return

        text = message.text.strip()
        if text == "/":
            return
        if text.startswith("/"):
            command, *args = text[1:].split(maxsplit=1)
            command = command.split("@", 1)[0].lower()
            value = args[0].strip() if args else ""
        elif text and (command := self._reply_command(message.reply_prompt)):
            value = text
        else:
            return

        language = preferences.language
        if command == "start" and value:
            linked = await self.store.redeem(value, message.chat_id)
            confirmation = (
                local(
                    language,
                    "Telegram подключён к личному кабинету.",
                    "Telegram is linked to your portal account.",
                )
                if linked
                else local(
                    language,
                    "Ссылка недействительна или чат уже связан. Проверь привязку в кабинете.",
                    "Link expired, used, or chat already linked. Check your portal settings.",
                )
            )
            await self.messenger.send(message.chat_id, confirmation)
            return
        if command in {"time", "para"} and await self.store.has_portal(message.chat_id):
            await self.messenger.send(
                message.chat_id,
                local(
                    language,
                    "Измени время в настройках уведомлений личного кабинета.",
                    "Change the reminder time in your portal notification settings.",
                ),
            )
            return
        if command == "start":
            await self.messenger.send(
                message.chat_id,
                "Выберите язык / Choose your language:",
                keyboard=self._language_keyboard(),
            )
            return
        if command == "help":
            await self.messenger.send(message.chat_id, self._help_text(language))
            return
        if command == "group" and not value:
            await self._show_faculties(message.chat_id, language)
            return
        if command == "lang" and not value:
            await self.messenger.send(
                message.chat_id,
                local(language, "Выбери язык сообщений:", "Choose the message language:"),
                keyboard=self._language_keyboard(),
            )
            return
        if command in PROMPTS and not value:
            await self.messenger.send(
                message.chat_id, local(language, *PROMPTS[command]), prompt=True
            )
            return
        response = await self._execute(command, value, preferences)
        schedule_group = (
            self.schedule.find(preferences.group or "") if command == "tomorrow" else None
        )
        for index, reply in enumerate(response):
            if schedule_group is not None:
                keyboard = (
                    unsubscribe_keyboard(schedule_group.name, language)
                    if index == len(response) - 1
                    else None
                )
                await self.messenger.send(
                    message.chat_id, reply, keyboard=keyboard, parse_mode="HTML"
                )
            else:
                await self.messenger.send(message.chat_id, reply)

    @staticmethod
    def _reply_command(prompt: str) -> str:
        return next((name for name, variants in PROMPTS.items() if prompt in variants), "")

    @staticmethod
    def _language_keyboard() -> Keyboard:
        return [[("Русский", "language:ru"), ("English", "language:en")]]

    @staticmethod
    def _help_text(language: Language) -> str:
        return local(
            language,
            "📚 Как пользоваться ботом\n\n"
            "1. /group — выбери факультет, кафедру, курс и группу кнопками. После выбора "
            "бот подпишет тебя на расписание.\n\n"
            "2. /tomorrow — получить расписание на завтра сразу. Бот также присылает его "
            "каждый день в 20:00 МСК.\n\n"
            "3. /time 45 — напоминать за 45 минут до первой пары. Допустимо от 0 до 180 минут; "
            "/time 0 отправит напоминание в момент начала, /time -1 отключит его.\n\n"
            "4. /para 10 — напоминать за 10 минут до каждой пары после первой. Допустимо от 0 до 180 минут; "
            "/para 0 отправит напоминание в момент начала, /para -1 отключит этот тип.\n\n"
            "5. Переносы, отмены и смена аудитории приходят автоматически, когда обновляется расписание.\n\n"
            "6. /grades — подключить уведомления об изменении модульных баллов. Нужен отдельный "
            "проверяющий процесс на компьютере с входом в ЛК МГТУ. /grades off отзывает ключ.\n\n"
            "/lang — выбрать язык.\n\n"
            "Под расписанием есть красная кнопка «Отписаться», чтобы отключить рассылку. "
            "Чтобы включить её снова, отправь /group.",
            "📚 How to use the bot\n\n"
            "1. /group — choose your faculty, department, course and group with the buttons. "
            "The bot then subscribes you to the timetable.\n\n"
            "2. /tomorrow — get tomorrow's timetable. The bot also sends it every day at 20:00 "
            "Moscow time.\n\n"
            "3. /time 45 — get a reminder 45 minutes before the first class. Enter 0 to 180 minutes; "
            "/time 0 reminds you at the start, and /time -1 turns this reminder off.\n\n"
            "4. /para 10 — get a reminder 10 minutes before each class after the first. Enter 0 to 180 minutes; "
            "/para 0 reminds you at the start, and /para -1 turns this reminder type off.\n\n"
            "5. Rescheduled, cancelled and room-changed classes are reported automatically when the timetable updates.\n\n"
            "6. /grades — connect module score change alerts. A separate checker must run on a computer "
            "where you sign in to the BMSTU student cabinet. /grades off revokes the key.\n\n"
            "/lang — choose the message language.\n\n"
            "Tap the red Unsubscribe button below a timetable to turn off messages. "
            "Send /group to subscribe again.",
        )

    async def _show_faculties(self, chat_id: int, language: Language) -> None:
        faculties = self.catalog.faculties()
        if not faculties:
            await self.messenger.send(
                chat_id,
                local(
                    language,
                    "Расписание групп пока не загружено.",
                    "The group timetable is not available yet.",
                ),
            )
            return
        keyboard = [
            [(faculty_label(code, language), f"group:faculty:{code}")] for code in faculties
        ]
        await self.messenger.send(
            chat_id,
            local(language, "Выбери факультет:", "Choose a faculty:"),
            keyboard=keyboard,
        )

    async def _edit_group_menu(
        self,
        message: IncomingMessage,
        language: Language,
        text: str,
        keyboard: Keyboard,
    ) -> None:
        if message.message_id is None:
            await self.messenger.send(message.chat_id, text, keyboard=keyboard)
            return
        await self.messenger.edit(message.chat_id, message.message_id, text, keyboard)

    async def _handle_callback(self, message: IncomingMessage, prefs: Preferences) -> None:
        data = message.text
        language = prefs.language
        if data.startswith("unsubscribe:"):
            group = data.removeprefix("unsubscribe:")
            if prefs.group == group:
                await self.store.save(replace(prefs, group=None))
                text = local(
                    language,
                    f"🔕 Рассылка расписания для {group} отключена. Чтобы включить её снова, отправь /group.",
                    f"🔕 Timetable messages for {group} are off. Send /group to subscribe again.",
                )
            else:
                text = local(
                    language,
                    "Эта кнопка относится к прежней группе. Текущая подписка не изменена.",
                    "This button belongs to an earlier group. Your current subscription is unchanged.",
                )
            if message.message_id is not None:
                await self.messenger.edit(message.chat_id, message.message_id, text, [])
            else:
                await self.messenger.send(message.chat_id, text)
            return

        if data in {"language:ru", "language:en"}:
            selected_language: Language = "en" if data == "language:en" else "ru"
            await self.store.save(replace(prefs, language=selected_language))
            if message.message_id is not None:
                await self.messenger.edit(
                    message.chat_id,
                    message.message_id,
                    self._help_text(selected_language),
                    [],
                )
            else:
                await self.messenger.send(message.chat_id, self._help_text(selected_language))
            return

        parts = data.split(":")
        if len(parts) == 2 and parts == ["group", "faculties"]:
            keyboard = [
                [(faculty_label(code, language), f"group:faculty:{code}")]
                for code in self.catalog.faculties()
            ]
            await self._edit_group_menu(
                message,
                language,
                local(language, "Выбери факультет:", "Choose a faculty:"),
                keyboard,
            )
            return
        if len(parts) == 3 and parts[0:2] == ["group", "faculty"]:
            faculty = parts[2]
            departments = self.catalog.departments(faculty)
            keyboard = [
                [(department_label(code, language), f"group:department:{faculty}:{code}")]
                for code in departments
            ]
            keyboard.append(
                [(local(language, "← К факультетам", "← Faculties"), "group:faculties")]
            )
            await self._edit_group_menu(
                message,
                language,
                local(
                    language,
                    f"Факультет {faculty}. Выбери кафедру:",
                    f"Faculty {faculty}. Choose a department:",
                ),
                keyboard,
            )
            return
        if len(parts) == 4 and parts[0:2] == ["group", "department"]:
            faculty, department = parts[2:]
            courses = self.catalog.courses(faculty, department)
            keyboard = [
                [(course_label(code, language), f"group:course:{faculty}:{department}:{code}")]
                for code in courses
            ]
            keyboard.append(
                [
                    (
                        local(language, "← К кафедрам", "← Departments"),
                        f"group:faculty:{faculty}",
                    )
                ]
            )
            await self._edit_group_menu(
                message,
                language,
                local(
                    language,
                    f"{department_label(department, 'ru')}. Выбери курс:",
                    f"{department_label(department, 'en')}. Choose a course:",
                ),
                keyboard,
            )
            return
        if len(parts) == 5 and parts[0:2] == ["group", "course"]:
            faculty, department, course = parts[2:]
            groups = self.catalog.groups_for(faculty, department, course)
            keyboard = [
                [(item.group.name, f"group:select:{self.catalog.group_id(item.group)}")]
                for item in groups
            ]
            keyboard.append(
                [
                    (
                        local(language, "← К курсам", "← Courses"),
                        f"group:department:{faculty}:{department}",
                    )
                ]
            )
            await self._edit_group_menu(
                message,
                language,
                local(
                    language,
                    f"Факультет {faculty} · {department_label(department, 'ru')} · курс {course}. Выбери группу:",
                    f"Faculty {faculty} · {department_label(department, 'en')} · course {course}. Choose a group:",
                ),
                keyboard,
            )
            return
        if len(parts) == 3 and parts[0:2] == ["group", "select"]:
            item = self.catalog.by_id(parts[2])
            if item is not None and self.schedule.find(item.group.name) is not None:
                await self.store.save(replace(prefs, group=item.group.name))
                text = local(
                    language,
                    f"✅ Группа {item.group.name} выбрана. Подписка на расписание включена.\n\n"
                    "Завтра расписание придёт в 20:00 МСК. Проверить его сейчас: /tomorrow.\n"
                    "Все команды и настройки: /help.",
                    f"✅ Group {item.group.name} selected. Timetable subscription is on.\n\n"
                    "Tomorrow's timetable arrives at 20:00 Moscow time. View it now: /tomorrow.\n"
                    "Commands and settings: /help.",
                )
                await self._edit_group_menu(message, language, text, [])
                return
        await self._edit_group_menu(
            message,
            language,
            local(
                language,
                "Этот вариант уже недоступен. Начни выбор заново командой /group.",
                "That option is no longer available. Start again with /group.",
            ),
            [],
        )

    async def _execute(self, command: str, value: str, prefs: Preferences) -> list[str]:
        language = prefs.language
        if command == "group":
            group = self.schedule.find(value)
            if group is None:
                return [
                    local(
                        language,
                        "Группа не найдена. Проверь код или отправь /group, чтобы выбрать её кнопками.",
                        "Group not found. Check the code or send /group to choose it with buttons.",
                    )
                ]
            await self.store.save(replace(prefs, group=group.name))
            return [
                local(
                    language,
                    f"Группа {group.name} подключена. Расписание на завтра — в {self.digest_time:%H:%M} МСК. "
                    "Посмотреть сейчас: /tomorrow.",
                    f"Subscribed to {group.name}. The next day's timetable arrives at "
                    f"{self.digest_time:%H:%M} MSK. View now with /tomorrow.",
                )
            ]
        if command == "grades":
            if value.lower() == "off":
                await self.store.set_grades_link(prefs.chat_id, None)
                return [
                    local(language, "Уведомления о баллах отключены.", "Grade alerts turned off.")
                ]
            key = token_urlsafe(32)
            await self.store.set_grades_link(prefs.chat_id, sha256(key.encode()).hexdigest())
            return [
                local(
                    language,
                    f"Ключ для подключения уведомлений о баллах:\n{key}\n\n"
                    "Вставь его в настройки проверки ЛК на своём компьютере. Подробные шаги: /help. "
                    "Отключение: /grades off.",
                    f"Your grade alert key:\n{key}\n\n"
                    "Enter it in the student cabinet checker on your computer. See /help for setup steps. "
                    "Turn off with /grades off.",
                )
            ]
        if command == "tomorrow":
            group = self.schedule.find(prefs.group) if prefs.group else None
            if group is None:
                return [
                    local(
                        language,
                        "Сначала выбери группу командой /group.",
                        "Choose a group first with /group.",
                    )
                ]
            day = self.clock().astimezone(MOSCOW).date() + timedelta(days=1)
            return render(digest(group, day, self.digest_time), group.name, language)
        if command in {"time", "para"}:
            return [await self._set_lead(command, value, prefs)]
        if command == "stop":
            await self.store.save(replace(prefs, group=None))
            return [
                local(
                    language,
                    "Рассылка расписания отключена. Чтобы снова получать сообщения, выбери /group.",
                    "Timetable messages are off. Use /group to subscribe again.",
                )
            ]
        if command == "lang":
            if value == "en":
                updated_language: Language = "en"
            elif value == "ru":
                updated_language = "ru"
            else:
                return ["/lang ru — Русский\n/lang en — English"]
            await self.store.save(replace(prefs, language=updated_language))
            return [
                local(updated_language, "Язык переключён на русский.", "Language set to English.")
            ]
        return [
            local(language, "Команды бота доступны в /help.", "See /help for available commands.")
        ]

    async def _set_lead(self, command: str, value: str, prefs: Preferences) -> str:
        language = prefs.language
        if value == "-1":
            minutes = -1
        elif value.isascii() and value.isdecimal() and len(value) <= 3 and int(value) <= 180:
            minutes = int(value)
        else:
            return local(
                language,
                "Введи целое число от 0 до 180 или -1, чтобы отключить напоминание.",
                "Enter a whole number from 0 to 180, or -1 to turn the reminder off.",
            )
        if command == "time":
            updated = replace(prefs, first_minutes=minutes)
            lesson = local(language, "перед первой парой", "before the first class")
        else:
            updated = replace(prefs, next_minutes=minutes)
            lesson = local(
                language,
                "перед каждой парой после первой",
                "before each class after the first",
            )
        await self.store.save(updated)
        if minutes == -1:
            return local(language, "Напоминание отключено.", "Reminder turned off.")
        if minutes == 0:
            return local(
                language,
                f"Напоминание в момент начала: {lesson}.",
                f"Reminder at the start: {lesson}.",
            )
        return local(
            language,
            f"Напоминание за {minutes} мин. {lesson}.",
            f"Reminder {minutes} min {lesson}.",
        )
