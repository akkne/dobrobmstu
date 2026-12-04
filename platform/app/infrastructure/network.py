import asyncio
import ipaddress
import socket
from urllib.parse import urlsplit

import httpx

from app.config import PRIVATE_NETWORKS, settings


def _is_blocked(raw: str) -> bool:
    address = ipaddress.ip_address(raw)

    if isinstance(address, ipaddress.IPv6Address) and address.ipv4_mapped:
        address = address.ipv4_mapped

    if (
        address.is_link_local
        or address.is_multicast
        or (address.is_reserved and not address.is_loopback)
        or address.is_unspecified
    ):
        return True

    if isinstance(address, ipaddress.IPv6Address) and (
        address.sixtofour is not None or address.teredo is not None
    ):
        return True

    if address.is_global:
        return False

    if settings.webhook_allow_private and (
        address.is_loopback or any(address in parent for parent in PRIVATE_NETWORKS)
    ):
        return False

    return not any(
        address in ipaddress.ip_network(value, strict=True)
        for value in settings.webhook_allowed_networks
    )


async def resolve(host: str, port: int) -> list[str]:
    try:
        address = ipaddress.ip_address(host)
    except ValueError:
        loop = asyncio.get_running_loop()

        async with asyncio.timeout(5):
            infos = await loop.getaddrinfo(host, port, type=socket.SOCK_STREAM)

        return sorted({info[4][0] for info in infos})

    return [str(address)]


async def target_addresses(url: str) -> list[str]:
    try:
        target = httpx.URL(url)
        parsed = urlsplit(url)

        if (
            parsed.scheme not in {"http", "https"}
            or not parsed.hostname
            or "%" in parsed.hostname
            or parsed.username is not None
            or parsed.password is not None
            or parsed.fragment
        ):
            return []

        port = parsed.port or (443 if parsed.scheme == "https" else 80)
        addresses = await resolve(target.host, port)

        if not addresses or any(_is_blocked(address) for address in addresses):
            return []
    except (OSError, TimeoutError, ValueError, httpx.InvalidURL):
        return []

    return addresses


async def blocked_target(url: str) -> bool:
    return not await target_addresses(url)
