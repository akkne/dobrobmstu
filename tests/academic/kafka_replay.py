"""Inject duplicate and late records into the isolated academic Compose test stack."""

import base64
import json
import subprocess
import time
from datetime import datetime, timezone
from uuid import uuid4


def compose(*args, stdin=None):
    return subprocess.run(
        ["docker", "compose", "--project-directory", ".", "exec", "-T", *args],
        input=stdin, text=True, capture_output=True, check=True, timeout=30,
    ).stdout


def run():
    entity_id = f"replay-{uuid4().hex}"
    key = f"lesson/{entity_id}"
    document_id = base64.urlsafe_b64encode(f"scheduling/{key}".encode()).decode().rstrip("=")
    document = f"localhost:9200/ai-context-v1/_doc/{document_id}"

    def message(version, room, kind="LessonRescheduled"):
        return json.dumps({
            "eventId": str(uuid4()), "schemaVersion": 1, "type": kind,
            "source": "scheduling", "entityType": "lesson", "entityId": entity_id,
            "entityVersion": version, "occurredAt": datetime.now(timezone.utc).isoformat(),
            "data": {"roomId": room},
        })

    latest = message(3, "room-current")
    records = [message(1, "room-original"), "{}", latest, latest, message(2, "room-former")]
    compose("kafka", "/opt/kafka/bin/kafka-console-producer.sh",
            "--bootstrap-server", "kafka:9092", "--topic", "scheduling.events.v1",
            "--property", "parse.key=true", "--property", "key.separator=|",
            stdin="".join(f"{key}|{record}\n" for record in records))

    deadline = time.monotonic() + 90
    while time.monotonic() < deadline:
        try:
            raw = compose("context-search", "curl", "--max-time", "3", "-fsS", document)
            hit = json.loads(raw)
            if hit["_version"] == 3 and "room-current" in hit["_source"]["text"]:
                offsets = compose("kafka", "/opt/kafka/bin/kafka-consumer-groups.sh",
                                  "--bootstrap-server", "kafka:9092", "--group", "ai-context-v1",
                                  "--describe")
                partitions = [line.split() for line in offsets.splitlines()
                              if line.split()[:2] == ["ai-context-v1", "scheduling.events.v1"]]
                if partitions and all(row[4] == "0" or row[5] == "0" for row in partitions):
                    print("PASS Kafka replay, late delivery and malformed record; Elasticsearch retained version 3.")
                    break
        except subprocess.CalledProcessError:
            pass
        time.sleep(1)
    else:
        raise RuntimeError(f"Elasticsearch failed to converge on version 3 for {entity_id}")

    deleted = message(4, None, "LessonDeleted")
    compose("kafka", "/opt/kafka/bin/kafka-console-producer.sh",
            "--bootstrap-server", "kafka:9092", "--topic", "scheduling.events.v1",
            "--property", "parse.key=true", "--property", "key.separator=|",
            stdin=f"{key}|{deleted}\n{key}|{latest}\n")
    deadline = time.monotonic() + 60
    while time.monotonic() < deadline:
        try:
            state = json.loads(compose("context-search", "curl", "--max-time", "3", "-fsS", document))
            if state["_version"] == 4 and state["_source"]["suppressed"] and state["_source"]["text"] == "":
                print("PASS Actual Elasticsearch retained the deletion marker after replaying an older event.")
                return
        except subprocess.CalledProcessError:
            pass
        time.sleep(1)
    raise RuntimeError(f"No suppression marker reached Elasticsearch for {entity_id}")


if __name__ == "__main__":
    run()
