from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from datetime import datetime
from uuid import UUID

import aiohttp
import pytest
from aiohttp import web

from schedule_bot.commands import Commands
from schedule_bot.delivery import Job, deliver
from schedule_bot.events import Events
from schedule_bot.lesson_changes import LessonChange, relay_change
from schedule_bot.messages import MOSCOW
from schedule_bot.portal import Portal
from schedule_bot.telegram import Telegram

CHAT = 123456
ACCOUNT = UUID("ca8f924a-bb84-432a-ad5e-dfa61607e344")
LINK = UUID("fc5fb2bb-6c8f-4225-b0da-2efc46119419")
TOKEN = "fixture-only"
KEY = "fixture-only-service-key"
RESET = "01ab" * 16
NOW = datetime(2026, 12, 10, 10, tzinfo=MOSCOW)


class Fixture:
    def __init__(self) -> None:
        self.calls: list[str] = []
        self.sent: list[dict] = []
        self.updates: list[dict] = []
        self.commands: list[dict] = []
        self.groups: list[str] = ["physics"]
        self.linked = False
        self.language = "en"
        self.setup_step = None
        self.selected_group = None
        self.changed = False

    async def upstream(self, request: web.Request) -> web.Response:
        path = request.path.rsplit("/", 1)[-1]
        self.calls.append(path)
        key = (
            f"Bearer {KEY}"
            if path in {"redeem", "resolve", "recipients", "preferences", "password-reset"}
            else f"Telegram {TOKEN}"
        )
        assert request.headers["Authorization"] == key
        if path == "recipients":
            return web.json_response([str(ACCOUNT)])
        if path == "redeem":
            assert await request.json() == {"token": "ticket", "chatId": CHAT, "language": "en"}
            if self.linked:
                return web.Response(status=404)
            self.linked = True
            self.setup_step = "language"
            return web.Response(status=204)
        if path == "password-reset":
            assert await request.json() == {"chatId": CHAT}
            return web.json_response({"token": RESET}) if self.linked else web.Response(status=404)
        if path in {"resolve", "preferences"}:
            if path == "resolve":
                assert request.query in ({"chatId": str(CHAT)}, {"userId": str(ACCOUNT)})
            else:
                body = await request.json()
                assert body["chatId"] == CHAT and body["linkId"] == str(LINK)
                action, value = body["action"], body["value"]
                if action == "language":
                    self.language = value
                    if self.setup_step == "language":
                        self.setup_step = "group"
                elif action == "group":
                    self.selected_group = value
                else:
                    assert action == "continue" and self.setup_step == "group"
                    self.selected_group = self.selected_group or value
                    self.setup_step = None
            if not self.linked:
                return web.Response(status=404)
            return web.json_response(
                {
                    "id": str(ACCOUNT),
                    "role": "student",
                    "chatId": CHAT,
                    "linkId": str(LINK),
                    "language": self.language,
                    "setupStep": self.setup_step,
                    "scheduleGroupId": self.selected_group,
                    "accessToken": TOKEN,
                }
            )
        if path == "2":
            assert request.path == "/internal/v1/telegram/lessons/l1/changes/2"
            return web.json_response(not self.changed)
        if path == "groups":
            return web.json_response({"userId": str(ACCOUNT), "groups": self.groups})
        if path == "schedule-groups":
            catalog = {"physics": "Physics", "math": "Mathematics"}
            query = request.query["query"].casefold()
            return web.json_response(
                [
                    {"id": code, "name": label}
                    for code, label in catalog.items()
                    if query in {code, label.casefold()}
                ]
            )
        if path == "questions":
            assert request.headers["Accept-Language"] in {"ru", "en"}
            assert await request.json() == {"groupId": "physics", "question": "Next class?"}
            return web.json_response({"text": "Quantum mechanics in 124"})
        other = request.path == "/internal/v1/telegram/schedule-groups/math/schedule"
        assert other or request.path == "/internal/v1/telegram/groups/physics/schedule"
        return web.json_response(
            {
                "items": [
                    {
                        "id": "l1",
                        "title": "Algebra" if other else "Quantum mechanics",
                        "startsAt": "2026-12-11T12:05:00+03:00",
                        "endsAt": "2026-12-11T13:05:00+03:00",
                        "room": "124",
                    }
                ]
                if not self.changed
                else []
            }
        )

    async def bot_api(self, request: web.Request) -> web.Response:
        method = request.match_info["method"]
        data = await request.json()
        result = True
        if method == "getMe":
            result = {"id": 123}
        elif method == "getUpdates":
            result = self.updates
        elif method == "setMyCommands":
            self.commands.append(data)
        elif method == "sendMessage":
            self.sent.append(data)
        else:
            assert method == "answerCallbackQuery"
        return web.json_response({"ok": True, "result": result})


@asynccontextmanager
async def setup(fixture: Fixture, unused_port: int) -> AsyncIterator[tuple[Telegram, Portal]]:
    app = web.Application()
    app.router.add_route("*", "/internal/v1/telegram/{path:.*}", fixture.upstream)
    app.router.add_post("/bot123:fixture/{method}", fixture.bot_api)
    runner = web.AppRunner(app)
    await runner.setup()
    try:
        await web.TCPSite(runner, "127.0.0.1", unused_port).start()
        origin = f"http://127.0.0.1:{unused_port}"
        async with aiohttp.ClientSession() as session:
            telegram = Telegram(session, "123:fixture", origin)
            await telegram.configure()
            yield telegram, Portal(session, origin, origin, origin, KEY, origin, origin)
    finally:
        await runner.cleanup()


@pytest.mark.parametrize(
    ("language", "schedule"), [("ru", "Расписание на завтра"), ("en", "Tomorrow’s timetable")]
)
async def test_inline_timetable_and_copilot_validate_identity_and_use_current_group(
    unused_tcp_port, language, schedule
):
    fixture = Fixture()
    chat = {"type": "private", "id": CHAT}
    sender = {"id": CHAT, "language_code": "en"}

    def message(text, **extra):
        return {"message": {"chat": chat, "from": sender, "text": text, **extra}}

    def callback(button):
        return {
            "callback_query": {
                "message": {"chat": chat},
                "from": sender,
                "id": "c1",
                "data": button,
            }
        }

    async with setup(fixture, unused_tcp_port) as (telegram, portal):
        commands = Commands(portal, telegram, lambda: NOW, "https://portal.example.test")

        async def run(update):
            fixture.updates = [dict(update_id=1, **update)]
            for _, incoming in await telegram.poll(0):
                if incoming is not None:
                    await commands.handle(incoming)

        assert [[cmd["command"] for cmd in item["commands"]] for item in fixture.commands] == [
            ["start", "help", "reset_password"]
        ] * 3

        await run(message("/start"))
        assert fixture.calls == ["resolve"]
        connect = fixture.sent[-1]["reply_markup"]["inline_keyboard"]
        assert connect == [
            [
                {
                    "text": "Sign in to the portal",
                    "url": "https://portal.example.test/auth?mode=signin&lang=en#returnTo=%2Fnotifications%3Flang%3Den",
                }
            ]
        ]
        await run(message("/start ticket"))
        assert fixture.linked
        assert fixture.sent[-1]["text"] == "Выберите язык / Choose your language"
        await run(callback(f"language:{language}"))
        assert "Physics" in fixture.sent[-1]["text"]
        group_keyboard = fixture.sent[-1]["reply_markup"]["inline_keyboard"]
        assert group_keyboard[0][0]["text"] == ("Продолжить" if language == "ru" else "Continue")
        await run(callback(f"continue:{language}"))
        assert fixture.selected_group == "physics" and fixture.setup_step is None
        keyboard = fixture.sent[-1]["reply_markup"]["inline_keyboard"]
        assert keyboard[0][1] == {"text": "✨ AI Copilot", "callback_data": f"copilot:{language}"}
        assert keyboard[2][0]["url"] == f"https://portal.example.test/notifications?lang={language}"
        assert keyboard[-1][0]["callback_data"] == f"reset_password:{language}"

        await run(callback(f"tomorrow:{language}"))
        assert fixture.calls[-3:] == ["resolve", "groups", "schedule"]
        assert (
            schedule in fixture.sent[-1]["text"] and "Quantum mechanics" in fixture.sent[-1]["text"]
        )
        await run(callback(f"group:{language}"))
        await run(callback(f"find-group:{language}"))
        group_prompt = fixture.sent[-1]["text"]
        await run(
            message("Mathematics", reply_to_message={"from": {"id": 123}, "text": group_prompt})
        )
        assert "Mathematics" in fixture.sent[-1]["text"]
        await run(callback(f"continue:{language}"))
        assert fixture.selected_group == "math" and fixture.groups == ["physics"]

        commands = Commands(portal, telegram, lambda: NOW, "https://portal.example.test")
        await run(message("/start ticket"))
        assert f"tomorrow:{language}" in str(fixture.sent[-1]["reply_markup"])
        await run(callback(f"tomorrow:{language}"))
        assert schedule in fixture.sent[-1]["text"] and "Algebra" in fixture.sent[-1]["text"]
        assert "Quantum mechanics" not in fixture.sent[-1]["text"]
        await run(callback(f"copilot:{language}"))
        assert fixture.sent[-1]["reply_markup"] == {"force_reply": True}
        prompt = fixture.sent[-1]["text"]

        await run(message("Next class?", reply_to_message={"from": {"id": 456}, "text": prompt}))
        assert fixture.sent[-1]["text"] == prompt
        await run(message("Next class?", reply_to_message={"from": {"id": 123}, "text": prompt}))
        assert fixture.calls[-4:] == ["resolve", "groups", "questions", "resolve"]
        assert fixture.sent[-1]["text"] == "Quantum mechanics in 124"

        before = len(fixture.calls)
        for command in [
            "/group",
            "/group physics",
            "/time 45",
            "/para 10",
            "/grades",
            "/grades off",
        ]:
            await run(message(command))
        assert len(fixture.calls) == before

        fixture.groups = ["physics", "math"]
        await run(message("Next class?", reply_to_message={"from": {"id": 123}, "text": prompt}))
        assert fixture.calls[-2:] == ["resolve", "groups"]
        assert fixture.sent[-1]["text"] != "Quantum mechanics in 124"


@pytest.mark.parametrize(
    ("language", "command"), [("ru", "/start reset_password"), ("en", "/reset_password")]
)
async def test_password_reset_uses_only_private_chat_and_offers_support_for_unlinked(
    unused_tcp_port, language, command
):
    fixture = Fixture()
    async with setup(fixture, unused_tcp_port) as (telegram, portal):
        commands = Commands(portal, telegram, lambda: NOW, "https://portal.example.test")

        async def run(chat_type):
            fixture.updates = [
                {
                    "update_id": 1,
                    "message": {
                        "chat": {"type": chat_type, "id": CHAT},
                        "from": {"id": CHAT, "language_code": language},
                        "text": command,
                    },
                }
            ]
            for _, incoming in await telegram.poll(0):
                if incoming is not None:
                    await commands.handle(incoming)

        await run("group")
        assert fixture.calls == []
        await run("private")
        first = fixture.sent[-1]
        base = f"https://portal.example.test/auth?mode=recovery&lang={language}"
        assert first["reply_markup"]["inline_keyboard"][0][0]["url"] == base + "&support=1"
        fixture.linked = True
        await run("private")
        last = fixture.sent[-1]
        assert last["chat_id"] == CHAT and last["protect_content"] is True
        assert last["reply_markup"]["inline_keyboard"][0][0]["url"] == base + f"#reset={RESET}"
        assert RESET not in last["text"]
        assert fixture.calls == ["password-reset", "password-reset"]


async def test_delivery_recognizes_revocation_and_rereads_scheduled_lesson(unused_tcp_port):
    fixture = Fixture()
    job = Job.model_validate(
        {
            "id": str(ACCOUNT),
            "attempt": str(ACCOUNT),
            "recipientId": str(ACCOUNT),
            "text": "Outdated room",
            "type": "classStart",
            "group": "physics",
            "sourceRef": "planner:lesson:l1",
            "scheduledAt": "2026-12-11T12:05:00+03:00",
            "expiresAt": "2026-12-11T12:06:00+03:00",
        }
    )
    async with setup(fixture, unused_tcp_port) as (telegram, portal):
        assert await deliver(job, portal, telegram, lambda: NOW) == ("unlinked", 0)
        fixture.linked = True
        assert await deliver(job, portal, telegram, lambda: NOW) == ("sent", 0)
        assert fixture.sent[0]["text"] == "🔔 12:05–13:05  Quantum mechanics · 124"
        fixture.changed = True
        assert await deliver(job, portal, telegram, lambda: NOW) == ("obsolete", 0)
        assert len(fixture.sent) == 1


async def test_schedule_change_requires_access_to_latest_version(unused_tcp_port):
    import json

    class Producer:
        def __init__(self):
            self.events = []

        async def send_and_wait(self, topic, *, key, value):
            assert topic == "notifications.events.v1"
            self.events.append(json.loads(value))

    fixture = Fixture()
    fixture.linked = True
    change = LessonChange.model_validate(
        {
            "eventId": str(ACCOUNT),
            "type": "LessonRescheduled",
            "schemaVersion": 1,
            "source": "scheduling",
            "entityType": "lesson",
            "entityId": "l1",
            "entityVersion": 2,
            "data": {
                "groupIds": ["physics"],
                "startsAt": "2026-12-11T12:05:00+03:00",
                "previousStartsAt": "2026-12-11T10:05:00+03:00",
            },
        }
    )
    producer = Producer()
    async with setup(fixture, unused_tcp_port) as (telegram, portal):
        await relay_change(change, portal, Events(producer), NOW)
        assert len(producer.events) == 1
        event = producer.events[0]
        assert event["recipientId"] == str(ACCOUNT)
        assert event["sourceRef"] == "scheduling:change:l1:2"
        assert event["text"] == "Class time or room changed · 11.12 10:05 → 11.12 12:05 MSK"
        job = Job.model_validate({**event, "id": str(ACCOUNT), "attempt": str(ACCOUNT)})
        assert await deliver(job, portal, telegram, lambda: NOW) == ("sent", 0)

        fixture.changed = True
        assert await deliver(job, portal, telegram, lambda: NOW) == ("obsolete", 0)
        await relay_change(change, portal, Events(producer), NOW)
        assert len(producer.events) == 1
        assert len(fixture.sent) == 1
