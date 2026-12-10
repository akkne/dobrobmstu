import logging
from collections.abc import Callable
from datetime import datetime, timedelta
from typing import Protocol

from .messages import (
    QUESTION_PROMPT,
    Button,
    Keyboard,
    day_start,
    language_of,
    local,
    split_text,
    timetable,
    tomorrow,
)
from .portal import Language, Lesson, Portal, PortalError
from .telegram import IncomingMessage

logger = logging.getLogger(__name__)


class Messenger(Protocol):
    async def send(
        self, chat_id: int, text: str, *, prompt: bool = False, keyboard: Keyboard | None = None
    ) -> None: ...

    async def answer_callback(self, callback_id: str) -> None: ...


class Commands:
    def __init__(
        self, portal: Portal, messenger: Messenger, clock: Callable[[], datetime], web_url: str
    ) -> None:
        self.portal = portal
        self.messenger = messenger
        self.clock = clock
        self.web_url = web_url

    def menu(self, language: Language) -> Keyboard:
        return [
            [
                Button(
                    local(language, "📅 Расписание на завтра", "📅 Tomorrow"),
                    f"tomorrow:{language}",
                ),
                Button("✨ AI Copilot", f"copilot:{language}"),
            ],
            [
                Button(
                    local(language, "⚙️ Настройки уведомлений", "⚙️ Notification settings"),
                    f"{self.web_url}/notifications?lang={language}",
                    is_url=True,
                )
            ],
            [
                Button(local(language, "ℹ️ Помощь", "ℹ️ Help"), f"help:{language}"),
                Button(
                    "Русский" if language == "en" else "English",
                    f"menu:{'ru' if language == 'en' else 'en'}",
                ),
            ],
        ]

    async def reply(self, chat_id: int, text: str, language: Language) -> None:
        parts = list(split_text(text))
        for index, part in enumerate(parts):
            await self.messenger.send(
                chat_id, part, keyboard=self.menu(language) if index == len(parts) - 1 else None
            )

    @staticmethod
    def is_question(message: IncomingMessage) -> bool:
        return (
            message.callback_id is None
            and message.reply_prompt in QUESTION_PROMPT
            and not message.text.lstrip().startswith("/")
        )

    async def unavailable(self, chat_id: int, language: Language, busy: bool) -> None:
        text = (
            local(
                language,
                "Copilot занят. Повторите чуть позже.",
                "Copilot is busy. Try again shortly.",
            )
            if busy
            else local(
                language,
                "Не удалось получить данные. Повторите позже.",
                "Couldn’t load the data. Try again later.",
            )
        )
        await self.reply(chat_id, text, language)

    async def handle(self, message: IncomingMessage) -> None:
        language = language_of(message.locale)
        text = message.text.strip()
        value = ""
        if message.callback_id is not None:
            await self.messenger.answer_callback(message.callback_id)
            action, _, locale = text.partition(":")
            if action not in {"menu", "help", "tomorrow", "copilot"} or locale not in {"ru", "en"}:
                return
            language = language_of(locale)
        elif self.is_question(message):
            action, value = "question", text
            language = "en" if message.reply_prompt == QUESTION_PROMPT[1] else "ru"
        elif text and text.startswith("/"):
            raw, _, value = text.partition(" ")
            action = raw[1:].split("@", 1)[0].lower()
            value = value.strip()
            if action not in {"start", "help", "reset_password"}:
                return
        else:
            return

        try:
            await self._execute(message.chat_id, action, value, language)
        except PortalError as error:
            logger.warning("Telegram action %s failed (%d)", action, error.status)
            await self.unavailable(message.chat_id, language, error.code == "busy")

    async def _execute(self, chat: int, action: str, value: str, language: Language) -> None:
        if action == "reset_password" or (action == "start" and value == "reset_password"):
            await self._reset_password(chat, language)
            return
        if action == "start" and value:
            linked = await self.portal.redeem(value, chat, language)
            text = (
                local(
                    language,
                    "Telegram подключён к личному кабинету.",
                    "Telegram is linked to your portal account.",
                )
                if linked
                else local(
                    language,
                    "Ссылка недействительна. Создайте новую в личном кабинете.",
                    "This link is invalid. Create a new one in the portal.",
                )
            )
            await self.reply(chat, text, language)
            return
        if action in {"start", "menu", "help"}:
            text = (
                local(
                    language,
                    "Подключите этот чат в настройках уведомлений. Кнопки открывают расписание "
                    "и Copilot. Типы уведомлений и время напоминаний настраиваются в личном кабинете.",
                    "Link this chat in notification settings. Use the buttons to view your timetable "
                    "or ask Copilot. Manage notification types and reminder times in the portal.",
                )
                if action == "help"
                else local(
                    language,
                    "Учебное расписание и уведомления",
                    "Class schedules and notifications",
                )
            )
            await self.reply(chat, text, language)
            return

        identity = await self.portal.resolve(chat)
        if identity is None:
            await self.reply(
                chat,
                local(
                    language,
                    "Подключите Telegram в настройках уведомлений личного кабинета.",
                    "Link Telegram in the portal’s notification settings.",
                ),
                language,
            )
            return

        groups = await self.portal.groups(identity)
        if not groups:
            await self.reply(
                chat,
                local(
                    language,
                    "В учебном профиле нет доступной группы.",
                    "Your academic profile has no accessible group.",
                ),
                language,
            )
            return

        if action == "tomorrow":
            day = tomorrow(self.clock())
            start, end = day_start(day), day_start(day + timedelta(days=1))
            lessons: dict[str, Lesson] = {}
            for group in groups:
                for lesson in await self.portal.lessons(identity, group, start, end):
                    lessons[lesson.id] = lesson
            text = timetable(day, sorted(lessons.values(), key=lambda row: row.startsAt), language)
            await self.reply(chat, text, language)
            return

        if len(groups) != 1:
            await self.reply(
                chat,
                local(
                    language,
                    "Для Copilot в Telegram в учебном профиле нужна одна доступная группа.",
                    "Copilot in Telegram requires one accessible group in your academic profile.",
                ),
                language,
            )
            return
        if action == "copilot":
            await self.messenger.send(chat, local(language, *QUESTION_PROMPT), prompt=True)
            return
        if not value or len(value) > 2000:
            await self.reply(
                chat,
                local(
                    language,
                    "Введите вопрос длиной от 1 до 2000 символов.",
                    "Enter a question between 1 and 2,000 characters.",
                ),
                language,
            )
            return

        text = await self.portal.ask(identity, groups[0], value, language)
        current = await self.portal.resolve(chat)
        if current is not None and current.id == identity.id:
            await self.reply(chat, text, language)

    async def _reset_password(self, chat: int, language: Language) -> None:
        if not self.web_url.startswith("https://"):
            await self.reply(
                chat,
                local(
                    language,
                    "Восстановление пароля временно недоступно.",
                    "Password reset is temporarily unavailable.",
                ),
                language,
            )
            return
        challenge = await self.portal.issue_password_reset(chat)
        url = f"{self.web_url}/auth?mode=recovery&lang={language}"
        if challenge is None:
            text = local(
                language,
                "В этом чате восстановление недоступно. Оставьте заявку в ИТ-поддержку.",
                "Password reset is unavailable in this chat. Send a request to IT support.",
            )
            button = Button(
                local(language, "Оставить заявку", "Contact support"), f"{url}&support=1", True
            )
        else:
            text = local(
                language,
                "Откройте портал, чтобы задать новый пароль. Ссылка действует 10 минут.",
                "Open the portal to set a new password. The link expires in 10 minutes.",
            )
            button = Button(
                local(language, "Задать новый пароль", "Set a new password"),
                f"{url}#reset={challenge.token}",
                True,
            )
        await self.messenger.send(chat, text, keyboard=[[button]])
