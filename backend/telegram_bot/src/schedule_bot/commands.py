from collections.abc import Callable
from dataclasses import replace
from datetime import datetime, time, timedelta
from hashlib import sha256
from secrets import token_urlsafe
from typing import Protocol

from .messages import PROMPTS, local, render
from .notifications import digest
from .preferences import Preferences, PreferencesStore
from .schedule import MOSCOW, ScheduleFile
from .telegram import IncomingMessage


class Messenger(Protocol):
    async def send(self, chat_id: int, text: str, *, prompt: bool = False) -> None: ...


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
        self.messenger = messenger
        self.clock = clock
        self.digest_time = digest_time

    async def handle(self, message: IncomingMessage) -> None:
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

        preferences = await self.store.get(message.chat_id)
        language = preferences.language
        if command in PROMPTS and not value:
            await self.messenger.send(
                message.chat_id, local(language, *PROMPTS[command]), prompt=True
            )
            return
        response = await self._execute(command, value, preferences)
        for text in response:
            await self.messenger.send(message.chat_id, text)

    @staticmethod
    def _reply_command(prompt: str) -> str:
        return next((name for name, variants in PROMPTS.items() if prompt in variants), "")

    async def _execute(self, command: str, value: str, prefs: Preferences) -> list[str]:
        language = prefs.language
        if command == "start":
            return [
                local(
                    language,
                    "📚 Расписание МГТУ\n\n"
                    "/group — выбрать группу и включить рассылку\n"
                    "/tomorrow — посмотреть расписание на завтра\n"
                    "/time 60 — напомнить за час до первой пары\n"
                    "/para 10 — напомнить за 10 минут до остальных пар\n"
                    "/grades — подключить уведомления о баллах\n"
                    "/lang en — English · /stop — отписаться",
                    "📚 BMSTU timetable\n\n"
                    "/group — choose a group and subscribe\n"
                    "/tomorrow — see tomorrow's timetable\n"
                    "/time 60 — remind me one hour before the first class\n"
                    "/para 10 — remind me 10 minutes before later classes\n"
                    "/grades — set up module score alerts\n"
                    "/lang ru — Русский · /stop — unsubscribe",
                )
            ]
        if command == "group":
            group = self.schedule.find(value)
            if group is None:
                return [
                    local(
                        language,
                        "Группа не найдена. Проверь код и повтори /group.",
                        "Group not found. Check the code and try /group again.",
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
                    "Вставь его в настройках проверки ЛК на своём компьютере. Отключение: /grades off.",
                    f"Your grade alert key:\n{key}\n\n"
                    "Enter it in the student cabinet checker on your computer. Turn off with /grades off.",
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
                    "Рассылка отключена. Чтобы включить её, выбери /group.",
                    "Notifications are off. Use /group to subscribe again.",
                )
            ]
        if command == "lang":
            if value == "en":
                await self.store.save(replace(prefs, language="en"))
                return ["Language set to English."]
            if value == "ru":
                await self.store.save(replace(prefs, language="ru"))
                return ["Язык переключён на русский."]
            return ["/lang ru — Русский\n/lang en — English"]
        return [
            local(language, "Команды бота доступны в /start.", "See /start for available commands.")
        ]

    async def _set_lead(self, command: str, value: str, prefs: Preferences) -> str:
        language = prefs.language
        if not value.isascii() or not value.isdecimal() or len(value) > 3 or int(value) > 180:
            return local(
                language, "Введи целое число от 0 до 180.", "Enter a whole number from 0 to 180."
            )
        minutes = int(value)
        if command == "time":
            updated = replace(prefs, first_minutes=minutes)
            lesson = local(language, "до первой пары", "before the first class")
        else:
            updated = replace(prefs, next_minutes=minutes)
            lesson = local(
                language, "до каждой пары после первой", "before each class after the first"
            )
        await self.store.save(updated)
        if not minutes:
            return local(
                language,
                "Напоминание отключено.",
                "Reminder turned off.",
            )
        return local(
            language,
            f"Напоминание за {minutes} мин. {lesson}.",
            f"Reminder {minutes} min {lesson}.",
        )
