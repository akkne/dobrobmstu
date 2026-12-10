"""Academic directory, BMSTU schedule catalog, rooms, teams, news, and sample grades."""

from __future__ import annotations

import json
import logging
from datetime import datetime, timedelta
from pathlib import Path
from typing import Any
from unicodedata import category, normalize
from zoneinfo import ZoneInfo

from portal_service.domain.models import (
    GradeRecord,
    GroupInfo,
    LessonKind,
    LessonRecord,
    LessonStatus,
    NewsItem,
    RetakeSlot,
    RoomInfo,
    TeacherInfo,
    TeamProfile,
)
from portal_service.domain.recurrence import expand_recurring_event

logger = logging.getLogger(__name__)

_CANONICAL_DAYS = ("2026-12-07", "2026-12-08", "2026-12-09", "2026-12-10", "2026-12-11")

_CANONICAL_IU5_4: tuple[
    tuple[
        str,
        int,
        str,
        str,
        str,
        LessonKind,
        str | None,
        str | None,
        str | None,
        LessonStatus,
        str | None,
    ],
    ...,
] = (
    (
        "sport-mon",
        0,
        "09:25",
        "10:55",
        "Физическая культура",
        "practice",
        "Измайлово",
        None,
        None,
        "scheduled",
        None,
    ),
    (
        "geometry-mon",
        0,
        "11:50",
        "13:20",
        "Начертательная геометрия",
        "seminar",
        "111п, 113п",
        None,
        None,
        "scheduled",
        None,
    ),
    (
        "analysis-mon",
        0,
        "14:05",
        "15:35",
        "Аналитическая геометрия",
        "lecture",
        "115к",
        None,
        None,
        "scheduled",
        None,
    ),
    (
        "calculus-tue",
        1,
        "08:30",
        "10:00",
        "Математический анализ",
        "seminar",
        "216к",
        None,
        None,
        "scheduled",
        None,
    ),
    (
        "calculus-lecture",
        1,
        "10:10",
        "11:40",
        "Математический анализ",
        "lecture",
        "115к",
        None,
        None,
        "scheduled",
        None,
    ),
    (
        "history-tue",
        1,
        "12:25",
        "13:55",
        "История России",
        "lecture",
        "322к",
        None,
        None,
        "cancelled",
        None,
    ),
    (
        "sport",
        2,
        "11:00",
        "12:20",
        "Физическая культура и спорт",
        "practice",
        "Кафедра ФВ",
        "Кафедра ФВ",
        "Общая физическая подготовка",
        "scheduled",
        None,
    ),
    (
        "programming",
        2,
        "12:50",
        "14:20",
        "Алгоритмизация и программирование",
        "seminar",
        None,
        "Алексей Воронов",
        "Массивы и сортировка",
        "scheduled",
        None,
    ),
    (
        "informatics",
        2,
        "15:10",
        "16:40",
        "Теоретическая информатика",
        "lecture",
        "Конгресс-холл, ауд. 637к",
        "Борис Горячкин",
        "Конечные автоматы",
        "scheduled",
        None,
    ),
    (
        "intro",
        3,
        "11:50",
        "13:20",
        "Введение в специальность",
        "seminar",
        "903.3",
        None,
        None,
        "scheduled",
        None,
    ),
    (
        "geometry-thu",
        3,
        "14:05",
        "15:35",
        "Начертательная геометрия",
        "lecture",
        "221к",
        None,
        None,
        "moved",
        "13:35–15:05",
    ),
    (
        "history-thu",
        3,
        "16:20",
        "17:50",
        "История России",
        "seminar",
        "216к",
        None,
        None,
        "scheduled",
        None,
    ),
    (
        "programming-fri",
        4,
        "11:50",
        "13:20",
        "Алгоритмизация и программирование",
        "practice",
        "401м",
        None,
        None,
        "scheduled",
        None,
    ),
    (
        "informatics-fri",
        4,
        "14:05",
        "15:35",
        "Теоретическая информатика",
        "seminar",
        "618к",
        None,
        None,
        "scheduled",
        None,
    ),
    (
        "geometry-fri",
        4,
        "15:55",
        "17:25",
        "Аналитическая геометрия",
        "lecture",
        "521к",
        None,
        None,
        "scheduled",
        None,
    ),
)

_CANONICAL_IU5_5: tuple[
    tuple[str, int, str, str, str, LessonKind, str | None, str | None, str | None],
    ...,
] = (
    ("math-b", 0, "10:10", "11:40", "Математический анализ", "lecture", "527к", None, None),
    (
        "programming-b",
        2,
        "15:10",
        "16:40",
        "Алгоритмизация и программирование",
        "seminar",
        "322к",
        "Алексей Воронов",
        "Массивы и сортировка",
    ),
    ("history-b", 3, "16:20", "17:50", "История России", "lecture", "216к", None, None),
    ("geometry-b", 4, "11:50", "13:20", "Начертательная геометрия", "practice", "221к", None, None),
)

_CANONICAL_ROOMS: tuple[RoomInfo, ...] = (
    RoomInfo(
        id="637k",
        label="637к",
        building_ru="Конгресс-холл, 6 этаж",
        building_en="Congress Hall, floor 6",
        capacity=44,
        equipment=("projector", "board"),
        accessible=True,
    ),
    RoomInfo(
        id="322k",
        label="322к",
        building_ru="Главный корпус, 3 этаж",
        building_en="Main building, floor 3",
        capacity=24,
        equipment=("projector", "computers"),
        accessible=True,
    ),
    RoomInfo(
        id="216k",
        label="216к",
        building_ru="Учебный корпус, 2 этаж",
        building_en="Academic building, floor 2",
        capacity=18,
        equipment=("board",),
        accessible=False,
    ),
)

_RETAKE_SLOTS: tuple[RetakeSlot, ...] = (
    RetakeSlot(
        id="math",
        title="Математический анализ",
        day="2026-12-14",
        start_time="12:00",
        end_time="13:00",
        room_id="216k",
    ),
    RetakeSlot(
        id="theory",
        title="Теоретическая информатика",
        day="2026-12-15",
        start_time="16:00",
        end_time="17:00",
        room_id="637k",
    ),
)

_TEAM_PROFILES: tuple[TeamProfile, ...] = (
    TeamProfile(
        id="team-1",
        name_ru="Мария Соколова",
        name_en="Maria Sokolova",
        project_ru="Гид по кампусу",
        project_en="Campus guide",
        skill_ru="Дизайн интерфейсов",
        skill_en="UI design",
        interest_ru="Кампус и карты",
        interest_en="Campus and maps",
        field_ru="Информатика",
        field_en="Computer science",
    ),
    TeamProfile(
        id="team-2",
        name_ru="Илья Смирнов",
        name_en="Ilya Smirnov",
        project_ru="Учебный бот",
        project_en="Study bot",
        skill_ru="Python и базы данных",
        skill_en="Python and databases",
        interest_ru="Боты и автоматизация",
        interest_en="Bots and automation",
        field_ru="Прикладная математика",
        field_en="Applied mathematics",
    ),
    TeamProfile(
        id="team-3",
        name_ru="Анна Миронова",
        name_en="Anna Mironova",
        project_ru="Анализ расписания",
        project_en="Schedule analysis",
        skill_ru="Аналитика данных",
        skill_en="Data analysis",
        interest_ru="Хакатоны и исследования",
        interest_en="Hackathons and research",
        field_ru="Информатика",
        field_en="Computer science",
    ),
)

_NEWS_ITEMS: tuple[NewsItem, ...] = (
    NewsItem(
        id="news-1",
        title_ru="Зимняя сессия и консультации кафедр",
        title_en="Winter exam session and department office hours",
        body_ru="График консультаций и пересдач обновляется в разделе «Учёба» и доступен в календаре группы.",
        body_en="Consultation and retake schedules are published in Study and synced to your group timetable.",
        published_at="2026-12-09T09:00:00+03:00",
    ),
    NewsItem(
        id="news-2",
        title_ru="QR-навигация по аудиториям Конгресс-холла",
        title_en="QR room navigation in Congress Hall",
        body_ru="На дверях аудиторий размещены коды формата BURMALSTU:ROOM:<id> для мгновенной проверки занятости.",
        body_en="Classroom doors now carry BURMALSTU:ROOM:<id> badges for instant occupancy checks.",
        published_at="2026-12-08T14:30:00+03:00",
    ),
)

_SAMPLE_GRADES: tuple[GradeRecord, ...] = (
    GradeRecord(
        grade_id="grade-1",
        offering_id="off-programming",
        subject="Алгоритмизация и программирование",
        assessment_id="lab-1",
        value="9",
        scale="points-10",
        assessed_at="2026-12-04T15:00:00+03:00",
    ),
    GradeRecord(
        grade_id="grade-2",
        offering_id="off-calculus",
        subject="Математический анализ",
        assessment_id="rk-1",
        value="18",
        scale="points-20",
        assessed_at="2026-12-06T12:00:00+03:00",
    ),
    GradeRecord(
        grade_id="grade-3",
        offering_id="off-informatics",
        subject="Теоретическая информатика",
        assessment_id="hw-2",
        value="Зачтено",
        scale="pass-fail",
        assessed_at="2026-12-08T16:40:00+03:00",
    ),
)


def _bmstu_group(name: str, source_url: str | None = None) -> GroupInfo:
    return GroupInfo(
        id=name,
        name=name,
        program="МГТУ им. Н.Э. Баумана",
        faculty=name.split("-", 1)[0],
        source_url=source_url,
    )


def _normalize_group_name(value: str) -> str:
    return "".join(
        "-" if category(char) == "Pd" or char == "−" else char
        for char in normalize("NFKC", value).casefold()
        if not char.isspace()
    )


def _norm_room_token(value: str) -> str:
    return value.lower().replace("к", "k").strip()


def _infer_room_id(room_str: str | None) -> str | None:
    if not room_str:
        return None
    norm = _norm_room_token(room_str)
    for room in _CANONICAL_ROOMS:
        if _norm_room_token(room.label) in norm:
            return room.id
    return None


class BmstuScheduleCatalog:
    """In-memory read-only catalog merging canonical demo groups with BMSTU export."""

    def __init__(self, schedule_file: Path | None, tz: ZoneInfo) -> None:
        self._tz = tz
        self._groups: dict[str, GroupInfo] = {}
        self._group_order: list[str] = []
        self._bmstu_raw_events: dict[str, list[dict[str, Any]]] = {}
        self._canonical_lessons: dict[str, list[LessonRecord]] = {}
        self._teachers: dict[str, TeacherInfo] = {}

        self._seed_canonical()
        seeded_count = len(self._groups)
        if schedule_file is not None and schedule_file.is_file():
            self._load_bmstu_file(schedule_file)
        self._group_names = {group.name: group for group in self._groups.values()}
        if len(self._groups) == seeded_count:
            path = Path(__file__).with_name("data") / "bmstu-group-names.txt"
            for name in path.read_text(encoding="utf-8").splitlines():
                self._group_names.setdefault(name, _bmstu_group(name))
        self._groups_by_normalized_name: dict[str, GroupInfo | None] = {}
        for group in self._group_names.values():
            key = _normalize_group_name(group.name)
            self._groups_by_normalized_name[key] = (
                None if key in self._groups_by_normalized_name else group
            )
        self._index_teachers()

    def _seed_canonical(self) -> None:
        g4 = GroupInfo(
            id="ИУ5-12/4",
            name="ИУ5-12/4",
            program="09.03.01 Информатика и вычислительная техника",
            faculty="ИУ",
        )
        g5 = GroupInfo(
            id="ИУ5-12/5",
            name="ИУ5-12/5",
            program="09.03.01 Информатика и вычислительная техника",
            faculty="ИУ",
        )
        for grp in (g4, g5):
            self._groups[grp.id] = grp
            self._group_order.append(grp.id)

        self._canonical_lessons["ИУ5-12/4"] = [
            LessonRecord(
                id=row[0],
                group_id="ИУ5-12/4",
                title=row[4],
                starts_at=f"{_CANONICAL_DAYS[row[1]]}T{row[2]}:00+03:00",
                ends_at=f"{_CANONICAL_DAYS[row[1]]}T{row[3]}:00+03:00",
                kind=row[5],
                room=row[6],
                room_id=_infer_room_id(row[6]),
                teacher=row[7],
                topic=row[8],
                status=row[9],
                previous_time=row[10],
            )
            for row in _CANONICAL_IU5_4
        ]
        self._canonical_lessons["ИУ5-12/5"] = [
            LessonRecord(
                id=row[0],
                group_id="ИУ5-12/5",
                title=row[4],
                starts_at=f"{_CANONICAL_DAYS[row[1]]}T{row[2]}:00+03:00",
                ends_at=f"{_CANONICAL_DAYS[row[1]]}T{row[3]}:00+03:00",
                kind=row[5],
                room=row[6],
                room_id=_infer_room_id(row[6]),
                teacher=row[7],
                topic=row[8],
                status="scheduled",
                previous_time=None,
            )
            for row in _CANONICAL_IU5_5
        ]

    def _load_bmstu_file(self, path: Path) -> None:
        try:
            payload = json.loads(path.read_text(encoding="utf-8"))
        except (OSError, json.JSONDecodeError) as exc:
            logger.warning("Failed to read BMSTU schedule file %s: %s", path, exc)
            return

        groups = payload.get("groups")
        if not isinstance(groups, list):
            return
        for entry in groups:
            if not isinstance(entry, dict):
                continue
            name = str(entry.get("name", "")).strip()
            if not name or name in self._groups:
                continue
            self._groups[name] = _bmstu_group(name, entry.get("url"))
            self._group_order.append(name)
            raw_events = entry.get("events")
            if isinstance(raw_events, list):
                self._bmstu_raw_events[name] = [e for e in raw_events if isinstance(e, dict)]

    def _index_teachers(self) -> None:
        disciplines_by_teacher: dict[str, set[str]] = {}
        for lesson_list in self._canonical_lessons.values():
            for lesson in lesson_list:
                if lesson.teacher and lesson.teacher != lesson.room:
                    disciplines_by_teacher.setdefault(lesson.teacher, set()).add(lesson.title)
        for idx, (name, disc) in enumerate(sorted(disciplines_by_teacher.items()), start=1):
            tid = f"teacher-{idx}"
            self._teachers[tid] = TeacherInfo(
                id=tid,
                display_name=name,
                department="ИУ5",
                disciplines=tuple(sorted(disc)),
                office_room_id="637k" if "Горячкин" in name else "322k",
            )

    def list_groups(self, query: str | None = None, limit: int = 50) -> list[GroupInfo]:
        needle = query.strip().lower() if query else ""
        items: list[GroupInfo] = []
        for gid in self._group_order:
            grp = self._groups[gid]
            if not needle or needle in grp.name.lower() or needle in grp.faculty.lower():
                items.append(grp)
                if len(items) >= limit:
                    break
        return items

    def resolve_group(self, name: str) -> GroupInfo | None:
        return self._group_names.get(name) or self._groups_by_normalized_name.get(
            _normalize_group_name(name)
        )

    def get_group(self, group_id: str) -> GroupInfo | None:
        return self._groups.get(group_id)

    def get_lessons(
        self, group_id: str, range_from: datetime, range_to: datetime
    ) -> list[LessonRecord]:
        if group_id in self._canonical_lessons:
            results: list[LessonRecord] = []
            for lesson in self._canonical_lessons[group_id]:
                start_dt = datetime.fromisoformat(lesson.starts_at).astimezone(self._tz)
                if range_from <= start_dt < range_to:
                    results.append(lesson)
            return sorted(results, key=lambda item: item.starts_at)

        raw_events = self._bmstu_raw_events.get(group_id, [])
        expanded: list[LessonRecord] = []
        for ev in raw_events:
            ev_id = str(ev.get("id", ""))
            title = str(ev.get("title", ""))
            start_iso = ev.get("start")
            end_iso = ev.get("end")
            if not (ev_id and title and isinstance(start_iso, str) and isinstance(end_iso, str)):
                continue
            teachers_raw = ev.get("teachers")
            teachers = [str(t) for t in teachers_raw] if isinstance(teachers_raw, list) else None
            expanded.extend(
                expand_recurring_event(
                    event_id=ev_id,
                    group_id=group_id,
                    title=title,
                    start_iso=start_iso,
                    end_iso=end_iso,
                    rrule=ev.get("recurrence") if isinstance(ev.get("recurrence"), str) else None,
                    description=(
                        ev.get("description") if isinstance(ev.get("description"), str) else None
                    ),
                    location=ev.get("location") if isinstance(ev.get("location"), str) else None,
                    teachers=teachers,
                    range_from=range_from,
                    range_to=range_to,
                    tz=self._tz,
                )
            )
        expanded.sort(key=lambda item: (item.starts_at, item.id))
        return expanded

    def get_lesson_by_id(self, lesson_id: str) -> LessonRecord | None:
        for group_lessons in self._canonical_lessons.values():
            for lesson in group_lessons:
                if lesson.id == lesson_id:
                    return lesson
        if ":" in lesson_id:
            base_id, day_part = lesson_id.rsplit(":", 1)
            try:
                day_dt = datetime.fromisoformat(f"{day_part}T00:00:00+03:00").astimezone(self._tz)
            except ValueError:
                return None
            for gid, raw_events in self._bmstu_raw_events.items():
                for ev in raw_events:
                    if str(ev.get("id", "")) == base_id:
                        occ = self.get_lessons(gid, day_dt, day_dt + timedelta(days=1))
                        for item in occ:
                            if item.id == lesson_id:
                                return item
        return None

    def list_rooms(self) -> list[RoomInfo]:
        return list(_CANONICAL_ROOMS)

    def get_room(self, room_id: str) -> RoomInfo | None:
        for room in _CANONICAL_ROOMS:
            if room.id == room_id:
                return room
        return None

    def list_room_lessons(self, room_id: str, day_iso: str) -> list[LessonRecord]:
        room = self.get_room(room_id)
        if room is None:
            return []
        target = _norm_room_token(room.label)
        matches: list[LessonRecord] = []
        for lessons in self._canonical_lessons.values():
            for lesson in lessons:
                if lesson.status == "cancelled" or not lesson.room:
                    continue
                if lesson.starts_at[:10] == day_iso and target in _norm_room_token(lesson.room):
                    matches.append(lesson)
        matches.sort(key=lambda item: item.starts_at)
        return matches

    def list_teachers(self, query: str | None = None) -> list[TeacherInfo]:
        needle = query.strip().lower() if query else ""
        return [
            t
            for t in self._teachers.values()
            if not needle
            or needle in t.display_name.lower()
            or any(needle in d.lower() for d in t.disciplines)
        ]

    def get_teacher(self, teacher_id: str) -> TeacherInfo | None:
        return self._teachers.get(teacher_id)

    def list_retake_slots(self) -> list[RetakeSlot]:
        return list(_RETAKE_SLOTS)

    def list_teams(self) -> list[TeamProfile]:
        return list(_TEAM_PROFILES)

    def list_news(self) -> list[NewsItem]:
        return list(_NEWS_ITEMS)

    def get_news(self, news_id: str) -> NewsItem | None:
        return next((item for item in _NEWS_ITEMS if item.id == news_id), None)

    def list_grades(self, user_id: str, offering_id: str | None = None) -> list[GradeRecord]:
        _ = user_id
        if offering_id:
            return [g for g in _SAMPLE_GRADES if g.offering_id == offering_id]
        return list(_SAMPLE_GRADES)
