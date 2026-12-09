import logging
from datetime import datetime

from .change_store import ChangeStore
from .commands import Messenger
from .preferences import PreferencesStore
from .telegram import TelegramError

logger = logging.getLogger(__name__)


async def deliver_changes(
    changes: ChangeStore,
    messenger: Messenger,
    now: datetime,
    preferences: PreferencesStore | None = None,
    *,
    chat_id: int | None = None,
) -> int:
    await changes.discard_expired(now)
    for change in await changes.pending():
        if change.group is not None:
            current = await preferences.get(change.chat_id) if preferences else None
            if current is None or current.group != change.group:
                await changes.finish(change.id)
                continue
        elif change.chat_id != chat_id:
            continue
        try:
            await messenger.send(change.chat_id, change.message)
        except TelegramError as error:
            if error.retryable:
                logger.warning("Change notification temporarily unavailable (%d)", error.status)
                return max(30, error.delay)
            if error.status in {401, 404, 409}:
                raise
            logger.warning("Change notification rejected (%d)", error.status)
        await changes.finish(change.id)
    return 0
