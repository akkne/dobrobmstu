import json
from pathlib import Path

import pytest

from schedule_bot.schedule import ScheduleFile


@pytest.fixture
def schedule(tmp_path: Path) -> ScheduleFile:
    def event(title: str, start: str, end: str, interval: int = 1) -> dict[str, object]:
        return {
            "title": title,
            "start": f"2026-12-10T{start}:00+03:00",
            "end": f"2026-12-10T{end}:00+03:00",
            "recurrence": f"FREQ=WEEKLY;INTERVAL={interval};UNTIL=20270105",
            "location": 'B4, B4K ЦК "Конгресс-холл", 401к; A1 ГУК, 201',
            "teachers": ["Иванов Иван Иванович", "Петров Пётр Петрович"],
            "description": "Семинар",
        }

    path = tmp_path / "schedule.json"
    path.write_text(
        json.dumps(
            {
                "timeZone": "Europe/Moscow",
                "groups": [
                    {
                        "name": "АК1-11/6",
                        "events": [
                            event("Алгебра", "08:30", "10:05"),
                            event("Информатика", "10:15", "11:50", 2),
                            event("Программирование", "08:30", "10:05"),
                        ],
                    }
                ],
            },
            ensure_ascii=False,
        ),
        encoding="utf-8",
    )
    source = ScheduleFile(path)
    source.refresh()
    return source
