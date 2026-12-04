import os
from dataclasses import dataclass
from ipaddress import ip_network

PRIVATE_NETWORKS = tuple(
    ip_network(value)
    for value in ("10.0.0.0/8", "172.16.0.0/12", "192.168.0.0/16", "fc00::/7")
)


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

    def __post_init__(self) -> None:
        for value in self.webhook_allowed_networks:
            network = ip_network(value, strict=True)

            if not any(
                network.version == parent.version and network.subnet_of(parent)
                for parent in PRIVATE_NETWORKS
            ):
                raise ValueError(
                    "WEBHOOK_ALLOWED_NETWORKS допускает только подсети RFC1918 или ULA",
                )


settings = Settings()
