"""Transactional SQLite repository for portal_service."""

from __future__ import annotations

import hashlib
import json
import sqlite3
import uuid
from collections.abc import Iterator
from contextlib import contextmanager
from datetime import datetime
from pathlib import Path

from portal_service.domain.errors import ConflictError, ForbiddenError, NotFoundError
from portal_service.domain.models import (
    BookingKind,
    BookingRequestRecord,
    ConversationRecord,
    GroupPostRecord,
    MeetingRecord,
    MessageRecord,
    NoteRecord,
    PersonalEventRecord,
    PersonalTaskRecord,
    PlannerPreferencesRecord,
    PlanProposalItem,
    PlanProposalRecord,
    PlanUnscheduledItem,
    RetakeRequestRecord,
    StudyBlockRecord,
    TaskCategory,
    TaskPriority,
    TaskStatus,
    TicketRecord,
)

_SCHEMA_SQL = """
CREATE TABLE IF NOT EXISTS user_settings (
    user_id TEXT PRIMARY KEY,
    selected_group TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS tasks (
    id TEXT PRIMARY KEY,
    owner_user_id TEXT NOT NULL,
    title TEXT NOT NULL,
    description TEXT NOT NULL,
    due_date TEXT,
    minutes INTEGER NOT NULL,
    priority TEXT NOT NULL,
    category TEXT NOT NULL,
    subject TEXT,
    owner_group TEXT,
    status TEXT NOT NULL,
    done INTEGER NOT NULL,
    reminder_enabled INTEGER NOT NULL DEFAULT 0,
    reminder_offset_minutes INTEGER,
    revision INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS events (
    id TEXT PRIMARY KEY,
    owner_user_id TEXT NOT NULL,
    title TEXT NOT NULL,
    day TEXT NOT NULL,
    start_time TEXT NOT NULL,
    end_time TEXT NOT NULL,
    kind TEXT NOT NULL,
    group_id TEXT,
    busy INTEGER NOT NULL DEFAULT 1,
    revision INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS planner_preferences (
    user_id TEXT PRIMARY KEY,
    start_time TEXT NOT NULL,
    end_time TEXT NOT NULL,
    weekends INTEGER NOT NULL,
    time_zone TEXT NOT NULL,
    revision INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS study_blocks (
    id TEXT PRIMARY KEY,
    owner_user_id TEXT NOT NULL,
    task_id TEXT NOT NULL,
    task_title TEXT NOT NULL,
    day TEXT NOT NULL,
    start_minute INTEGER NOT NULL,
    end_minute INTEGER NOT NULL,
    origin TEXT NOT NULL,
    proposal_id TEXT,
    revision INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS plan_proposals (
    id TEXT PRIMARY KEY,
    owner_user_id TEXT NOT NULL,
    items_json TEXT NOT NULL,
    unscheduled_json TEXT NOT NULL,
    status TEXT NOT NULL,
    revision INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS booking_requests (
    id TEXT PRIMARY KEY,
    author_user_id TEXT NOT NULL,
    author_name TEXT NOT NULL,
    kind TEXT NOT NULL,
    room_id TEXT NOT NULL,
    title TEXT NOT NULL,
    starts_at TEXT NOT NULL,
    ends_at TEXT NOT NULL,
    lesson_id TEXT,
    status TEXT NOT NULL,
    revision INTEGER NOT NULL DEFAULT 1,
    decision_reason TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS idempotency_keys (
    user_id TEXT NOT NULL,
    scope TEXT NOT NULL,
    idem_key TEXT NOT NULL,
    payload_hash TEXT NOT NULL,
    response_json TEXT NOT NULL,
    PRIMARY KEY (user_id, scope, idem_key)
);

CREATE TABLE IF NOT EXISTS notes (
    id TEXT PRIMARY KEY,
    owner_user_id TEXT NOT NULL,
    title TEXT NOT NULL,
    subtitle TEXT NOT NULL,
    text TEXT NOT NULL,
    date TEXT NOT NULL,
    saved INTEGER NOT NULL DEFAULT 0,
    revision INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS conversations (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    title_ru TEXT NOT NULL,
    title_en TEXT NOT NULL,
    initials_ru TEXT NOT NULL,
    initials_en TEXT NOT NULL,
    unread INTEGER NOT NULL DEFAULT 0,
    last_preview_ru TEXT NOT NULL,
    last_preview_en TEXT NOT NULL,
    last_time_ru TEXT NOT NULL,
    last_time_en TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS messages (
    id TEXT PRIMARY KEY,
    conversation_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    seq INTEGER NOT NULL,
    client_message_id TEXT NOT NULL,
    author_user_id TEXT NOT NULL,
    author_name TEXT NOT NULL,
    text TEXT NOT NULL,
    sent_at TEXT NOT NULL,
    own INTEGER NOT NULL,
    attachment_name TEXT,
    UNIQUE (user_id, conversation_id, client_message_id)
);

CREATE TABLE IF NOT EXISTS message_attachments (
    message_id TEXT PRIMARY KEY REFERENCES messages(id) ON DELETE CASCADE,
    content BLOB NOT NULL
);

CREATE TABLE IF NOT EXISTS tickets (
    id TEXT PRIMARY KEY,
    author_user_id TEXT NOT NULL,
    service TEXT NOT NULL,
    location TEXT NOT NULL,
    description TEXT NOT NULL,
    status TEXT NOT NULL,
    created_at TEXT NOT NULL,
    revision INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS retake_requests (
    id TEXT PRIMARY KEY,
    author_user_id TEXT NOT NULL,
    slot_id TEXT NOT NULL,
    group_id TEXT NOT NULL,
    status TEXT NOT NULL,
    revision INTEGER NOT NULL DEFAULT 1,
    UNIQUE (slot_id, group_id)
);

CREATE TABLE IF NOT EXISTS group_posts (
    id TEXT PRIMARY KEY,
    group_id TEXT NOT NULL,
    author_user_id TEXT NOT NULL,
    title TEXT NOT NULL,
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS meetings (
    lesson_id TEXT PRIMARY KEY,
    url TEXT NOT NULL,
    started INTEGER NOT NULL DEFAULT 0,
    updated_at TEXT NOT NULL
);
"""


def _hash_payload(data: object) -> str:
    return hashlib.sha256(json.dumps(data, sort_keys=True).encode("utf-8")).hexdigest()


def _intervals_overlap_iso(a_start: str, a_end: str, b_start: str, b_end: str) -> bool:
    as_dt = datetime.fromisoformat(a_start)
    ae_dt = datetime.fromisoformat(a_end)
    bs_dt = datetime.fromisoformat(b_start)
    be_dt = datetime.fromisoformat(b_end)
    return as_dt < be_dt and bs_dt < ae_dt


class SqlitePortalRepository:
    """SQLite persistence implementing PortalRepository protocol."""

    def __init__(self, db_path: Path) -> None:
        self._db_path = db_path
        db_path.parent.mkdir(parents=True, exist_ok=True)
        with self._connect() as conn:
            conn.executescript(_SCHEMA_SQL)
            cols = {
                str(r["name"]) for r in conn.execute("PRAGMA table_info(conversations)").fetchall()
            }
            if "peer_json" not in cols:
                conn.execute("ALTER TABLE conversations ADD COLUMN peer_json TEXT")
            conn.commit()

    def _connect(self) -> sqlite3.Connection:
        conn = sqlite3.connect(self._db_path, timeout=15.0, isolation_level=None)
        conn.row_factory = sqlite3.Row
        conn.execute("PRAGMA journal_mode=WAL;")
        conn.execute("PRAGMA foreign_keys=ON;")
        return conn

    @contextmanager
    def _tx(self, immediate: bool = False) -> Iterator[sqlite3.Connection]:
        conn = self._connect()
        try:
            conn.execute("BEGIN IMMEDIATE" if immediate else "BEGIN")
            yield conn
            conn.commit()
        except Exception:
            conn.rollback()
            raise
        finally:
            conn.close()

    def check_ready(self) -> None:
        """Verify SQLite database is readable."""
        with self._connect() as conn:
            conn.execute("SELECT 1").fetchone()

    def _ensure_user_seeds(self, conn: sqlite3.Connection, user_id: str) -> None:
        row = conn.execute(
            "SELECT selected_group FROM user_settings WHERE user_id = ?", (user_id,)
        ).fetchone()
        if row is not None:
            return
        conn.execute(
            "INSERT INTO user_settings (user_id, selected_group) VALUES (?, ?)",
            (user_id, "ИУ5-12/4"),
        )
        now = "2026-12-09T10:00:00+03:00"
        seed_tasks = [
            (
                "program",
                "Сдать практику по программированию",
                "Проверить код и прикрепить файл",
                "2026-12-09",
                105,
                "normal",
                "homework",
                None,
                None,
                "todo",
                0,
            ),
            (
                "math",
                "Решить задачи по матанализу",
                "Решить задачи 3–5 из конспекта",
                "2026-12-10",
                75,
                "normal",
                "homework",
                None,
                None,
                "todo",
                0,
            ),
            (
                "seminar",
                "Подготовиться к семинару",
                "Повторить тему и записать вопросы",
                "2026-12-11",
                50,
                "normal",
                "prep",
                None,
                None,
                "todo",
                0,
            ),
            (
                "download",
                "Скачать расписание",
                "Сохранить файл для просмотра офлайн",
                "2026-12-09",
                10,
                "normal",
                "other",
                None,
                None,
                "done",
                1,
            ),
        ]
        for tid, title, desc, due, mins, prio, cat, subj, ogrp, status, done in seed_tasks:
            conn.execute(
                """INSERT INTO tasks (id, owner_user_id, title, description, due_date, minutes,
                   priority, category, subject, owner_group, status, done, revision, created_at, updated_at)
                   VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)""",
                (
                    f"{user_id}:{tid}",
                    user_id,
                    title,
                    desc,
                    due,
                    mins,
                    prio,
                    cat,
                    subj,
                    ogrp,
                    status,
                    done,
                    now,
                    now,
                ),
            )
        seed_notes = [
            (
                "calculus",
                "Математический анализ",
                "Пределы и непрерывность",
                "Повторить свойства пределов\nРазобрать примеры с лекции\nРешить задачи 3–5",
                "2026-12-09",
            ),
            (
                "english",
                "Семинар по английскому",
                "Обсудить тему презентации",
                "Подготовить два варианта темы и примеры для обсуждения.",
                "2026-12-08",
            ),
            (
                "project",
                "Идеи для проекта",
                "Варианты тем и распределение задач",
                "Сверить идеи на встрече группы. Записать, кто за что отвечает.",
                "2026-12-07",
            ),
        ]
        for nid, title, sub, txt, d in seed_notes:
            conn.execute(
                "INSERT INTO notes (id, owner_user_id, title, subtitle, text, date, saved, revision) VALUES (?, ?, ?, ?, ?, ?, 0, 1)",
                (f"{user_id}:{nid}", user_id, title, sub, txt, d),
            )
        seed_convs = [
            (
                "office",
                "Учебный офис",
                "Academic office",
                "УО",
                "AO",
                1,
                "Обновление расписания",
                "Schedule update",
                "10:24",
                "10:24",
            ),
            (
                "tutor",
                "Куратор группы",
                "Group tutor",
                "КГ",
                "GT",
                1,
                "Встреча группы",
                "Group meeting",
                "Вчера",
                "Yesterday",
            ),
            (
                "irina",
                "Ирина Волкова",
                "Ирина Волкова",
                "ИВ",
                "ИВ",
                0,
                "Материалы к семинару",
                "Seminar materials",
                "09:17",
                "09:17",
            ),
        ]
        for cid, tru, ten, iru, ien, unread, pru, pen, time_ru, time_en in seed_convs:
            conn.execute(
                """INSERT INTO conversations (id, user_id, title_ru, title_en, initials_ru, initials_en,
                   unread, last_preview_ru, last_preview_en, last_time_ru, last_time_en)
                   VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
                (
                    f"{user_id}:{cid}",
                    user_id,
                    tru,
                    ten,
                    iru,
                    ien,
                    unread,
                    pru,
                    pen,
                    time_ru,
                    time_en,
                ),
            )
        seed_msgs = [
            (
                "office",
                1,
                "seed-off-1",
                "office",
                "Учебный офис",
                "Занятие по программированию сегодня пройдёт онлайн. Ссылка на конференцию — в разделе «Учёба».",
                "2026-12-09T10:24:00+03:00",
                0,
            ),
            (
                "office",
                2,
                "seed-off-2",
                user_id,
                "Вы",
                "Спасибо, увидел!",
                "2026-12-09T10:26:00+03:00",
                1,
            ),
            (
                "tutor",
                1,
                "seed-tut-1",
                "tutor",
                "Куратор группы",
                "Напоминаю про встречу группы в пятницу после занятий.",
                "2026-12-08T18:40:00+03:00",
                0,
            ),
            (
                "irina",
                1,
                "seed-iri-1",
                "irina",
                "Ирина Волкова",
                "К семинару повторите свойства пределов и разберите задачи 3–5.",
                "2026-12-09T09:17:00+03:00",
                0,
            ),
        ]
        for cid, seq, cmid, aid, aname, txt, sat, own in seed_msgs:
            conn.execute(
                """INSERT INTO messages (id, conversation_id, user_id, seq, client_message_id,
                   author_user_id, author_name, text, sent_at, own)
                   VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
                (
                    str(uuid.uuid4()),
                    f"{user_id}:{cid}",
                    user_id,
                    seq,
                    cmid,
                    aid,
                    aname,
                    txt,
                    sat,
                    own,
                ),
            )

    def get_selected_group(self, user_id: str) -> str:
        with self._tx(immediate=True) as conn:
            self._ensure_user_seeds(conn, user_id)
            row = conn.execute(
                "SELECT selected_group FROM user_settings WHERE user_id = ?", (user_id,)
            ).fetchone()
            return str(row["selected_group"]) if row else "ИУ5-12/4"

    def set_selected_group(self, user_id: str, group_id: str) -> None:
        with self._tx(immediate=True) as conn:
            self._ensure_user_seeds(conn, user_id)
            conn.execute(
                "UPDATE user_settings SET selected_group = ? WHERE user_id = ?",
                (group_id, user_id),
            )

    @staticmethod
    def _row_to_task(row: sqlite3.Row) -> PersonalTaskRecord:
        status_val = str(row["status"])
        status: TaskStatus = (
            "done"
            if status_val == "done"
            else ("inProgress" if status_val == "inProgress" else "todo")
        )
        prio_val = str(row["priority"])
        prio: TaskPriority = (
            "high" if prio_val == "high" else ("low" if prio_val == "low" else "normal")
        )
        cat_val = str(row["category"])
        cat: TaskCategory = (
            "homework" if cat_val == "homework" else ("prep" if cat_val == "prep" else "other")
        )
        return PersonalTaskRecord(
            id=str(row["id"]),
            owner_user_id=str(row["owner_user_id"]),
            title=str(row["title"]),
            description=str(row["description"]),
            due_date=str(row["due_date"]) if row["due_date"] is not None else None,
            minutes=int(row["minutes"]),
            priority=prio,
            category=cat,
            subject=str(row["subject"]) if row["subject"] is not None else None,
            owner_group=str(row["owner_group"]) if row["owner_group"] is not None else None,
            status=status,
            done=bool(row["done"]),
            reminder_enabled=bool(row["reminder_enabled"]),
            reminder_offset_minutes=int(row["reminder_offset_minutes"])
            if row["reminder_offset_minutes"] is not None
            else None,
            revision=int(row["revision"]),
            created_at=str(row["created_at"]),
            updated_at=str(row["updated_at"]),
        )

    def list_tasks(
        self, user_id: str, status: TaskStatus | None = None
    ) -> list[PersonalTaskRecord]:
        with self._tx(immediate=True) as conn:
            self._ensure_user_seeds(conn, user_id)
            if status is not None:
                rows = conn.execute(
                    "SELECT * FROM tasks WHERE owner_user_id = ? AND status = ? ORDER BY due_date ASC, created_at ASC",
                    (user_id, status),
                ).fetchall()
            else:
                rows = conn.execute(
                    "SELECT * FROM tasks WHERE owner_user_id = ? ORDER BY due_date ASC, created_at ASC",
                    (user_id,),
                ).fetchall()
            return [self._row_to_task(r) for r in rows]

    def create_task(
        self,
        *,
        user_id: str,
        title: str,
        description: str,
        due_date: str | None,
        minutes: int,
        priority: TaskPriority,
        category: TaskCategory,
        subject: str | None,
        owner_group: str | None,
        now_iso: str,
    ) -> PersonalTaskRecord:
        tid = f"task-{uuid.uuid4().hex[:12]}"
        with self._tx(immediate=True) as conn:
            self._ensure_user_seeds(conn, user_id)
            conn.execute(
                """INSERT INTO tasks (id, owner_user_id, title, description, due_date, minutes,
                   priority, category, subject, owner_group, status, done, revision, created_at, updated_at)
                   VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'todo', 0, 1, ?, ?)""",
                (
                    tid,
                    user_id,
                    title,
                    description,
                    due_date,
                    minutes,
                    priority,
                    category,
                    subject,
                    owner_group,
                    now_iso,
                    now_iso,
                ),
            )
            row = conn.execute("SELECT * FROM tasks WHERE id = ?", (tid,)).fetchone()
            assert row is not None
            return self._row_to_task(row)

    def get_task(self, task_id: str) -> PersonalTaskRecord | None:
        with self._tx() as conn:
            row = conn.execute("SELECT * FROM tasks WHERE id = ?", (task_id,)).fetchone()
            return self._row_to_task(row) if row else None

    def update_task(
        self,
        *,
        task_id: str,
        user_id: str,
        revision: int | None,
        title: str | None,
        description: str | None,
        due_date: str | None,
        clear_due: bool,
        minutes: int | None,
        priority: TaskPriority | None,
        category: TaskCategory | None,
        subject: str | None,
        done: bool | None,
        reminder_enabled: bool | None,
        reminder_offset_minutes: int | None,
        now_iso: str,
    ) -> PersonalTaskRecord:
        with self._tx(immediate=True) as conn:
            row = conn.execute("SELECT * FROM tasks WHERE id = ?", (task_id,)).fetchone()
            if row is None or str(row["owner_user_id"]) != user_id:
                raise NotFoundError()
            current_rev = int(row["revision"])
            if revision is not None and revision != current_rev:
                raise ConflictError(
                    "concurrent_update",
                    "Задача была изменена. Обновите данные.",
                    "Task was modified concurrently. Refresh and retry.",
                )
            new_done = int(done) if done is not None else int(row["done"])
            new_status = "done" if new_done else "todo"
            new_due = None if clear_due else (due_date if due_date is not None else row["due_date"])
            conn.execute(
                """UPDATE tasks SET title = ?, description = ?, due_date = ?, minutes = ?,
                   priority = ?, category = ?, subject = ?, status = ?, done = ?,
                   reminder_enabled = ?, reminder_offset_minutes = ?,
                   revision = revision + 1, updated_at = ?
                   WHERE id = ?""",
                (
                    title if title is not None else row["title"],
                    description if description is not None else row["description"],
                    new_due,
                    minutes if minutes is not None else row["minutes"],
                    priority if priority is not None else row["priority"],
                    category if category is not None else row["category"],
                    subject if subject is not None else row["subject"],
                    new_status,
                    new_done,
                    int(reminder_enabled)
                    if reminder_enabled is not None
                    else row["reminder_enabled"],
                    reminder_offset_minutes
                    if reminder_offset_minutes is not None
                    else row["reminder_offset_minutes"],
                    now_iso,
                    task_id,
                ),
            )
            if new_done:
                conn.execute(
                    "DELETE FROM study_blocks WHERE task_id = ? AND owner_user_id = ?",
                    (task_id, user_id),
                )
            updated = conn.execute("SELECT * FROM tasks WHERE id = ?", (task_id,)).fetchone()
            assert updated is not None
            return self._row_to_task(updated)

    def delete_task(self, task_id: str, user_id: str) -> None:
        with self._tx(immediate=True) as conn:
            row = conn.execute(
                "SELECT owner_user_id FROM tasks WHERE id = ?", (task_id,)
            ).fetchone()
            if row is None or str(row["owner_user_id"]) != user_id:
                raise NotFoundError()
            conn.execute(
                "DELETE FROM study_blocks WHERE task_id = ? AND owner_user_id = ?",
                (task_id, user_id),
            )
            conn.execute("DELETE FROM tasks WHERE id = ?", (task_id,))

    def list_events(self, user_id: str, group_id: str | None = None) -> list[PersonalEventRecord]:
        with self._tx() as conn:
            if group_id:
                rows = conn.execute(
                    "SELECT * FROM events WHERE owner_user_id = ? OR (kind = 'groupEvent' AND group_id = ?)",
                    (user_id, group_id),
                ).fetchall()
            else:
                rows = conn.execute(
                    "SELECT * FROM events WHERE owner_user_id = ?", (user_id,)
                ).fetchall()
            return [
                PersonalEventRecord(
                    id=str(r["id"]),
                    owner_user_id=str(r["owner_user_id"]),
                    title=str(r["title"]),
                    day=str(r["day"]),
                    start_time=str(r["start_time"]),
                    end_time=str(r["end_time"]),
                    kind="groupEvent" if r["kind"] == "groupEvent" else "personal",
                    group_id=str(r["group_id"]) if r["group_id"] else None,
                    busy=bool(r["busy"]),
                    revision=int(r["revision"]),
                )
                for r in rows
            ]

    def create_event(
        self,
        *,
        user_id: str,
        title: str,
        day: str,
        start_time: str,
        end_time: str,
        kind: str,
        group_id: str | None,
        busy: bool,
    ) -> PersonalEventRecord:
        eid = f"evt-{uuid.uuid4().hex[:12]}"
        with self._tx(immediate=True) as conn:
            conn.execute(
                """INSERT INTO events (id, owner_user_id, title, day, start_time, end_time, kind, group_id, busy, revision)
                   VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1)""",
                (eid, user_id, title, day, start_time, end_time, kind, group_id, int(busy)),
            )
        return PersonalEventRecord(
            id=eid,
            owner_user_id=user_id,
            title=title,
            day=day,
            start_time=start_time,
            end_time=end_time,
            kind="groupEvent" if kind == "groupEvent" else "personal",
            group_id=group_id,
            busy=busy,
            revision=1,
        )

    def delete_event(self, event_id: str, user_id: str) -> None:
        with self._tx(immediate=True) as conn:
            row = conn.execute(
                "SELECT owner_user_id FROM events WHERE id = ?", (event_id,)
            ).fetchone()
            if row is None or str(row["owner_user_id"]) != user_id:
                raise NotFoundError()
            conn.execute("DELETE FROM events WHERE id = ?", (event_id,))

    def get_preferences(self, user_id: str) -> PlannerPreferencesRecord:
        with self._tx() as conn:
            row = conn.execute(
                "SELECT * FROM planner_preferences WHERE user_id = ?", (user_id,)
            ).fetchone()
            if row is None:
                return PlannerPreferencesRecord(
                    user_id=user_id,
                    start_time="17:20",
                    end_time="20:00",
                    weekends=True,
                    time_zone="Europe/Moscow",
                    revision=1,
                )
            return PlannerPreferencesRecord(
                user_id=user_id,
                start_time=str(row["start_time"]),
                end_time=str(row["end_time"]),
                weekends=bool(row["weekends"]),
                time_zone=str(row["time_zone"]),
                revision=int(row["revision"]),
            )

    def save_preferences(
        self,
        *,
        user_id: str,
        start_time: str,
        end_time: str,
        weekends: bool,
        time_zone: str,
    ) -> PlannerPreferencesRecord:
        with self._tx(immediate=True) as conn:
            conn.execute(
                """INSERT INTO planner_preferences (user_id, start_time, end_time, weekends, time_zone, revision)
                   VALUES (?, ?, ?, ?, ?, 1)
                   ON CONFLICT(user_id) DO UPDATE SET
                   start_time = excluded.start_time,
                   end_time = excluded.end_time,
                   weekends = excluded.weekends,
                   time_zone = excluded.time_zone,
                   revision = planner_preferences.revision + 1""",
                (user_id, start_time, end_time, int(weekends), time_zone),
            )
            row = conn.execute(
                "SELECT * FROM planner_preferences WHERE user_id = ?", (user_id,)
            ).fetchone()
            assert row is not None
            return PlannerPreferencesRecord(
                user_id=user_id,
                start_time=str(row["start_time"]),
                end_time=str(row["end_time"]),
                weekends=bool(row["weekends"]),
                time_zone=str(row["time_zone"]),
                revision=int(row["revision"]),
            )

    def list_study_blocks(self, user_id: str) -> list[StudyBlockRecord]:
        with self._tx() as conn:
            rows = conn.execute(
                "SELECT * FROM study_blocks WHERE owner_user_id = ? ORDER BY day ASC, start_minute ASC",
                (user_id,),
            ).fetchall()
            return [
                StudyBlockRecord(
                    id=str(r["id"]),
                    owner_user_id=str(r["owner_user_id"]),
                    task_id=str(r["task_id"]),
                    task_title=str(r["task_title"]),
                    day=str(r["day"]),
                    start_minute=int(r["start_minute"]),
                    end_minute=int(r["end_minute"]),
                    origin="proposal" if r["origin"] == "proposal" else "manual",
                    proposal_id=str(r["proposal_id"]) if r["proposal_id"] else None,
                    revision=int(r["revision"]),
                )
                for r in rows
            ]

    def delete_study_block(self, block_id: str, user_id: str) -> None:
        with self._tx(immediate=True) as conn:
            row = conn.execute(
                "SELECT owner_user_id FROM study_blocks WHERE id = ?", (block_id,)
            ).fetchone()
            if row is None or str(row["owner_user_id"]) != user_id:
                raise NotFoundError()
            conn.execute("DELETE FROM study_blocks WHERE id = ?", (block_id,))

    def replace_proposal_study_blocks(self, user_id: str) -> None:
        with self._tx(immediate=True) as conn:
            conn.execute(
                "DELETE FROM study_blocks WHERE owner_user_id = ? AND origin = 'proposal'",
                (user_id,),
            )

    def save_proposal(
        self,
        *,
        user_id: str,
        items: tuple[PlanProposalItem, ...],
        unscheduled: tuple[PlanUnscheduledItem, ...],
        now_iso: str,
    ) -> PlanProposalRecord:
        pid = f"prop-{uuid.uuid4().hex[:12]}"
        items_payload = [
            {
                "itemId": i.item_id,
                "taskId": i.task_id,
                "taskTitle": i.task_title,
                "day": i.day,
                "startMinute": i.start_minute,
                "endMinute": i.end_minute,
            }
            for i in items
        ]
        unscheduled_payload = [
            {"taskId": u.task_id, "taskTitle": u.task_title, "minutes": u.minutes}
            for u in unscheduled
        ]
        with self._tx(immediate=True) as conn:
            conn.execute(
                """INSERT INTO plan_proposals (id, owner_user_id, items_json, unscheduled_json, status, revision, created_at)
                   VALUES (?, ?, ?, ?, 'draft', 1, ?)""",
                (pid, user_id, json.dumps(items_payload), json.dumps(unscheduled_payload), now_iso),
            )
        return PlanProposalRecord(
            id=pid,
            owner_user_id=user_id,
            items=items,
            unscheduled=unscheduled,
            status="draft",
            revision=1,
            created_at=now_iso,
        )

    def confirm_proposal(
        self,
        *,
        proposal_id: str,
        user_id: str,
        revision: int,
        item_ids: list[str],
        idempotency_key: str | None,
    ) -> list[StudyBlockRecord]:
        body_hash = _hash_payload(
            {"proposalId": proposal_id, "revision": revision, "itemIds": item_ids}
        )
        with self._tx(immediate=True) as conn:
            if idempotency_key:
                idem = conn.execute(
                    "SELECT payload_hash, response_json FROM idempotency_keys WHERE user_id = ? AND scope = ? AND idem_key = ?",
                    (user_id, "proposal_confirm", idempotency_key),
                ).fetchone()
                if idem is not None:
                    if str(idem["payload_hash"]) != body_hash:
                        raise ConflictError(
                            "idempotency_conflict",
                            "Ключ повтора использован с другими параметрами.",
                            "Idempotency-Key was reused with a different payload.",
                        )
                    saved_ids: list[str] = json.loads(str(idem["response_json"]))
                    rows = conn.execute(
                        "SELECT * FROM study_blocks WHERE owner_user_id = ? AND proposal_id = ?",
                        (user_id, proposal_id),
                    ).fetchall()
                    return [
                        StudyBlockRecord(
                            id=str(r["id"]),
                            owner_user_id=user_id,
                            task_id=str(r["task_id"]),
                            task_title=str(r["task_title"]),
                            day=str(r["day"]),
                            start_minute=int(r["start_minute"]),
                            end_minute=int(r["end_minute"]),
                            origin="proposal",
                            proposal_id=proposal_id,
                            revision=int(r["revision"]),
                        )
                        for r in rows
                        if str(r["id"]) in saved_ids
                    ]

            prop_row = conn.execute(
                "SELECT * FROM plan_proposals WHERE id = ?", (proposal_id,)
            ).fetchone()
            if prop_row is None or str(prop_row["owner_user_id"]) != user_id:
                raise NotFoundError()
            if int(prop_row["revision"]) != revision:
                raise ConflictError(
                    "concurrent_update",
                    "Предложение плана устарело. Пересчитайте план.",
                    "Plan proposal revision is stale. Recalculate and retry.",
                )
            raw_items = json.loads(str(prop_row["items_json"]))
            selected = [it for it in raw_items if not item_ids or it["itemId"] in item_ids]

            conn.execute(
                "DELETE FROM study_blocks WHERE owner_user_id = ? AND origin = 'proposal'",
                (user_id,),
            )

            created_blocks: list[StudyBlockRecord] = []
            for it in selected:
                bid = f"blk-{uuid.uuid4().hex[:12]}"
                conn.execute(
                    """INSERT INTO study_blocks (id, owner_user_id, task_id, task_title, day, start_minute, end_minute, origin, proposal_id, revision)
                       VALUES (?, ?, ?, ?, ?, ?, ?, 'proposal', ?, 1)""",
                    (
                        bid,
                        user_id,
                        it["taskId"],
                        it["taskTitle"],
                        it["day"],
                        it["startMinute"],
                        it["endMinute"],
                        proposal_id,
                    ),
                )
                created_blocks.append(
                    StudyBlockRecord(
                        id=bid,
                        owner_user_id=user_id,
                        task_id=str(it["taskId"]),
                        task_title=str(it["taskTitle"]),
                        day=str(it["day"]),
                        start_minute=int(it["startMinute"]),
                        end_minute=int(it["endMinute"]),
                        origin="proposal",
                        proposal_id=proposal_id,
                        revision=1,
                    )
                )
            conn.execute(
                "UPDATE plan_proposals SET status = 'confirmed', revision = revision + 1 WHERE id = ?",
                (proposal_id,),
            )
            if idempotency_key:
                conn.execute(
                    "INSERT INTO idempotency_keys (user_id, scope, idem_key, payload_hash, response_json) VALUES (?, ?, ?, ?, ?)",
                    (
                        user_id,
                        "proposal_confirm",
                        idempotency_key,
                        body_hash,
                        json.dumps([b.id for b in created_blocks]),
                    ),
                )
            return created_blocks

    @staticmethod
    def _row_to_booking(row: sqlite3.Row) -> BookingRequestRecord:
        kind: BookingKind = "transfer" if row["kind"] == "transfer" else "booking"
        st = str(row["status"])
        status = (
            st if st in ("pending", "approved", "rejected", "cancelled", "conflict") else "pending"
        )
        return BookingRequestRecord(
            id=str(row["id"]),
            author_user_id=str(row["author_user_id"]),
            author_name=str(row["author_name"]),
            kind=kind,
            room_id=str(row["room_id"]),
            title=str(row["title"]),
            starts_at=str(row["starts_at"]),
            ends_at=str(row["ends_at"]),
            lesson_id=str(row["lesson_id"]) if row["lesson_id"] else None,
            status=status,  # type: ignore[arg-type]
            revision=int(row["revision"]),
            decision_reason=str(row["decision_reason"]) if row["decision_reason"] else None,
            created_at=str(row["created_at"]),
            updated_at=str(row["updated_at"]),
        )

    def list_bookings(self, user_id: str, role: str) -> list[BookingRequestRecord]:
        with self._tx() as conn:
            if role == "admin":
                rows = conn.execute(
                    "SELECT * FROM booking_requests ORDER BY created_at DESC"
                ).fetchall()
            else:
                rows = conn.execute(
                    "SELECT * FROM booking_requests WHERE author_user_id = ? ORDER BY created_at DESC",
                    (user_id,),
                ).fetchall()
            return [self._row_to_booking(r) for r in rows]

    def get_booking(self, request_id: str) -> BookingRequestRecord | None:
        with self._tx() as conn:
            row = conn.execute(
                "SELECT * FROM booking_requests WHERE id = ?", (request_id,)
            ).fetchone()
            return self._row_to_booking(row) if row else None

    def list_approved_bookings_for_room(
        self, room_id: str, day_iso: str
    ) -> list[BookingRequestRecord]:
        with self._tx() as conn:
            rows = conn.execute(
                "SELECT * FROM booking_requests WHERE room_id = ? AND status = 'approved'",
                (room_id,),
            ).fetchall()
            return [
                self._row_to_booking(r) for r in rows if str(r["starts_at"]).startswith(day_iso)
            ]

    def create_booking(
        self,
        *,
        user_id: str,
        author_name: str,
        kind: BookingKind,
        room_id: str,
        title: str,
        starts_at: str,
        ends_at: str,
        lesson_id: str | None,
        idempotency_key: str | None,
        now_iso: str,
    ) -> tuple[BookingRequestRecord, bool]:
        payload_hash = _hash_payload(
            {
                "kind": kind,
                "roomId": room_id,
                "title": title,
                "startsAt": starts_at,
                "endsAt": ends_at,
                "lessonId": lesson_id,
            }
        )
        with self._tx(immediate=True) as conn:
            if idempotency_key:
                idem = conn.execute(
                    "SELECT payload_hash, response_json FROM idempotency_keys WHERE user_id = ? AND scope = ? AND idem_key = ?",
                    (user_id, "booking_create", idempotency_key),
                ).fetchone()
                if idem is not None:
                    if str(idem["payload_hash"]) != payload_hash:
                        raise ConflictError(
                            "idempotency_conflict",
                            "Ключ повтора уже использован для другой заявки.",
                            "Idempotency-Key was reused with a different request payload.",
                        )
                    req_id = str(json.loads(str(idem["response_json"]))["id"])
                    existing = conn.execute(
                        "SELECT * FROM booking_requests WHERE id = ?", (req_id,)
                    ).fetchone()
                    if existing is None:
                        raise NotFoundError()
                    return self._row_to_booking(existing), False

            rid = f"req-{uuid.uuid4().hex[:12]}"
            conn.execute(
                """INSERT INTO booking_requests (id, author_user_id, author_name, kind, room_id, title,
                   starts_at, ends_at, lesson_id, status, revision, decision_reason, created_at, updated_at)
                   VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', 1, NULL, ?, ?)""",
                (
                    rid,
                    user_id,
                    author_name,
                    kind,
                    room_id,
                    title,
                    starts_at,
                    ends_at,
                    lesson_id,
                    now_iso,
                    now_iso,
                ),
            )
            if idempotency_key:
                conn.execute(
                    "INSERT INTO idempotency_keys (user_id, scope, idem_key, payload_hash, response_json) VALUES (?, ?, ?, ?, ?)",
                    (
                        user_id,
                        "booking_create",
                        idempotency_key,
                        payload_hash,
                        json.dumps({"id": rid}),
                    ),
                )
            row = conn.execute("SELECT * FROM booking_requests WHERE id = ?", (rid,)).fetchone()
            assert row is not None
            return self._row_to_booking(row), True

    def decide_booking(
        self,
        *,
        request_id: str,
        decision: str,
        revision: int,
        idempotency_key: str | None,
        actor_user_id: str,
        catalog_conflicts_fn: object,
        now_iso: str,
    ) -> BookingRequestRecord:
        payload_hash = _hash_payload(
            {"requestId": request_id, "decision": decision, "revision": revision}
        )
        with self._tx(immediate=True) as conn:
            if idempotency_key:
                idem = conn.execute(
                    "SELECT payload_hash, response_json FROM idempotency_keys WHERE user_id = ? AND scope = ? AND idem_key = ?",
                    (actor_user_id, f"booking_decide:{request_id}", idempotency_key),
                ).fetchone()
                if idem is not None:
                    if str(idem["payload_hash"]) != payload_hash:
                        raise ConflictError(
                            "idempotency_conflict",
                            "Ключ повтора уже использован для другого решения.",
                            "Idempotency-Key was reused with a different decision payload.",
                        )
                    existing = conn.execute(
                        "SELECT * FROM booking_requests WHERE id = ?", (request_id,)
                    ).fetchone()
                    if existing is None:
                        raise NotFoundError()
                    return self._row_to_booking(existing)

            row = conn.execute(
                "SELECT * FROM booking_requests WHERE id = ?", (request_id,)
            ).fetchone()
            if row is None:
                raise NotFoundError()
            if int(row["revision"]) != revision:
                raise ConflictError(
                    "concurrent_update",
                    "Заявка была обновлена. Перечитайте статус.",
                    "Request revision is stale. Reload and try again.",
                )
            if str(row["status"]) != "pending":
                raise ConflictError(
                    "concurrent_update",
                    "Решение по этой заявке уже принято.",
                    "This booking request has already been finalized.",
                )

            if decision == "reject":
                conn.execute(
                    "UPDATE booking_requests SET status = 'rejected', revision = revision + 1, updated_at = ? WHERE id = ?",
                    (now_iso, request_id),
                )
            else:
                room_id = str(row["room_id"])
                starts_at = str(row["starts_at"])
                ends_at = str(row["ends_at"])
                has_catalog_conflict = bool(
                    callable(catalog_conflicts_fn)
                    and catalog_conflicts_fn(room_id, starts_at, ends_at)
                )
                approved_rows = conn.execute(
                    "SELECT id, starts_at, ends_at FROM booking_requests WHERE room_id = ? AND status = 'approved' AND id != ?",
                    (room_id, request_id),
                ).fetchall()
                has_booking_conflict = any(
                    _intervals_overlap_iso(
                        starts_at, ends_at, str(r["starts_at"]), str(r["ends_at"])
                    )
                    for r in approved_rows
                )
                if has_catalog_conflict or has_booking_conflict:
                    conn.execute(
                        """UPDATE booking_requests SET status = 'conflict',
                           decision_reason = 'Аудитория занята в выбранное время.',
                           revision = revision + 1, updated_at = ? WHERE id = ?""",
                        (now_iso, request_id),
                    )
                    conn.commit()
                    raise ConflictError(
                        "room_unavailable",
                        "Аудитория занята в выбранное время.",
                        "The room is already occupied during the requested interval.",
                        fields={"roomId": "unavailable"},
                    )
                conn.execute(
                    "UPDATE booking_requests SET status = 'approved', decision_reason = NULL, revision = revision + 1, updated_at = ? WHERE id = ?",
                    (now_iso, request_id),
                )

            if idempotency_key:
                conn.execute(
                    "INSERT INTO idempotency_keys (user_id, scope, idem_key, payload_hash, response_json) VALUES (?, ?, ?, ?, ?)",
                    (
                        actor_user_id,
                        f"booking_decide:{request_id}",
                        idempotency_key,
                        payload_hash,
                        json.dumps({"id": request_id}),
                    ),
                )
            updated = conn.execute(
                "SELECT * FROM booking_requests WHERE id = ?", (request_id,)
            ).fetchone()
            assert updated is not None
            return self._row_to_booking(updated)

    def cancel_booking(
        self,
        *,
        request_id: str,
        user_id: str,
        revision: int,
        idempotency_key: str | None,
        now_iso: str,
    ) -> BookingRequestRecord:
        payload_hash = _hash_payload({"requestId": request_id, "revision": revision})
        with self._tx(immediate=True) as conn:
            if idempotency_key:
                idem = conn.execute(
                    "SELECT payload_hash FROM idempotency_keys WHERE user_id = ? AND scope = ? AND idem_key = ?",
                    (user_id, f"booking_cancel:{request_id}", idempotency_key),
                ).fetchone()
                if idem is not None:
                    if str(idem["payload_hash"]) != payload_hash:
                        raise ConflictError(
                            "idempotency_conflict",
                            "Ключ повтора использован с другой ревизией.",
                            "Idempotency-Key reused with different revision.",
                        )
                    existing = conn.execute(
                        "SELECT * FROM booking_requests WHERE id = ?", (request_id,)
                    ).fetchone()
                    if existing is None:
                        raise NotFoundError()
                    return self._row_to_booking(existing)

            row = conn.execute(
                "SELECT * FROM booking_requests WHERE id = ?", (request_id,)
            ).fetchone()
            if row is None:
                raise NotFoundError()
            if str(row["author_user_id"]) != user_id:
                raise ForbiddenError()
            if int(row["revision"]) != revision or str(row["status"]) != "pending":
                raise ConflictError(
                    "concurrent_update",
                    "Невозможно отменить заявку в текущем состоянии.",
                    "Cannot cancel request in its current state or stale revision.",
                )
            conn.execute(
                "UPDATE booking_requests SET status = 'cancelled', revision = revision + 1, updated_at = ? WHERE id = ?",
                (now_iso, request_id),
            )
            if idempotency_key:
                conn.execute(
                    "INSERT INTO idempotency_keys (user_id, scope, idem_key, payload_hash, response_json) VALUES (?, ?, ?, ?, ?)",
                    (
                        user_id,
                        f"booking_cancel:{request_id}",
                        idempotency_key,
                        payload_hash,
                        json.dumps({"id": request_id}),
                    ),
                )
            updated = conn.execute(
                "SELECT * FROM booking_requests WHERE id = ?", (request_id,)
            ).fetchone()
            assert updated is not None
            return self._row_to_booking(updated)

    def list_notes(self, user_id: str) -> list[NoteRecord]:
        with self._tx(immediate=True) as conn:
            self._ensure_user_seeds(conn, user_id)
            rows = conn.execute(
                "SELECT * FROM notes WHERE owner_user_id = ? ORDER BY saved DESC, date DESC",
                (user_id,),
            ).fetchall()
            return [
                NoteRecord(
                    id=str(r["id"]),
                    owner_user_id=user_id,
                    title=str(r["title"]),
                    subtitle=str(r["subtitle"]),
                    text=str(r["text"]),
                    date=str(r["date"]),
                    saved=bool(r["saved"]),
                    revision=int(r["revision"]),
                )
                for r in rows
            ]

    def create_note(
        self, *, user_id: str, title: str, subtitle: str, text: str, date_iso: str
    ) -> NoteRecord:
        nid = f"note-{uuid.uuid4().hex[:12]}"
        with self._tx(immediate=True) as conn:
            self._ensure_user_seeds(conn, user_id)
            conn.execute(
                "INSERT INTO notes (id, owner_user_id, title, subtitle, text, date, saved, revision) VALUES (?, ?, ?, ?, ?, ?, 0, 1)",
                (nid, user_id, title, subtitle, text, date_iso),
            )
        return NoteRecord(
            id=nid,
            owner_user_id=user_id,
            title=title,
            subtitle=subtitle,
            text=text,
            date=date_iso,
            saved=False,
            revision=1,
        )

    def update_note(
        self,
        *,
        note_id: str,
        user_id: str,
        title: str | None,
        subtitle: str | None,
        text: str | None,
        saved: bool | None,
    ) -> NoteRecord:
        with self._tx(immediate=True) as conn:
            row = conn.execute("SELECT * FROM notes WHERE id = ?", (note_id,)).fetchone()
            if row is None or str(row["owner_user_id"]) != user_id:
                raise NotFoundError()
            conn.execute(
                """UPDATE notes SET title = ?, subtitle = ?, text = ?, saved = ?, revision = revision + 1 WHERE id = ?""",
                (
                    title if title is not None else row["title"],
                    subtitle if subtitle is not None else row["subtitle"],
                    text if text is not None else row["text"],
                    int(saved) if saved is not None else row["saved"],
                    note_id,
                ),
            )
            u = conn.execute("SELECT * FROM notes WHERE id = ?", (note_id,)).fetchone()
            assert u is not None
            return NoteRecord(
                id=str(u["id"]),
                owner_user_id=user_id,
                title=str(u["title"]),
                subtitle=str(u["subtitle"]),
                text=str(u["text"]),
                date=str(u["date"]),
                saved=bool(u["saved"]),
                revision=int(u["revision"]),
            )

    def delete_note(self, note_id: str, user_id: str) -> None:
        with self._tx(immediate=True) as conn:
            row = conn.execute(
                "SELECT owner_user_id FROM notes WHERE id = ?", (note_id,)
            ).fetchone()
            if row is None or str(row["owner_user_id"]) != user_id:
                raise NotFoundError()
            conn.execute("DELETE FROM notes WHERE id = ?", (note_id,))

    def list_conversations(self, user_id: str) -> list[ConversationRecord]:
        with self._tx(immediate=True) as conn:
            self._ensure_user_seeds(conn, user_id)
            rows = conn.execute(
                "SELECT * FROM conversations WHERE user_id = ? ORDER BY rowid ASC", (user_id,)
            ).fetchall()
            return [self._row_to_conversation(r) for r in rows]

    @staticmethod
    def _row_to_conversation(row: sqlite3.Row) -> ConversationRecord:
        peer_raw = row["peer_json"]
        peer: dict[str, object] | None = None
        if isinstance(peer_raw, str) and peer_raw:
            parsed = json.loads(peer_raw)
            if isinstance(parsed, dict):
                peer = parsed
        return ConversationRecord(
            id=str(row["id"]),
            title_ru=str(row["title_ru"]),
            title_en=str(row["title_en"]),
            initials_ru=str(row["initials_ru"]),
            initials_en=str(row["initials_en"]),
            unread=bool(row["unread"]),
            last_preview_ru=str(row["last_preview_ru"]),
            last_preview_en=str(row["last_preview_en"]),
            last_time_ru=str(row["last_time_ru"]),
            last_time_en=str(row["last_time_en"]),
            peer=peer,
        )

    def open_direct_conversation(
        self, *, user_id: str, peer: dict[str, object], now_iso: str
    ) -> ConversationRecord:
        peer_id = str(peer["id"]).strip()
        full_name = str(peer["fullName"]).strip()
        words = [part for part in full_name.split() if part]
        initials = "".join(word[0].upper() for word in words[:2]) or full_name[:2].upper()
        conv_id = f"{user_id}:dm:{peer_id}"
        peer_json = json.dumps(peer, ensure_ascii=False)
        short_time = now_iso[11:16] if len(now_iso) >= 16 else "12:00"
        with self._tx(immediate=True) as conn:
            self._ensure_user_seeds(conn, user_id)
            existing = conn.execute(
                "SELECT * FROM conversations WHERE user_id = ? AND id = ?",
                (user_id, conv_id),
            ).fetchone()
            if existing is not None:
                conn.execute(
                    """UPDATE conversations
                       SET title_ru = ?, title_en = ?, initials_ru = ?, initials_en = ?, peer_json = ?
                       WHERE user_id = ? AND id = ?""",
                    (full_name, full_name, initials, initials, peer_json, user_id, conv_id),
                )
                refreshed = conn.execute(
                    "SELECT * FROM conversations WHERE user_id = ? AND id = ?",
                    (user_id, conv_id),
                ).fetchone()
                assert refreshed is not None
                return self._row_to_conversation(refreshed)
            conn.execute(
                """INSERT INTO conversations (id, user_id, title_ru, title_en, initials_ru, initials_en,
                   unread, last_preview_ru, last_preview_en, last_time_ru, last_time_en, peer_json)
                   VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?)""",
                (
                    conv_id,
                    user_id,
                    full_name,
                    full_name,
                    initials,
                    initials,
                    "Новый диалог",
                    "New conversation",
                    short_time,
                    short_time,
                    peer_json,
                ),
            )
            created = conn.execute(
                "SELECT * FROM conversations WHERE user_id = ? AND id = ?",
                (user_id, conv_id),
            ).fetchone()
            assert created is not None
            return self._row_to_conversation(created)

    def list_messages(self, user_id: str, conversation_id: str) -> list[MessageRecord]:
        with self._tx(immediate=True) as conn:
            self._ensure_user_seeds(conn, user_id)
            conv = conn.execute(
                "SELECT id FROM conversations WHERE user_id = ? AND id = ?",
                (user_id, conversation_id),
            ).fetchone()
            if conv is None:
                raise NotFoundError()
            rows = conn.execute(
                "SELECT * FROM messages WHERE user_id = ? AND conversation_id = ? ORDER BY seq ASC",
                (user_id, conversation_id),
            ).fetchall()
            return [
                MessageRecord(
                    id=str(r["id"]),
                    conversation_id=conversation_id,
                    seq=int(r["seq"]),
                    client_message_id=str(r["client_message_id"]),
                    author_user_id=str(r["author_user_id"]),
                    author_name=str(r["author_name"]),
                    text=str(r["text"]),
                    sent_at=str(r["sent_at"]),
                    own=bool(r["own"]),
                    attachment_name=str(r["attachment_name"]) if r["attachment_name"] else None,
                )
                for r in rows
            ]

    def send_message(
        self,
        *,
        user_id: str,
        user_name: str,
        conversation_id: str,
        client_message_id: str,
        text: str,
        sent_at: str,
        attachment_name: str | None,
        attachment: bytes | None = None,
    ) -> tuple[MessageRecord, str]:
        with self._tx(immediate=True) as conn:
            self._ensure_user_seeds(conn, user_id)
            conv = conn.execute(
                "SELECT id FROM conversations WHERE user_id = ? AND id = ?",
                (user_id, conversation_id),
            ).fetchone()
            if conv is None:
                raise NotFoundError()
            existing = conn.execute(
                "SELECT * FROM messages WHERE user_id = ? AND conversation_id = ? AND client_message_id = ?",
                (user_id, conversation_id, client_message_id),
            ).fetchone()
            if existing is not None:
                saved_file = conn.execute(
                    "SELECT content FROM message_attachments WHERE message_id = ?",
                    (existing["id"],),
                ).fetchone()
                saved_content = bytes(saved_file["content"]) if saved_file else None
                if (
                    str(existing["text"]) != text
                    or existing["attachment_name"] != attachment_name
                    or saved_content != attachment
                ):
                    raise ConflictError(
                        "message_conflict",
                        "Идентификатор сообщения использован с другим содержимым.",
                        "clientMessageId was already used with different content.",
                    )
                msg = MessageRecord(
                    id=str(existing["id"]),
                    conversation_id=conversation_id,
                    seq=int(existing["seq"]),
                    client_message_id=client_message_id,
                    author_user_id=str(existing["author_user_id"]),
                    author_name=str(existing["author_name"]),
                    text=str(existing["text"]),
                    sent_at=str(existing["sent_at"]),
                    own=bool(existing["own"]),
                    attachment_name=str(existing["attachment_name"])
                    if existing["attachment_name"]
                    else None,
                )
                return msg, f"cmd-{msg.id}"

            seq_row = conn.execute(
                "SELECT COALESCE(MAX(seq), 0) AS max_seq FROM messages WHERE user_id = ? AND conversation_id = ?",
                (user_id, conversation_id),
            ).fetchone()
            next_seq = int(seq_row["max_seq"]) + 1 if seq_row else 1
            mid = str(uuid.uuid4())
            conn.execute(
                """INSERT INTO messages (id, conversation_id, user_id, seq, client_message_id,
                   author_user_id, author_name, text, sent_at, own, attachment_name)
                   VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)""",
                (
                    mid,
                    conversation_id,
                    user_id,
                    next_seq,
                    client_message_id,
                    user_id,
                    user_name,
                    text,
                    sent_at,
                    attachment_name,
                ),
            )
            if attachment is not None:
                conn.execute(
                    "INSERT INTO message_attachments (message_id, content) VALUES (?, ?)",
                    (mid, attachment),
                )
            short_time = sent_at[11:16] if len(sent_at) >= 16 else "12:00"
            preview = text or (attachment_name or "")
            conn.execute(
                "UPDATE conversations SET unread = 0, last_preview_ru = ?, last_preview_en = ?, last_time_ru = ?, last_time_en = ? WHERE user_id = ? AND id = ?",
                (preview, preview, short_time, short_time, user_id, conversation_id),
            )
            msg = MessageRecord(
                id=mid,
                conversation_id=conversation_id,
                seq=next_seq,
                client_message_id=client_message_id,
                author_user_id=user_id,
                author_name=user_name,
                text=text,
                sent_at=sent_at,
                own=True,
                attachment_name=attachment_name,
            )
            return msg, f"cmd-{mid}"

    def get_message_attachment(
        self, user_id: str, conversation_id: str, message_id: str
    ) -> tuple[str, bytes]:
        with self._tx() as conn:
            row = conn.execute(
                """SELECT m.attachment_name, a.content FROM messages m
                   JOIN message_attachments a ON a.message_id = m.id
                   WHERE m.user_id = ? AND m.conversation_id = ? AND m.id = ?""",
                (user_id, conversation_id, message_id),
            ).fetchone()
            if row is None:
                raise NotFoundError()
            return str(row["attachment_name"]), bytes(row["content"])

    def mark_conversation_read(self, user_id: str, conversation_id: str) -> None:
        with self._tx(immediate=True) as conn:
            conn.execute(
                "UPDATE conversations SET unread = 0 WHERE user_id = ? AND id = ?",
                (user_id, conversation_id),
            )

    def list_tickets(self, user_id: str, role: str) -> list[TicketRecord]:
        with self._tx() as conn:
            if role == "admin":
                rows = conn.execute("SELECT * FROM tickets ORDER BY created_at DESC").fetchall()
            else:
                rows = conn.execute(
                    "SELECT * FROM tickets WHERE author_user_id = ? ORDER BY created_at DESC",
                    (user_id,),
                ).fetchall()
            return [
                TicketRecord(
                    id=str(r["id"]),
                    author_user_id=str(r["author_user_id"]),
                    service=str(r["service"]),
                    location=str(r["location"]),
                    description=str(r["description"]),
                    status=r["status"],
                    created_at=str(r["created_at"]),
                    revision=int(r["revision"]),
                )
                for r in rows
            ]

    def create_ticket(
        self, *, user_id: str, service: str, location: str, description: str, now_iso: str
    ) -> TicketRecord:
        tid = f"tkt-{uuid.uuid4().hex[:10]}"
        with self._tx(immediate=True) as conn:
            conn.execute(
                """INSERT INTO tickets (id, author_user_id, service, location, description, status, created_at, revision)
                   VALUES (?, ?, ?, ?, ?, 'pending', ?, 1)""",
                (tid, user_id, service, location, description, now_iso),
            )
        return TicketRecord(
            id=tid,
            author_user_id=user_id,
            service=service,
            location=location,
            description=description,
            status="pending",
            created_at=now_iso,
            revision=1,
        )

    def list_retake_requests(self, group_id: str) -> list[RetakeRequestRecord]:
        with self._tx() as conn:
            rows = conn.execute(
                "SELECT * FROM retake_requests WHERE group_id = ?", (group_id,)
            ).fetchall()
            return [
                RetakeRequestRecord(
                    id=str(r["id"]),
                    author_user_id=str(r["author_user_id"]),
                    slot_id=str(r["slot_id"]),
                    group_id=str(r["group_id"]),
                    status=r["status"],
                    revision=int(r["revision"]),
                )
                for r in rows
            ]

    def create_retake_request(
        self, *, user_id: str, slot_id: str, group_id: str
    ) -> RetakeRequestRecord:
        with self._tx(immediate=True) as conn:
            existing = conn.execute(
                "SELECT * FROM retake_requests WHERE slot_id = ? AND group_id = ?",
                (slot_id, group_id),
            ).fetchone()
            if existing is not None:
                if str(existing["status"]) != "rejected":
                    raise ConflictError(
                        "already_requested",
                        "Заявка на эту пересдачу уже подана.",
                        "A retake request for this slot is already submitted.",
                    )
                conn.execute(
                    "UPDATE retake_requests SET status = 'pending', revision = revision + 1 WHERE id = ?",
                    (existing["id"],),
                )
                rid = str(existing["id"])
            else:
                rid = f"ret-{uuid.uuid4().hex[:10]}"
                conn.execute(
                    "INSERT INTO retake_requests (id, author_user_id, slot_id, group_id, status, revision) VALUES (?, ?, ?, ?, 'pending', 1)",
                    (rid, user_id, slot_id, group_id),
                )
            row = conn.execute("SELECT * FROM retake_requests WHERE id = ?", (rid,)).fetchone()
            assert row is not None
            return RetakeRequestRecord(
                id=str(row["id"]),
                author_user_id=str(row["author_user_id"]),
                slot_id=str(row["slot_id"]),
                group_id=str(row["group_id"]),
                status=row["status"],
                revision=int(row["revision"]),
            )

    def decide_retake_request(self, *, request_id: str, decision: str) -> RetakeRequestRecord:
        new_status = "approved" if decision == "approve" else "rejected"
        with self._tx(immediate=True) as conn:
            row = conn.execute(
                "SELECT * FROM retake_requests WHERE id = ?", (request_id,)
            ).fetchone()
            if row is None:
                raise NotFoundError()
            conn.execute(
                "UPDATE retake_requests SET status = ?, revision = revision + 1 WHERE id = ?",
                (new_status, request_id),
            )
            u = conn.execute("SELECT * FROM retake_requests WHERE id = ?", (request_id,)).fetchone()
            assert u is not None
            return RetakeRequestRecord(
                id=str(u["id"]),
                author_user_id=str(u["author_user_id"]),
                slot_id=str(u["slot_id"]),
                group_id=str(u["group_id"]),
                status=u["status"],
                revision=int(u["revision"]),
            )

    def list_group_posts(self, group_id: str) -> list[GroupPostRecord]:
        with self._tx() as conn:
            rows = conn.execute(
                "SELECT * FROM group_posts WHERE group_id = ? ORDER BY created_at DESC",
                (group_id,),
            ).fetchall()
            return [
                GroupPostRecord(
                    id=str(r["id"]),
                    group_id=str(r["group_id"]),
                    author_user_id=str(r["author_user_id"]),
                    title=str(r["title"]),
                    created_at=str(r["created_at"]),
                )
                for r in rows
            ]

    def create_group_post(
        self, *, user_id: str, group_id: str, title: str, now_iso: str
    ) -> GroupPostRecord:
        pid = f"post-{uuid.uuid4().hex[:10]}"
        with self._tx(immediate=True) as conn:
            conn.execute(
                "INSERT INTO group_posts (id, group_id, author_user_id, title, created_at) VALUES (?, ?, ?, ?, ?)",
                (pid, group_id, user_id, title, now_iso),
            )
        return GroupPostRecord(
            id=pid, group_id=group_id, author_user_id=user_id, title=title, created_at=now_iso
        )

    def list_meetings(self) -> list[MeetingRecord]:
        with self._tx() as conn:
            rows = conn.execute("SELECT * FROM meetings").fetchall()
            return [
                MeetingRecord(
                    lesson_id=str(r["lesson_id"]),
                    url=str(r["url"]),
                    started=bool(r["started"]),
                    updated_at=str(r["updated_at"]),
                )
                for r in rows
            ]

    def upsert_meeting(self, *, lesson_id: str, url: str, now_iso: str) -> MeetingRecord:
        with self._tx(immediate=True) as conn:
            conn.execute(
                """INSERT INTO meetings (lesson_id, url, started, updated_at) VALUES (?, ?, 0, ?)
                   ON CONFLICT(lesson_id) DO UPDATE SET url = excluded.url, updated_at = excluded.updated_at""",
                (lesson_id, url, now_iso),
            )
            row = conn.execute(
                "SELECT * FROM meetings WHERE lesson_id = ?", (lesson_id,)
            ).fetchone()
            assert row is not None
            return MeetingRecord(
                lesson_id=str(row["lesson_id"]),
                url=str(row["url"]),
                started=bool(row["started"]),
                updated_at=str(row["updated_at"]),
            )

    def set_meeting_state(self, *, lesson_id: str, started: bool, now_iso: str) -> MeetingRecord:
        with self._tx(immediate=True) as conn:
            row = conn.execute(
                "SELECT * FROM meetings WHERE lesson_id = ?", (lesson_id,)
            ).fetchone()
            if row is None:
                raise NotFoundError()
            conn.execute(
                "UPDATE meetings SET started = ?, updated_at = ? WHERE lesson_id = ?",
                (int(started), now_iso, lesson_id),
            )
            u = conn.execute("SELECT * FROM meetings WHERE lesson_id = ?", (lesson_id,)).fetchone()
            assert u is not None
            return MeetingRecord(
                lesson_id=str(u["lesson_id"]),
                url=str(u["url"]),
                started=bool(u["started"]),
                updated_at=str(u["updated_at"]),
            )
