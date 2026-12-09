import argparse
import asyncio
import logging
import os
import re
from datetime import datetime, timedelta
from pathlib import Path
from urllib.parse import urlsplit
from uuid import UUID

import aiohttp
import aiosqlite
from dotenv import load_dotenv
from playwright.async_api import Page, Response, async_playwright
from playwright.async_api import TimeoutError as BrowserTimeout

from .calendar_source import LKS_ORIGIN
from .change_delivery import deliver_changes
from .change_store import ChangeMessage, ChangeStore
from .grades import ModuleScore, grade_messages, grade_snapshot, read_modules
from .preferences import Language
from .schedule import MOSCOW
from .telegram import Telegram, TelegramError

PROGRESS_PAGE = f"{LKS_ORIGIN}/progress"
PROGRESS_PATH = re.compile(r"/lks-back/api/v1/student/([0-9a-fA-F-]{36})/progress/?")
SOURCE_KEY = "lks-module-scores"
logger = logging.getLogger(__name__)


def _owner(response: Response) -> UUID | None:
    url = urlsplit(response.url)
    if f"{url.scheme}://{url.netloc}" != LKS_ORIGIN or response.request.method != "GET":
        return None
    match = PROGRESS_PATH.fullmatch(url.path)
    if match is None:
        return None
    try:
        return UUID(match[1])
    except ValueError:
        return None


async def read_progress(page: Page) -> tuple[UUID, list[ModuleScore]]:
    # Accept only the response requested by the LKS page for the signed-in student.
    async with page.expect_response(
        lambda response: _owner(response) is not None, timeout=30_000
    ) as pending:
        await page.goto(PROGRESS_PAGE, wait_until="domcontentloaded", timeout=30_000)
    response = await pending.value
    owner = _owner(response)
    if not response.ok or owner is None:
        raise ValueError("The LKS did not return this student's progress")
    return owner, read_modules(await response.json())


async def _watch(page: Page, directory: Path) -> None:
    raw_chat = os.environ.get("TELEGRAM_GRADES_CHAT_ID", "").strip()
    if not re.fullmatch(r"[1-9][0-9]{0,15}", raw_chat) or int(raw_chat) >= 2**52:
        raise ValueError("Set TELEGRAM_GRADES_CHAT_ID to the number shown by /grades")
    chat_id = int(raw_chat)
    token = os.environ.get("TELEGRAM_BOT_TOKEN", "").strip()
    if not re.fullmatch(r"[0-9]+:[A-Za-z0-9_-]+", token):
        raise ValueError("Set TELEGRAM_BOT_TOKEN in .env")
    raw_interval = os.environ.get("TELEGRAM_GRADES_INTERVAL_MINUTES", "15")
    if not re.fullmatch(r"[0-9]{1,3}", raw_interval) or not 5 <= int(raw_interval) <= 120:
        raise ValueError("Set TELEGRAM_GRADES_INTERVAL_MINUTES between 5 and 120")
    minutes = int(raw_interval)
    language: Language = "en" if os.environ.get("TELEGRAM_GRADES_LANGUAGE") == "en" else "ru"
    async with (
        aiohttp.ClientSession(timeout=aiohttp.ClientTimeout(total=35)) as session,
        aiosqlite.connect(directory / "changes.sqlite3", isolation_level=None) as connection,
    ):
        telegram = Telegram(session, token, "https://api.telegram.org")
        chat = await telegram.call("getChat", {"chat_id": chat_id})
        if not isinstance(chat, dict) or chat.get("type") != "private" or chat.get("id") != chat_id:
            raise ValueError("Use the ID from your private conversation with the bot")
        store = ChangeStore(connection)
        await store.initialize()
        while True:
            try:
                owner, modules = await read_progress(page)
            except (BrowserTimeout, TypeError, ValueError):
                logger.warning(
                    "LKS progress missing. Check the connection or sign in again with --login."
                )
                await asyncio.sleep(minutes * 60)
                continue
            current = grade_snapshot(owner, chat_id, modules)
            previous = await store.load(SOURCE_KEY)
            # An empty set can mean that the university has not published the current semester.
            # Keep the last reading and do not send pending grades until the account is confirmed.
            if not modules:
                await asyncio.sleep(minutes * 60)
                continue
            texts = grade_messages(previous, current, language) if previous else []
            now = datetime.now(MOSCOW)
            await store.record(
                SOURCE_KEY,
                current,
                [ChangeMessage(chat_id, text) for text in texts],
                now + timedelta(days=1),
            )
            delay = await deliver_changes(store, telegram, now, chat_id=chat_id)
            logger.info("Module scores checked")
            await asyncio.sleep(max(minutes * 60, delay))


async def run(*, login: bool) -> None:
    load_dotenv(Path.cwd() / ".env")
    directory = Path(os.environ.get("TELEGRAM_GRADES_DIR", "backend/telegram_bot/data/grades"))
    # Browser session files and the grade database are private to the local OS user.
    os.umask(0o077)
    directory.mkdir(mode=0o700, parents=True, exist_ok=True)
    if directory.stat().st_mode & 0o077:
        raise ValueError("TELEGRAM_GRADES_DIR must be accessible only to its owner (chmod 700)")
    async with async_playwright() as browser:
        context = await browser.chromium.launch_persistent_context(
            directory / "browser", channel="chromium", headless=not login
        )
        try:
            page = context.pages[0] if context.pages else await context.new_page()
            if login:
                await page.goto(PROGRESS_PAGE, wait_until="domcontentloaded")
                await asyncio.to_thread(
                    input,
                    "Войди в личный кабинет МГТУ в открывшемся окне, затем нажми Enter здесь: ",
                )
                try:
                    await read_progress(page)
                except BrowserTimeout as error:
                    raise ValueError("ЛК не подтвердил вход. Повтори --login.") from error
                logger.info("LKS session saved")
            await _watch(page, directory)
        finally:
            await context.close()


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Monitor module scores in the BMSTU student cabinet"
    )
    parser.add_argument("--login", action="store_true", help="Sign in in a local browser profile")
    args = parser.parse_args()
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
    try:
        asyncio.run(run(login=bool(args.login)))
    except (TypeError, ValueError, TelegramError) as error:
        raise SystemExit(str(error)) from None
    except KeyboardInterrupt:
        pass


if __name__ == "__main__":
    main()
