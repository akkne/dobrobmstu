"""Exercise the isolated News deployment before, during and after Compose restarts."""

import json
import os
import sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from time import monotonic
from urllib.error import HTTPError
from urllib.parse import urlsplit
from urllib.request import Request, urlopen
from uuid import uuid4

ORIGIN = os.environ.get("NEWS_BROWSER_ORIGIN", "http://localhost:8008")
if urlsplit(ORIGIN).hostname not in {"127.0.0.1", "localhost", "::1"}:
    raise SystemExit("Recovery checks can only target a loopback test deployment.")


def request(path, expected, *, method="GET", body=None, **headers):
    try:
        with urlopen(Request(ORIGIN + path, data=body, headers=headers, method=method), timeout=25) as response:
            result = response.status, response.read(), response.headers
    except HTTPError as error:
        with error:
            result = error.code, error.read(), error.headers
    assert result[0] == expected, (method, path, expected, result[0])
    return result[1:]


def encode(value):
    return json.dumps(value).encode()


def sign_in():
    credentials = {"login": os.environ["NEWS_TEST_ADMIN_EMAIL"], "password": os.environ["NEWS_TEST_ADMIN_PASSWORD"]}
    body, _ = request("/api/v1/session", 200, method="POST", body=encode(credentials),
                      **{"Content-Type": "application/json"})
    return "Bearer " + json.loads(body)["accessToken"]


def multipart(filename, kind, payload):
    boundary = uuid4().hex
    envelope = (
        f'--{boundary}\r\nContent-Disposition: form-data; name="file"; filename="{filename}"\r\n'
        f"Content-Type: {kind}\r\n\r\n"
    ).encode()
    return envelope + payload + f"\r\n--{boundary}--\r\n".encode(), f"multipart/form-data; boundary={boundary}"


def large_pdf():
    # A single blank page and a large comment in a syntactically valid content stream.
    content = b"%" + b" " * (12 * 1024 * 1024) + b"\n"
    objects = [
        b"<< /Type /Catalog /Pages 2 0 R >>",
        b"<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
        b"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 200 200] /Contents 4 0 R >>",
        f"<< /Length {len(content)} >>\nstream\n".encode() + content + b"endstream",
    ]
    result = bytearray(b"%PDF-1.4\n")
    offsets = []
    for number, item in enumerate(objects, start=1):
        offsets.append(len(result))
        result += f"{number} 0 obj\n".encode() + item + b"\nendobj\n"
    xref = len(result)
    result += b"xref\n0 5\n0000000000 65535 f \n"
    for offset in offsets:
        result += f"{offset:010d} 00000 n \n".encode()
    result += f"trailer\n<< /Size 5 /Root 1 0 R >>\nstartxref\n{xref}\n%%EOF\n".encode()
    return result


def setup(state_file):
    token = sign_in()
    standard = {"Content-Type": "application/json", "Authorization": token}
    body, _ = request("/api/v1/admin/news", 201, method="POST", **standard,
                      body=encode({"title": "Recovery probe " + uuid4().hex, "body": "Test article", "status": "published"}))
    article = json.loads(body)
    url = "/api/v1/admin/news/" + article["id"] + "/attachments"
    for name, kind, content, status in [
        ("too-large.png", "image/png", b"\x89PNG\r\n\x1a\n" + bytes(21 * 1024 * 1024), 413),
        ("recovery.pdf", "application/pdf", large_pdf(), 201),
    ]:
        payload, media_type = multipart(name, kind, content)
        body, _ = request(url, status, method="POST", body=payload,
                          **{"If-Match": '"1"', "Authorization": token, "Content-Type": media_type})
    article = json.loads(body)
    attachment = article["attachments"][0]
    state_file.write_text(json.dumps({"article": article["id"], "asset": attachment["id"],
                                      "size": attachment["sizeBytes"]}), encoding="utf-8")
    print("Oversized image rejected and PDF over 12 MiB stored through the HTTP edge")


def read(state):
    request("/api/v1/news/" + state["article"], 200)
    url = "/api/v1/news/" + state["article"] + "/attachments/" + state["asset"]
    body, response_headers = request(url, 206, Range="bytes=0-7")
    assert body == b"%PDF-1.4"
    assert response_headers["Content-Range"] == f"bytes 0-7/{state['size']}"
    print("Publication and original object available")


def load():
    start = monotonic()
    with ThreadPoolExecutor(max_workers=12) as pool:
        list(pool.map(lambda _: request("/api/v1/news?limit=6", 200), range(96)))
    print(f"96 reads, concurrency 12, wall time {monotonic() - start:.2f}s, no failures")


def remove_attachment(state):
    token = sign_in()
    url = "/api/v1/admin/news/" + state["article"]
    body, _ = request(url, 200, Authorization=token)
    revision = json.loads(body)["revision"]
    request(url + "/attachments/" + state["asset"], 200, method="DELETE",
            **{"If-Match": '"' + str(revision) + '"', "Authorization": token})
    request("/api/v1/news/" + state["article"] + "/attachments/" + state["asset"], 404)


def remove_article(state):
    token = sign_in()
    url = "/api/v1/admin/news/" + state["article"]
    body, _ = request(url, 200, Authorization=token)
    revision = json.loads(body)["revision"]
    request(url, 204, method="DELETE", **{"If-Match": '"' + str(revision) + '"', "Authorization": token})


if __name__ == "__main__":
    phase, location = sys.argv[1:]
    path = Path(location)
    if phase == "setup":
        setup(path)
    else:
        data = json.loads(path.read_text(encoding="utf-8"))
        if phase == "load":
            load()
        else:
            {"read": read, "remove-attachment": remove_attachment, "cleanup": remove_article}[phase](data)
