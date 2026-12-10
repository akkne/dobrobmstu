"""Convert server group names into the catalog used by registration."""

from __future__ import annotations

import argparse
import json
import os
import re
from pathlib import Path
from unicodedata import category


def group_option(name: str) -> dict[str, str | None]:
    # Preserve the source name as the ID, including suffixes, slashes and Unicode dashes.
    code = "".join("-" if category(c) == "Pd" or c == "−" else c for c in name)
    prefix, separator, _ = code.partition("-")
    match = re.fullmatch(r"([^\W\d_]+)(\d+)?[^\W\d_]*", prefix.strip()) if separator else None
    return {
        "id": name,
        "name": name,
        "faculty": match[1] if match else None,
        "department": match[1] + match[2] if match and match[2] else None,
    }


def valid_group_name(value: object) -> str:
    if isinstance(value, str):
        name = value.strip()
        if 0 < len(name) <= 128 and all(c.isprintable() or c == "\u00a0" for c in name):
            return name
    raise ValueError("Expected a non-empty group name of up to 128 printable characters")


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "source",
        type=Path,
        nargs="?",
        default=os.getenv("PORTAL_SCHEDULE_FILE"),
        help="Schedule JSON or one group name per line (defaults to PORTAL_SCHEDULE_FILE)",
    )
    args = parser.parse_args()
    if not args.source:
        parser.error("Pass a source file or set PORTAL_SCHEDULE_FILE")
    try:
        raw = args.source.read_text(encoding="utf-8-sig")
        if args.source.suffix.lower() == ".json":
            groups = json.loads(raw)["groups"]
            if not isinstance(groups, list):
                raise ValueError("Expected a groups array")
            names = [valid_group_name(entry["name"]) for entry in groups]
        else:
            names = [valid_group_name(line) for line in raw.splitlines() if line.strip()]
        options = [group_option(name) for name in sorted(set(names))]
    except (OSError, ValueError, KeyError, TypeError) as exc:
        parser.exit(1, f"{args.source}: {exc}\n")
    print(json.dumps({"groups": options}, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
