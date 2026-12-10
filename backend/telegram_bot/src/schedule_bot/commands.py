import logging
from collections.abc import Callable
from datetime import datetime, timedelta
from typing import Protocol
from urllib.parse import urlencode

from .messages import (
    GROUP_PROMPT,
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
from .portal import Identity, Language, Lesson, Portal, PortalError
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
            [Button(local(language, "Группа расписания", "Timetable group"), f"group:{language}")],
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
            [
                Button(
                    local(language, "Восстановить пароль", "Reset password"),
                    f"reset_password:{language}",
                )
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
            if action not in {
                "menu",
                "help",
                "tomorrow",
                "copilot",
                "group",
                "find-group",
                "continue",
                "language",
                "reset_password",
            } or locale not in {"ru", "en"}:
                return
            language = language_of(locale)
        elif self.is_question(message):
            action, value = "question", text
            language = "en" if message.reply_prompt == QUESTION_PROMPT[1] else "ru"
        elif message.reply_prompt in GROUP_PROMPT and not text.startswith("/"):
            action, value = "select-group", text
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

    async def connect(self, chat: int, language: Language, invalid: bool) -> None:
        target = urlencode({"returnTo": f"/notifications?lang={language}"})
        url = f"{self.web_url}/auth?mode=signin&lang={language}#{target}"
        text = local(
            language,
            "Войдите в личный кабинет и нажмите «Подключить Telegram» в уведомлениях.",
            "Sign in to the portal and select “Connect Telegram” in Notifications.",
        )
        if invalid:
            text = local(language, "Ссылка недействительна.", "This link is invalid.") + f"\n{text}"
        await self.messenger.send(
            chat,
            text,
            keyboard=[
                [
                    Button(
                        local(language, "Войти в личный кабинет", "Sign in to the portal"),
                        url,
                        is_url=True,
                    )
                ]
            ],
        )

    async def default_group(self, identity: Identity) -> str | None:
        if identity.scheduleGroupId is not None:
            return identity.scheduleGroupId
        groups = await self.portal.groups(identity)
        return groups[0] if groups else None

    async def show_group(self, identity: Identity) -> None:
        language = identity.language
        group_id = await self.default_group(identity)
        keyboard = []
        if group_id is not None:
            matches = await self.portal.schedule_groups(identity, group_id)
            name = next((group.name for group in matches if group.id == group_id), group_id)
            text = local(language, "Выбрана группа", "Selected group") + f"\n{name}"
            keyboard.append(
                [Button(local(language, "Продолжить", "Continue"), f"continue:{language}")]
            )
        else:
            text = local(
                language, "Выберите группу для расписания.", "Choose a group for the timetable."
            )
        keyboard.append(
            [
                Button(
                    local(
                        language,
                        "Выбрать другую группу" if group_id else "Выбрать группу",
                        "Choose another group" if group_id else "Choose group",
                    ),
                    f"find-group:{language}",
                )
            ]
        )
        await self.messenger.send(identity.chatId, text, keyboard=keyboard)

    async def select_group(self, identity: Identity, query: str) -> None:
        matches = (
            await self.portal.schedule_groups(identity, query) if 0 < len(query) <= 200 else []
        )
        exact = next((group for group in matches if group.id.casefold() == query.casefold()), None)
        if exact is None and len(matches) == 1:
            exact = matches[0]
        if exact is not None:
            await self.show_group(await self.portal.preference(identity, "group", exact.id))
            return

        language = identity.language
        if matches:
            codes = "\n".join(group.id for group in matches)
            await self.messenger.send(
                identity.chatId,
                local(
                    language,
                    "Найдено несколько групп. Укажите код.",
                    "More than one group found. Enter its code.",
                )
                + f"\n{codes}",
            )
        else:
            await self.messenger.send(
                identity.chatId, local(language, "Группа не найдена.", "Group not found.")
            )
        await self.messenger.send(identity.chatId, local(language, *GROUP_PROMPT), prompt=True)

    async def _execute(self, chat: int, action: str, value: str, language: Language) -> None:
        if action == "reset_password" or (action == "start" and value == "reset_password"):
            await self._reset_password(chat, language)
            return
        invalid_link = (
            action == "start"
            and bool(value)
            and not await self.portal.redeem(value, chat, language)
        )
        identity = await self.portal.resolve(chat)
        if identity is None:
            await self.connect(chat, language, invalid_link)
            return
        if action in {"language", "menu"}:
            identity = await self.portal.preference(identity, "language", language)
        language = identity.language
        if identity.setupStep == "language":
            await self.messenger.send(
                chat,
                "Выберите язык / Choose your language",
                keyboard=[[Button("Русский", "language:ru"), Button("English", "language:en")]],
            )
            return
        if action == "find-group":
            await self.messenger.send(chat, local(language, *GROUP_PROMPT), prompt=True)
            return
        if action == "select-group":
            await self.select_group(identity, value)
            return
        if action == "continue" and identity.setupStep == "group":
            group_id = await self.default_group(identity)
            if group_id is not None:
                identity = await self.portal.preference(identity, "continue", group_id)
        if action == "group" or identity.setupStep == "group":
            await self.show_group(identity)
            return
        if action in {"start", "menu", "language", "continue", "help"}:
            text = local(
                language, "Учебное расписание и уведомления", "Class schedules and notifications"
            )
            if action == "help":
                text = local(
                    language,
                    "В боте доступны расписание и Copilot. Типы уведомлений и время напоминаний настраиваются в личном кабинете.",
                    "Use the bot to view timetables or ask Copilot. Manage notification types and reminder times in the portal.",
                )
            await self.reply(chat, text, language)
            return

        groups = await self.portal.groups(identity)
        selected = identity.scheduleGroupId
        if action == "tomorrow" and (groups or selected is not None):
            day = tomorrow(self.clock())
            start, end = day_start(day), day_start(day + timedelta(days=1))
            lessons: dict[str, Lesson] = {}
            if selected is not None and selected not in groups:
                lessons = {
                    lesson.id: lesson
                    for lesson in await self.portal.group_timetable(identity, selected, start, end)
                }
            else:
                for group in [selected] if selected is not None else groups:
                    for lesson in await self.portal.lessons(identity, group, start, end):
                        lessons[lesson.id] = lesson
            text = timetable(day, sorted(lessons.values(), key=lambda row: row.startsAt), language)
            await self.reply(chat, text, language)
            return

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
