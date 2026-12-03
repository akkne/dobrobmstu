import asyncio
import ipaddress
import socket
from urllib.parse import urlsplit

from app.config import settings

IPAddress = ipaddress.IPv4Address | ipaddress.IPv6Address


def _in_allowed_networks(address: IPAddress) -> bool:
    return any(
        address in ipaddress.ip_network(net, strict=False)
        for net in settings.webhook_allowed_networks
    )


def _is_blocked(raw: str) -> bool:
    address = ipaddress.ip_address(raw)

    if _in_allowed_networks(address):
        return False

    return (
        address.is_private
        or address.is_loopback
        or address.is_link_local
        or address.is_multicast
        or address.is_reserved
        or address.is_unspecified
    )


async def resolve(host: str, port: int) -> list[str]:
    loop = asyncio.get_running_loop()
    infos = await loop.getaddrinfo(host, port, type=socket.SOCK_STREAM)

    return sorted({info[4][0] for info in infos})


async def blocked_target(url: str) -> bool:
    if settings.webhook_allow_private:
        return False

    parsed = urlsplit(url)

    if parsed.hostname is None:
        return True

    port = parsed.port or (443 if parsed.scheme == "https" else 80)

    try:
        addresses = await resolve(parsed.hostname, port)
    except socket.gaierror:
        return True

    return not addresses or any(_is_blocked(address) for address in addresses)
