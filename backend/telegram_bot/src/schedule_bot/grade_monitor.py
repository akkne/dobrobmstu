import argparse
import asyncio
import logging
import os
import re
from datetime import datetime, timedelta
from hashlib import sha256
from pathlib import Path
from urllib.parse import urlsplit
from uuid import UUID

import aiohttp
import aiosqlite
from dotenv import load_dotenv
from playwright.async_api import Error as BrowserError
from playwright.async_api import Page, Response, async_playwright

from .calendar_source import LKS_ORIGIN
from .change_store import ChangeMessage, ChangeStore
from .grades import ModuleScore, grade_messages, grade_snapshot, read_modules
from .grades_api import CHANGES_PATH, LINK_PATH
from .preferences import Language
from .schedule import MOSCOW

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


def _url() -> str:
    port = os.environ.get("TELEGRAM_GRADES_HTTP_PORT", "8092")
    url = os.environ.get("TELEGRAM_GRADES_URL", f"http://127.0.0.1:{port}").rstrip("/")
    parts = urlsplit(url)
    local_http = parts.scheme == "http" and parts.hostname in {"localhost", "127.0.0.1", "::1"}
    if (
        not (parts.scheme == "https" or local_http)
        or not parts.hostname
        or parts.username is not None
        or parts.query
        or parts.fragment
    ):
        raise ValueError("Set TELEGRAM_GRADES_URL to a local address or an HTTPS endpoint")
    return url


async def _binding(session: aiohttp.ClientSession, url: str) -> tuple[int, Language]:
    async with session.get(url + LINK_PATH, allow_redirects=False) as response:
        if response.status == 401:
            raise ValueError("Obtain a new TELEGRAM_GRADES_LINK_KEY with /grades")
        if response.status != 200:
            raise aiohttp.ClientError("Grade alert service unavailable")
        payload = await response.json()
    chat_id = payload.get("chat_id") if isinstance(payload, dict) else None
    if type(chat_id) is not int or chat_id <= 0:
        raise ValueError("The grade alert service returned an invalid recipient")
    language: Language = "en" if payload.get("language") == "en" else "ru"
    return chat_id, language


async def _publish(
    session: aiohttp.ClientSession, url: str, store: ChangeStore, now: datetime
) -> None:
    await store.discard_expired(now)
    for row in await store.pending():
        identity = f"{row.chat_id}:{row.id}:{row.expires_at}:{row.message}"
        event_id = sha256(identity.encode()).hexdigest()
        async with session.post(
            url + CHANGES_PATH,
            json={"event_id": event_id, "text": row.message},
            allow_redirects=False,
        ) as response:
            if response.status == 401:
                raise ValueError("Obtain a new TELEGRAM_GRADES_LINK_KEY with /grades")
            if response.status != 204:
                raise aiohttp.ClientError("Grade alert service did not accept the notification")
        await store.finish(row.id)


async def _watch(page: Page, directory: Path) -> None:
    key = os.environ.get("TELEGRAM_GRADES_LINK_KEY", "").strip()
    if not re.fullmatch(r"[A-Za-z0-9_-]{43}", key):
        raise ValueError("Set TELEGRAM_GRADES_LINK_KEY to the key shown by /grades")
    url = _url()
    raw_interval = os.environ.get("TELEGRAM_GRADES_INTERVAL_MINUTES", "15")
    if not re.fullmatch(r"[0-9]{1,3}", raw_interval) or not 5 <= int(raw_interval) <= 120:
        raise ValueError("Set TELEGRAM_GRADES_INTERVAL_MINUTES between 5 and 120")
    minutes = int(raw_interval)
    async with (
        aiohttp.ClientSession(
            timeout=aiohttp.ClientTimeout(total=35), headers={"Authorization": f"Bearer {key}"}
        ) as session,
        aiosqlite.connect(directory / "changes.sqlite3", isolation_level=None) as connection,
    ):
        store = ChangeStore(connection)
        await store.initialize()
        while True:
            try:
                chat_id, language = await _binding(session, url)
            except (aiohttp.ClientError, TimeoutError):
                logger.warning("Grade alert service unavailable. The checker will retry.")
                await asyncio.sleep(minutes * 60)
                continue
            try:
                owner, modules = await read_progress(page)
            except (BrowserError, TypeError, ValueError):
                logger.warning(
                    "LKS progress missing. Check the connection or sign in again with --login."
                )
                await asyncio.sleep(minutes * 60)
                continue
            current = grade_snapshot(owner, chat_id, modules)
            previous = await store.load(SOURCE_KEY)
            # A blank term can mean that the university has not published its module list yet.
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
            try:
                await _publish(session, url, store, now)
            except (aiohttp.ClientError, TimeoutError):
                logger.warning("Grade alerts saved. Delivery will retry when the bot is available.")
            logger.info("Module scores checked")
            await asyncio.sleep(minutes * 60)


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
                except (BrowserError, TypeError, ValueError) as error:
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
    except (TypeError, ValueError) as error:
        raise SystemExit(str(error)) from None
    except KeyboardInterrupt:
        pass


if __name__ == "__main__":
    main()
