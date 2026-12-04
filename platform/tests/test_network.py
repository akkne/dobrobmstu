import asyncio
import shutil
import ssl
import subprocess
import threading
from dataclasses import replace
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

import httpx
import pytest

from app.config import Settings
from app.infrastructure import network
from app.infrastructure.outbox import send


@pytest.mark.parametrize(
    "cidr",
    [
        "0.0.0.0/0",
        "127.0.0.1/32",
        "169.254.0.0/16",
        "::/0",
        "fe80::/10",
        "224.0.0.0/4",
        "172.18.1.1/16",
        "bad",
    ],
)
def test_unsafe_allowlist_configuration_is_rejected(cidr):
    with pytest.raises(ValueError):
        Settings(webhook_allowed_networks=(cidr,))


async def test_private_allowlist_and_mapped_addresses(monkeypatch):
    monkeypatch.setattr(
        network,
        "settings",
        replace(
            network.settings,
            webhook_allowed_networks=("172.18.0.0/16",),
            webhook_allow_private=False,
        ),
    )
    assert not await network.blocked_target("http://172.18.0.12/events")
    assert await network.blocked_target("http://172.19.0.12/events")
    assert await network.blocked_target("http://[::ffff:127.0.0.1]/events")
    assert await network.blocked_target("http://[::ffff:169.254.169.254]/events")


async def test_debug_loopback_supports_ipv4_and_ipv6(monkeypatch):
    monkeypatch.setattr(
        network, "settings", replace(network.settings, webhook_allow_private=True)
    )
    assert not await network.blocked_target("http://127.0.0.1/events")
    assert not await network.blocked_target("http://[::1]/events")

    monkeypatch.setattr(
        network, "settings", replace(network.settings, webhook_allow_private=False)
    )
    assert await network.blocked_target("http://127.0.0.1/events")
    assert await network.blocked_target("http://[::1]/events")


@pytest.mark.parametrize(
    "url",
    [
        "http://169.254.169.254/",
        "http://0.0.0.0/",
        "http://224.0.0.1/",
        "http://[fe80::1]/",
        "http://[::]/",
        "http://100.64.0.1/",
        "http://[2002:7f00:1::]/",
        "http://[2001:0:4136:e378:8000:63bf:3fff:fdd2]/",
        "file:///etc/passwd",
        "http://name:pass@host/",
        "http://host/#fragment",
        "http://[fe80::1%25eth0]/",
        "http://8.8.8.8/\npath",
        "http://8.8.8.8:99999/",
    ],
)
async def test_debug_mode_does_not_allow_special_targets(monkeypatch, url):
    monkeypatch.setattr(
        network, "settings", replace(network.settings, webhook_allow_private=True)
    )
    assert await network.blocked_target(url)


async def test_mixed_dns_response_is_rejected(monkeypatch):
    async def resolve(host, port):
        return ["8.8.8.8", "127.0.0.1"]

    monkeypatch.setattr(network, "resolve", resolve)
    assert await network.blocked_target("https://callback.example/events")


async def test_delivery_uses_checked_ip_host_and_sni(monkeypatch):
    calls = []

    async def resolve(host, port):
        calls.append(host)
        return ["8.8.8.8"] if len(calls) == 1 else ["127.0.0.1"]

    def receiver(request):
        assert request.url.host == "8.8.8.8"
        assert request.headers["Host"] == "callback.example"
        assert request.extensions["sni_hostname"] == "callback.example"
        assert request.headers["Connection"] == "close"
        assert request.url.raw_path == b"/events?q=1"
        return httpx.Response(204)

    monkeypatch.setattr(network, "resolve", resolve)

    async with httpx.AsyncClient(transport=httpx.MockTransport(receiver)) as client:
        assert await send(
            client,
            "https://callback.example/events?q=1",
            b"{}",
            "signature",
            "event",
            None,
        ) == (204, None)

    assert calls == ["callback.example"]


async def test_https_certificate_is_checked_for_each_hostname(monkeypatch, tmp_path):
    openssl = shutil.which("openssl")

    if openssl is None:
        pytest.skip("Для локального TLS-теста нужен openssl")

    cert, key = tmp_path / "cert.pem", tmp_path / "key.pem"
    subprocess.run(
        [
            openssl,
            "req",
            "-x509",
            "-newkey",
            "rsa:2048",
            "-nodes",
            "-days",
            "1",
            "-subj",
            "/CN=first.test",
            "-addext",
            "subjectAltName=DNS:first.test",
            "-keyout",
            str(key),
            "-out",
            str(cert),
        ],
        check=True,
        capture_output=True,
    )
    received = []

    class Receiver(BaseHTTPRequestHandler):
        protocol_version = "HTTP/1.1"

        def do_POST(self):
            self.rfile.read(int(self.headers["Content-Length"]))
            received.append(self.headers["Host"])
            self.send_response(204)
            self.end_headers()

        def log_message(self, *_):
            pass

    server = ThreadingHTTPServer(("127.0.0.1", 0), Receiver)
    context = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
    context.load_cert_chain(cert, key)
    server.socket = context.wrap_socket(server.socket, server_side=True)
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()

    async def resolve(host, port):
        return ["127.0.0.1"]

    monkeypatch.setattr(network, "resolve", resolve)
    monkeypatch.setattr(
        network, "settings", replace(network.settings, webhook_allow_private=True)
    )
    trusted = ssl.create_default_context(cafile=str(cert))

    try:
        async with httpx.AsyncClient(
            verify=trusted, timeout=3, http2=False, trust_env=False
        ) as client:
            url = f"https://first.test:{server.server_port}/events"
            assert await send(client, url, b"{}", "signature", "first", None) == (
                204,
                None,
            )
            status, error = await send(
                client,
                url.replace("first.test", "second.test"),
                b"{}",
                "signature",
                "second",
                None,
            )
            assert status is None and error == "ConnectError"
    finally:
        await asyncio.to_thread(server.shutdown)
        server.server_close()
        thread.join(timeout=2)

    assert received == [f"first.test:{server.server_port}"]
