import os
from dataclasses import dataclass


@dataclass(frozen=True)
class Settings:
    database_url: str = os.getenv(
        "DATABASE_URL",
        "postgresql+asyncpg://volga:volga-local@localhost:5432/volga",
    )
    organizer_key: str = os.getenv("ORGANIZER_KEY", "")
    token_hours: int = int(os.getenv("TOKEN_HOURS", "12"))
    dataset: str = os.getenv("DATASET", "small")
    seed: int = int(os.getenv("DATA_SEED", "42"))
    webhook_allowed_networks: tuple[str, ...] = tuple(
        net.strip()
        for net in os.getenv("WEBHOOK_ALLOWED_NETWORKS", "").split(",")
        if net.strip()
    )
    webhook_allow_private: bool = os.getenv("WEBHOOK_ALLOW_PRIVATE", "") == "1"


settings = Settings()
