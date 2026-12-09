import json
import re
from dataclasses import asdict, dataclass
from decimal import Decimal
from hashlib import sha256
from uuid import UUID

from .messages import local
from .preferences import Language


@dataclass(frozen=True)
class ModuleScore:
    key: str
    discipline: str
    module: int
    score: str | None


def _score(value: object) -> str | None:
    if value is None or value == "":
        return None
    if isinstance(value, bool) or not isinstance(value, (str, int, float)):
        raise TypeError("Invalid module score")
    number = str(value).strip().replace(",", ".")
    if not re.fullmatch(r"[0-9]{1,6}(?:\.[0-9]{1,8})?", number):
        raise ValueError("Invalid module score")
    return format(Decimal(number).normalize(), "f")


def read_modules(payload: object) -> list[ModuleScore]:
    if not isinstance(payload, dict) or not isinstance(data := payload.get("data"), dict):
        raise TypeError("LKS progress data is unavailable")
    student = data.get("student")
    if not isinstance(student, dict) or not isinstance(rows := student.get("disciplines"), list):
        raise TypeError("LKS discipline list is unavailable")
    records: dict[str, ModuleScore] = {}
    for row in rows:
        if not isinstance(row, dict):
            raise TypeError("Invalid LKS discipline")
        controls = row.get("controls")
        if controls is None:
            continue
        if not isinstance(controls, list) or not all(isinstance(item, dict) for item in controls):
            raise ValueError("Invalid LKS controls")
        items = [item for item in controls if item.get("type") == "М"]
        if not items:
            continue
        title = row.get("title")
        if not isinstance(title, str) or not title.strip():
            raise ValueError("Missing LKS discipline title")
        subject = str(row.get("uuid") or row.get("id") or title.strip().casefold())
        if any(not str(item.get("week", "")).isdigit() for item in items):
            raise ValueError("Missing module week")
        items.sort(key=lambda item: int(item["week"]))
        for index, item in enumerate(items, start=1):
            module = str(item.get("uuid") or item.get("id") or item["week"])
            key = json.dumps([subject, module], ensure_ascii=False)
            if key in records:
                raise ValueError("Non-unique LKS module")
            records[key] = ModuleScore(key, title.strip(), index, _score(item.get("value")))
    return list(records.values())


def grade_snapshot(owner: UUID, chat_id: int, modules: list[ModuleScore]) -> str:
    binding = sha256(f"{owner}:{chat_id}".encode()).hexdigest()
    return json.dumps([binding, [asdict(module) for module in modules]], ensure_ascii=False)


def grade_messages(previous: str, current: str, language: Language) -> list[str]:
    previous_binding, old_rows = json.loads(previous)
    current_binding, new_rows = json.loads(current)
    if previous_binding != current_binding:
        raise ValueError("LKS account or Telegram chat changed. Use a separate grades directory.")
    before = {row["key"]: row["score"] for row in old_rows}
    known_disciplines = {json.loads(row["key"])[0] for row in old_rows}
    messages = []
    for row in new_rows:
        key, value = row["key"], row["score"]
        if before.get(key) == value:
            continue
        if key not in before and json.loads(key)[0] not in known_disciplines:
            continue
        heading = local(language, "📝 Изменились баллы", "📝 Module score changed")
        module = local(language, "Модуль", "Module")
        empty = local(language, "не выставлено", "not set")
        old, new = before.get(key) or empty, value or empty
        messages.append(
            f"{heading}\n{row['discipline']} · {module} {row['module']}\n{old} → {new}\n"
            "https://lks.bmstu.ru/progress"
        )
    return messages
