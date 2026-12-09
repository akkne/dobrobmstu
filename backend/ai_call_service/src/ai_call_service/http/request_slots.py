import asyncio
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from ai_call_service.domain.errors import ServiceError


class RequestSlots:
    def __init__(self, concurrent: int, queued: int, timeout_ms: int) -> None:
        self._running = asyncio.Semaphore(concurrent)
        self._max_queued = queued
        self._timeout_seconds = timeout_ms / 1000
        self._waiting = 0

    @asynccontextmanager
    async def acquire(self) -> AsyncIterator[None]:
        if not self._running.locked():
            await self._running.acquire()
        else:
            if self._waiting >= self._max_queued:
                raise ServiceError("busy", 429)
            self._waiting += 1
            try:
                async with asyncio.timeout(self._timeout_seconds):
                    await self._running.acquire()
            except TimeoutError:
                raise ServiceError("busy", 429) from None
            finally:
                self._waiting -= 1
        try:
            yield
        finally:
            self._running.release()
