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


settings = Settings()
