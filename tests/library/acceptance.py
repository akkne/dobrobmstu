"""Exercise the LIB-001 pipeline and fault recovery against a disposable Compose stack."""

import json
import os
import subprocess
from pathlib import Path
from urllib.parse import urlencode
from uuid import uuid4

from academic_delivery import call, until

TOPIC = "library.events.v1"
BOOK = "bmstu-981001"
DEMO = "bmstu-186244"


def compose(*args, stdin=None):
    try:
        return subprocess.run(
            ["docker", "compose", "--project-directory", ".", *args],
            input=stdin, text=True, capture_output=True, check=True, timeout=120,
        ).stdout.strip()
    except subprocess.CalledProcessError as exc:
        raise RuntimeError(f"Compose {' '.join(args)} failed: {exc.stderr.strip()}") from exc


def address(service):
    return "http://" + compose("port", service, "8080")


def card(id, **fields):
    return {
        "id": id, "url": f"https://library.bmstu.ru/Catalog/Details/{id}",
        "title": "Каталог LIB001: контрольная книга",
        "authors": ["Автор Первый", "Автор Второй"], "year": 2026,
        "isbn": ["978-0-0000-1101-1", "9780000011011"],
        "subjects": ["Контроль LIB001"], "annotation": "Тест аннотации", "pages": 35, "udc": "621",
        "reading": [{"url": "https://library.bmstu.ru/DigitalResources/ContinueAfterLogin/981001", "login_link": True}],
        **fields,
    }


def put(directory, name, data):
    temporary = directory / (name + ".tmp")
    temporary.write_text(json.dumps(data, ensure_ascii=False), encoding="utf-8")
    temporary.replace(directory / name)


def report():
    return json.loads(compose("exec", "-T", "library-service", "dotnet", "LibraryService.dll", "import-report").splitlines()[-1])


def indexed(id):
    return json.loads(compose("exec", "-T", "context-search", "curl", "-sS",
                              f"http://localhost:9200/ai-library-v1/_doc/{id}"))


def broker(tool, *args, stdin=None):
    return compose("exec", "-T", "kafka", f"/opt/kafka/bin/kafka-{tool}.sh",
                   "--bootstrap-server", "kafka:9092", *args, stdin=stdin)


def caught_up():
    offsets = broker("consumer-groups", "--group", "ai-context-v1", "--describe")
    partitions = [line.split() for line in offsets.splitlines()
                  if line.split()[:2] == ["ai-context-v1", TOPIC]]
    return len(partitions) == 1 and partitions[0][3:6] == ["8", "8", "0"]


def run():
    assert os.environ["COMPOSE_PROJECT_NAME"] == "lib001-ci", "Use the disposable lib001-ci project"
    directory = Path(os.environ["LIBRARY_METADATA_DIR"])
    assert not list(directory.iterdir()), "Use an empty input directory for the acceptance test"
    library = address("library-service")
    context = address("ai-context")
    gateway = address("api-gateway")
    until(lambda: call(library, "/ready"), "Library readiness")
    until(lambda: call(gateway, "/health/assistant/ready"), "AI Call readiness", timeout=120)
    token = call(gateway, "/api/v1/session", body={"login": os.environ["SSO_ADMIN_EMAIL"],
                 "password": os.environ["SSO_ADMIN_PASSWORD"]})["accessToken"]
    key = os.environ["CONTEXT_SERVICE_KEY"]

    def context_search(query):
        return call(context, "/internal/v1/context/query", key=key, token=token,
                    body={"intent": "librarySearch", "query": query})["facts"]

    def assistant_search(question):
        return call(gateway, "/api/v1/assistant/questions", token=token, body={"question": question})["sources"]

    def book():
        return call(library, f"/books/{BOOK}")

    original = card("981001")
    demo = card("186244", title="Линейная алгебра LIB001", authors=["Воеводин В. В."],
                year=2008, isbn=["978-5-8114-0671-5"], publisher="Лань")
    distinct = card("981004", title="Другой контрольный том", isbn=[], year=2025)
    put(directory, "initial.json", [original, card("981002"), card("981003", authors=[]), distinct, demo])
    until(lambda: call(library, f"/books/{DEMO}")["record"]["version"] == 2, "import and legacy demo handoff")
    initial_report = report()
    assert initial_report["imported"] == 3
    assert {row["reason"] for row in initial_report["rejected"]} == {"duplicate_isbn", "invalid_record"}
    record = book()
    assert record["record"]["version"] == 1
    assert record["record"]["accessType"] == "restricted"
    assert record["record"]["authors"] == original["authors"]
    assert record["metadata"]["annotation"] == original["annotation"]
    filters = urlencode({"q": "автор второй", "year": 2026, "subject": "контроль", "pageSize": 1})
    assert [row["id"] for row in call(library, f"/books?{filters}")["items"]] == [BOOK]
    assert call(library, "/books?pageSize=1")["hasMore"]
    assert len(call(library, "/books?page=3&pageSize=1")["items"]) == 1
    assert call(library, "/books?pageSize=101", expected=(400,))["code"] == "invalid_filter"

    put(directory, "repeat.json", original)

    def demo_indexed():
        item = indexed(DEMO)
        return item.get("found") and item["_version"] == 2

    until(demo_indexed, "legacy demo indexed at version 2", timeout=120)
    assert book()["record"]["version"] == 1
    assert report()["pending"] == 0
    until(lambda: any(f["entityId"] == BOOK and f["entityVersion"] == 1
                      for f in context_search("9780000011011")), "v1 through Context and Elasticsearch")
    assert [x["id"] for x in assistant_search("ISBN: 9780000011011")] == [BOOK]
    assert [x["id"] for x in assistant_search("Каталог: LIB001 контрольная книга")] == [BOOK]
    records = broker("console-consumer", "--topic", TOPIC, "--partition", "0", "--from-beginning", "--max-messages", "4",
                     "--timeout-ms", "15000", "--formatter-property", "print.key=true",
                     "--formatter-property", "key.separator=|")
    delivered = [line.split("|", 1) for line in records.splitlines() if line.startswith("book/")]
    assert len(delivered) == 4, records
    events = [json.loads(payload) for _, payload in delivered]
    assert [key for key, _ in delivered] == [f"book/{event['entityId']}" for event in events]
    first = [event for event in events if event["entityId"] == BOOK]
    assert len(first) == 1 and first[0]["type"] == "BookCreated"
    print("PASS import: 3 books, 2 rejected, 4 Kafka events including demo baseline; Context + AI Call found the new book.")

    (directory / "repeat.json").unlink()
    (directory / "initial.json").unlink()
    compose("stop", "kafka")
    try:
        until(lambda: call(library, "/ready", expected=(503,)), "unready during Kafka outage")
        assert call(library, "/health")["status"] == "ok"
        put(directory, "update.json", {**original, "title": "Обновлённая контрольная книга LIB001"})
        until(lambda: book()["record"]["version"] == 2, "owner can update during Kafka outage")
        assert report()["pending"] == 1
        compose("restart", "library-service")
        library = address("library-service")
        until(lambda: book()["record"]["version"] == 2, "catalog survived service restart")
        assert report()["pending"] == 1
        assert call(library, "/books/bmstu-981004")["record"]["id"] == "bmstu-981004"
    finally:
        compose("start", "kafka")
    until(lambda: call(library, "/ready"), "Kafka restored", timeout=120)
    until(lambda: any(f["entityId"] == BOOK and f["entityVersion"] == 2
                      for f in context_search("9780000011011")), "v2 after outbox recovery", timeout=120)
    assert report()["pending"] == 0
    assert indexed(BOOK)["_version"] == 2

    original_event = first[0]
    conflict = {**original_event, "eventId": str(uuid4()), "data": {**original_event["data"], "title": "Conflict"}}
    wrong = {**original_event, "eventId": str(uuid4()), "entityVersion": 3, "type": "BookUpdated"}
    broker("console-producer", "--topic", TOPIC, "--reader-property", "parse.key=true", "--reader-property", "key.separator=|",
           stdin="".join(f"book/{BOOK}|{json.dumps(event)}\n" for event in (original_event, conflict, wrong)))
    until(caught_up, "offsets committed after duplicate and rejected deliveries")
    assert indexed(BOOK)["_version"] == 2
    assert [x["id"] for x in assistant_search("ISBN: 9780000011011")] == [BOOK]

    compose("exec", "-T", "library-service", "dotnet", "LibraryService.dll", "revoke", BOOK)
    until(lambda: indexed(BOOK).get("_source", {}).get("suppressed"), "revocation indexed")
    assert indexed(BOOK)["_version"] == 3
    assert call(library, f"/books/{BOOK}", expected=(404,))["code"] == "book_not_found"
    assert assistant_search("ISBN: 9780000011011") == []
    put(directory, "late.json", original)
    compose("restart", "library-service")
    library = address("library-service")
    until(lambda: call(library, "/ready"), "owner restart after revocation")
    final_report = report()
    assert final_report["imported"] == 3 and final_report["withdrawn"] == 1 and final_report["pending"] == 0
    assert len(final_report["rejected"]) == 2
    assert call(library, f"/books/{BOOK}", expected=(404,))["code"] == "book_not_found"
    print("PASS Kafka outage + restart, pending outbox delivered; duplicate, obsolete and invalid events, revocation.")


if __name__ == "__main__":
    run()
