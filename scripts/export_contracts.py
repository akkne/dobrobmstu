import hashlib
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "platform"))

from app.main import app  # noqa: E402
from app.organizer import app as organizer  # noqa: E402
from app.testing.snapshot import NativeSnapshot  # noqa: E402

schemas = {
    "openapi.json": app.openapi(),
    "organizer.openapi.json": organizer.openapi(),
    "native-snapshot.schema.json": {
        "$schema": "https://json-schema.org/draft/2020-12/schema",
        **NativeSnapshot.model_json_schema(),
    },
}
artifacts = {}

for name, schema in schemas.items():
    content = (
        json.dumps(
            schema,
            ensure_ascii=False,
            indent=2,
            sort_keys=True,
        )
        + "\n"
    )

    (ROOT / "contracts" / name).write_text(content)
    artifacts[name] = hashlib.sha256(content.encode()).hexdigest()

release = {"version": (ROOT / "VERSION").read_text().strip(), "sha256": artifacts}
(ROOT / "contracts/release.json").write_text(
    json.dumps(release, ensure_ascii=False, indent=2, sort_keys=True) + "\n",
)
