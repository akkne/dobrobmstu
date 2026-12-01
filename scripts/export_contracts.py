import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "platform"))

from app.main import app  # noqa: E402
from app.organizer import app as organizer  # noqa: E402

for name, application in (("openapi.json", app), ("organizer.openapi.json", organizer)):
    schema = application.openapi()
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
