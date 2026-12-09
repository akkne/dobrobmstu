from dataclasses import dataclass
from typing import Literal, Protocol

Language = Literal["ru", "en"]


@dataclass(frozen=True)
class Preferences:
    chat_id: int
    group: str | None = None
    first_minutes: int = 60
    next_minutes: int = 10
    language: Language = "ru"


class PreferencesStore(Protocol):
    async def get(self, chat_id: int) -> Preferences: ...

    async def save(self, preferences: Preferences) -> None: ...

    async def subscribers(self) -> list[Preferences]: ...

    async def set_grades_link(self, chat_id: int, link_hash: str | None) -> None: ...

    async def grades_recipient(self, link_hash: str) -> int | None: ...

    async def has_portal(self, chat_id: int) -> bool: ...

    async def redeem(self, token: str, chat_id: int) -> bool: ...
