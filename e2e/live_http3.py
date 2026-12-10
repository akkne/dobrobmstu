"""Check QUIC, TLS, and the absence of 0-RTT on the local lecture edge."""

import argparse
import asyncio
from pathlib import Path

from aioquic.asyncio import QuicConnectionProtocol, connect
from aioquic.h3.connection import H3Connection
from aioquic.h3.events import HeadersReceived
from aioquic.quic.configuration import QuicConfiguration
from aioquic.quic.events import HandshakeCompleted, QuicEvent
from aioquic.tls import SessionTicket


class Probe(QuicConnectionProtocol):
    def __init__(self, *args, **kwargs) -> None:
        super().__init__(*args, **kwargs)
        self.h3 = H3Connection(self._quic)
        self.response: asyncio.Future[bytes] = asyncio.get_running_loop().create_future()
        self.handshake: HandshakeCompleted | None = None

    def quic_event_received(self, event: QuicEvent) -> None:
        if isinstance(event, HandshakeCompleted):
            self.handshake = event
        for message in self.h3.handle_event(event):
            if isinstance(message, HeadersReceived) and not self.response.done():
                self.response.set_result(dict(message.headers)[b":status"])

    def request_profile(self, port: int) -> None:
        self.h3.send_headers(
            self._quic.get_next_available_stream_id(),
            [
                (b":method", b"GET"),
                (b":scheme", b"https"),
                (b":authority", f"localhost:{port}".encode()),
                (b":path", b"/api/v1/users/me"),
            ],
            end_stream=True,
        )
        self.transmit()


async def run(ca: Path, port: int) -> None:
    config = QuicConfiguration(is_client=True, alpn_protocols=["h3"], server_name="localhost")
    config.load_verify_locations(str(ca))
    tickets: list[SessionTicket] = []
    for resume in (False, True):
        if resume:
            if not tickets:
                raise RuntimeError("The edge did not issue a TLS resumption ticket")
            config.session_ticket = tickets[-1]
        async with connect(
            "127.0.0.1",
            port,
            configuration=config,
            create_protocol=Probe,
            session_ticket_handler=tickets.append,
            wait_connected=not resume,
        ) as client:
            client.request_profile(port)
            status = await asyncio.wait_for(client.response, timeout=10)
            handshake = client.handshake
            if (
                status != b"401"
                or handshake is None
                or handshake.alpn_protocol != "h3"
                or handshake.early_data_accepted
                or handshake.session_resumed != resume
            ):
                raise RuntimeError(f"Unexpected handshake or status ({status!r}, {handshake!r})")
            print(f"h3 status=401 resumed={resume} early_data=False")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--ca", type=Path, required=True)
    parser.add_argument("--port", type=int, default=8443)
    args = parser.parse_args()
    asyncio.run(asyncio.wait_for(run(args.ca, args.port), timeout=30))
