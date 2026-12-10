"""FastAPI application and route wiring for portal_service."""

from __future__ import annotations

import base64
import binascii
import uuid
from collections.abc import Awaitable, Callable
from datetime import datetime, timedelta
from typing import Annotated
from zoneinfo import ZoneInfo

from fastapi import Depends, FastAPI, Header, Query, Request, Response
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse

from portal_service.application.assistant_service import AssistantService
from portal_service.application.booking_service import BookingService
from portal_service.application.planner_logic import compute_study_plan, format_proposal_dict
from portal_service.application.ports import (
    Clock,
    IdentityClient,
    PortalRepository,
    ScheduleCatalog,
)
from portal_service.config import Settings, load_settings
from portal_service.domain.errors import ForbiddenError, NotFoundError, PortalError, ValidationError
from portal_service.domain.models import (
    BookingRequestRecord,
    Caller,
    LessonRecord,
    PersonalTaskRecord,
    RoomInfo,
)
from portal_service.http.contracts import (
    AssistantQuestionInput,
    BookingCancelInput,
    BookingDecisionInput,
    BookingRequestInput,
    DirectConversationInput,
    EventCreateInput,
    GroupPostCreateInput,
    GroupSelectionInput,
    MeetingStateInput,
    MeetingUpsertInput,
    MessageSendInput,
    NoteCreateInput,
    NotePatchInput,
    PreferencesInput,
    ProposalConfirmInput,
    ProposalCreateInput,
    RetakeDecisionInput,
    RetakeRequestCreateInput,
    StudyGroupLookup,
    TaskCreateInput,
    TaskPatchInput,
    TaskReminderInput,
    TicketCreateInput,
)
from portal_service.http.errors import error_response, negotiate_language
from portal_service.infrastructure.bmstu_catalog import BmstuScheduleCatalog
from portal_service.infrastructure.sqlite_store import SqlitePortalRepository
from portal_service.infrastructure.sso_client import SsoIdentityClient


class SystemClock:
    """System clock locked to portal timezone."""

    def __init__(self, tz: ZoneInfo, fixed_now: datetime | None = None) -> None:
        self._tz = tz
        self._fixed_now = fixed_now

    def now(self) -> datetime:
        if self._fixed_now is not None:
            return self._fixed_now
        return datetime.now(self._tz)


async def _resolve_caller(request: Request) -> Caller:
    identity_client: IdentityClient = request.app.state.identity
    return await identity_client.authenticate(
        request.headers.get("authorization"),
        request.cookies.get("__Host-sso"),
    )


CallerDep = Annotated[Caller, Depends(_resolve_caller)]


def _serialize_lesson(lesson: LessonRecord) -> dict[str, object]:
    return {
        "id": lesson.id,
        "groupId": lesson.group_id,
        "title": lesson.title,
        "startsAt": lesson.starts_at,
        "endsAt": lesson.ends_at,
        "kind": lesson.kind,
        "room": lesson.room,
        "roomId": lesson.room_id,
        "teacher": lesson.teacher,
        "topic": lesson.topic,
        "status": lesson.status,
        "previousTime": lesson.previous_time,
    }


def _serialize_room(room: RoomInfo) -> dict[str, object]:
    return {
        "id": room.id,
        "label": room.label,
        "buildingRu": room.building_ru,
        "buildingEn": room.building_en,
        "capacity": room.capacity,
        "equipment": list(room.equipment),
        "accessible": room.accessible,
    }


def _serialize_booking(req: BookingRequestRecord) -> dict[str, object]:
    return {
        "id": req.id,
        "authorUserId": req.author_user_id,
        "authorName": req.author_name,
        "kind": req.kind,
        "roomId": req.room_id,
        "title": req.title,
        "startsAt": req.starts_at,
        "endsAt": req.ends_at,
        "lessonId": req.lesson_id,
        "status": req.status,
        "revision": req.revision,
        "decisionReason": req.decision_reason,
        "createdAt": req.created_at,
        "updatedAt": req.updated_at,
    }


def _serialize_task(task: PersonalTaskRecord) -> dict[str, object]:
    return {
        "id": task.id,
        "title": task.title,
        "description": task.description,
        "dueDate": task.due_date,
        "minutes": task.minutes,
        "priority": task.priority,
        "category": task.category,
        "subject": task.subject,
        "ownerGroup": task.owner_group,
        "status": task.status,
        "done": task.done,
        "reminderEnabled": task.reminder_enabled,
        "reminderOffsetMinutes": task.reminder_offset_minutes,
        "revision": task.revision,
        "createdAt": task.created_at,
        "updatedAt": task.updated_at,
    }


def create_app(
    *,
    settings: Settings | None = None,
    identity: IdentityClient | None = None,
    catalog: ScheduleCatalog | None = None,
    repo: PortalRepository | None = None,
    clock: Clock | None = None,
) -> FastAPI:
    """Create FastAPI portal_service instance with injected dependencies."""
    cfg = settings or load_settings()
    tz = cfg.tz
    ref_dt = datetime.fromisoformat(f"{cfg.reference_today}T14:56:00+03:00").astimezone(tz)
    clk: Clock = clock or SystemClock(tz, fixed_now=ref_dt)
    cat: ScheduleCatalog = catalog or BmstuScheduleCatalog(cfg.schedule_file, tz)
    store: PortalRepository = repo or SqlitePortalRepository(cfg.db_path)
    sso: IdentityClient = identity or SsoIdentityClient(cfg.sso_origin)

    bookings = BookingService(cat, store, clk, tz)
    assistant = AssistantService(cat, store, clk, tz)

    app = FastAPI(title="Burmalstu Portal Service", version="1.0.0")
    app.state.identity = sso

    @app.middleware("http")
    async def request_context_middleware(
        request: Request, call_next: Callable[[Request], Awaitable[Response]]
    ) -> Response:
        req_id = request.headers.get("x-request-id") or f"trace-{uuid.uuid4().hex[:12]}"
        request.state.request_id = req_id
        response = await call_next(request)
        response.headers["X-Request-Id"] = req_id
        response.headers.setdefault("Cache-Control", "no-store")
        return response

    @app.exception_handler(PortalError)
    async def portal_error_handler(request: Request, exc: PortalError) -> JSONResponse:
        return error_response(request, exc)

    @app.exception_handler(RequestValidationError)
    async def validation_error_handler(
        request: Request, exc: RequestValidationError
    ) -> JSONResponse:
        _ = exc
        err = ValidationError(
            "Проверьте корректность переданных данных.",
            "Please verify the submitted fields and formats.",
        )
        return error_response(request, err)

    @app.get("/health/ready")
    def health_ready() -> dict[str, str]:
        if isinstance(store, SqlitePortalRepository):
            store.check_ready()
        return {"status": "ready"}

    @app.post("/internal/v1/study-groups/resolve")
    def resolve_study_group(body: StudyGroupLookup) -> Response:
        group = cat.resolve_group(body.group)
        if group is None:
            return Response(status_code=204)
        return JSONResponse({"id": group.id, "name": group.name})

    # --- Academic Directory ---

    def require_group_representative(caller: Caller, group_id: str | None) -> None:
        if caller.role != "lead" or not group_id or group_id != caller.lead_group_id:
            raise ForbiddenError()
        if cat.get_group(group_id) is None:
            raise NotFoundError("Группа не найдена.", "Study group was not found.")

    @app.get("/api/v1/academic/me")
    def get_academic_me(caller: CallerDep) -> dict[str, object]:
        selected = store.get_selected_group(caller.id)
        return {
            "linkStatus": "linked",
            "personId": caller.id,
            "role": caller.role,
            "leadGroupId": caller.lead_group_id,
            "selectedGroupId": selected,
            "groups": ["ИУ5-12/4", "ИУ5-12/5"],
        }

    @app.put("/api/v1/academic/me/group")
    def set_academic_group(body: GroupSelectionInput, caller: CallerDep) -> dict[str, object]:
        if cat.get_group(body.groupId) is None:
            raise NotFoundError("Группа не найдена.", "Study group was not found.")
        store.set_selected_group(caller.id, body.groupId)
        return {"selectedGroupId": body.groupId}

    @app.get("/api/v1/groups")
    def list_groups(
        caller: CallerDep,
        q: str | None = None,
        limit: Annotated[int, Query(ge=1, le=200)] = 50,
    ) -> dict[str, object]:
        _ = caller
        groups = cat.list_groups(query=q, limit=limit)
        return {
            "items": [
                {"id": g.id, "name": g.name, "program": g.program, "faculty": g.faculty}
                for g in groups
            ],
            "nextCursor": None,
        }

    @app.get("/api/v1/groups/{group_id:path}/schedule")
    def get_group_schedule(
        group_id: str,
        from_: Annotated[str, Query(alias="from")],
        to: Annotated[str, Query()],
        caller: CallerDep,
    ) -> dict[str, object]:
        _ = caller
        if cat.get_group(group_id) is None:
            raise NotFoundError("Группа не найдена.", "Study group was not found.")
        try:
            range_from = datetime.fromisoformat(from_)
            range_to = datetime.fromisoformat(to)
        except ValueError as exc:
            raise ValidationError(
                "Параметры from и to должны быть в формате ISO 8601.",
                "Parameters from and to must use ISO 8601 format.",
            ) from exc
        if range_from.tzinfo is None:
            range_from = range_from.replace(tzinfo=tz)
        if range_to.tzinfo is None:
            range_to = range_to.replace(tzinfo=tz)
        if range_to <= range_from:
            raise ValidationError(
                "Параметр to должен быть позже from.",
                "Parameter to must be after from.",
            )
        lessons = cat.get_lessons(group_id, range_from, range_to)
        return {"items": [_serialize_lesson(item) for item in lessons], "nextCursor": None}

    @app.get("/api/v1/groups/{group_id:path}")
    def get_group_card(group_id: str, caller: CallerDep) -> dict[str, object]:
        _ = caller
        grp = cat.get_group(group_id)
        if grp is None:
            raise NotFoundError("Группа не найдена.", "Study group was not found.")
        return {"id": grp.id, "name": grp.name, "program": grp.program, "faculty": grp.faculty}

    @app.get("/api/v1/teachers")
    def list_teachers(caller: CallerDep, query: str | None = None) -> dict[str, object]:
        _ = caller
        return {
            "items": [
                {
                    "id": t.id,
                    "displayName": t.display_name,
                    "department": t.department,
                    "disciplines": list(t.disciplines),
                    "officeRoomId": t.office_room_id,
                }
                for t in cat.list_teachers(query)
            ],
            "nextCursor": None,
        }

    @app.get("/api/v1/directory/rooms/{room_id}")
    def get_directory_room(
        room_id: str,
        caller: CallerDep,
        day: str | None = None,
    ) -> dict[str, object]:
        _ = caller
        room = cat.get_room(room_id)
        if room is None:
            raise NotFoundError("Аудитория не найдена.", "Room was not found.")
        target_day = day or clk.now().astimezone(tz).date().isoformat()
        lessons = cat.list_room_lessons(room_id, target_day)
        approved = store.list_approved_bookings_for_room(room_id, target_day)
        return {
            **_serialize_room(room),
            "day": target_day,
            "lessons": [_serialize_lesson(item) for item in lessons],
            "bookings": [_serialize_booking(b) for b in approved],
        }

    # --- Scheduling & Room Booking ---

    @app.get("/api/v1/rooms")
    def search_rooms(
        from_: Annotated[str, Query(alias="from")],
        to: Annotated[str, Query()],
        caller: CallerDep,
        capacity: Annotated[int, Query(ge=1, le=1000)] = 1,
        equipment: str | None = None,
    ) -> dict[str, object]:
        rooms = bookings.search_rooms(
            caller=caller, starts_at=from_, ends_at=to, capacity=capacity, equipment=equipment
        )
        return {"items": [_serialize_room(r) for r in rooms], "nextCursor": None}

    @app.get("/api/v1/requests")
    def list_booking_requests(caller: CallerDep) -> dict[str, object]:
        items = store.list_bookings(caller.id, caller.role)
        return {"items": [_serialize_booking(item) for item in items], "nextCursor": None}

    @app.post("/api/v1/requests")
    def create_booking_request(
        body: BookingRequestInput,
        response: Response,
        caller: CallerDep,
        idempotency_key: Annotated[str | None, Header(alias="Idempotency-Key")] = None,
    ) -> dict[str, object]:
        record, created = bookings.submit_request(
            caller=caller,
            kind=body.kind,
            room_id=body.roomId,
            title=body.title,
            starts_at=body.startsAt,
            ends_at=body.endsAt,
            lesson_id=body.lessonId,
            idempotency_key=idempotency_key,
        )
        response.status_code = 201 if created else 200
        return _serialize_booking(record)

    @app.get("/api/v1/requests/{request_id}")
    def get_booking_request(request_id: str, caller: CallerDep) -> dict[str, object]:
        return _serialize_booking(bookings.get_request(caller=caller, request_id=request_id))

    @app.post("/api/v1/requests/{request_id}/decision")
    def decide_booking_request(
        request_id: str,
        body: BookingDecisionInput,
        caller: CallerDep,
        idempotency_key: Annotated[str | None, Header(alias="Idempotency-Key")] = None,
    ) -> dict[str, object]:
        record = bookings.decide(
            caller=caller,
            request_id=request_id,
            decision=body.decision,
            revision=body.revision,
            idempotency_key=idempotency_key,
        )
        return _serialize_booking(record)

    @app.post("/api/v1/requests/{request_id}/cancel")
    def cancel_booking_request(
        request_id: str,
        body: BookingCancelInput,
        caller: CallerDep,
        idempotency_key: Annotated[str | None, Header(alias="Idempotency-Key")] = None,
    ) -> dict[str, object]:
        record = bookings.cancel(
            caller=caller,
            request_id=request_id,
            revision=body.revision,
            idempotency_key=idempotency_key,
        )
        return _serialize_booking(record)

    # --- Personal Planner ---

    @app.get("/api/v1/planner/tasks")
    def list_tasks(caller: CallerDep) -> dict[str, object]:
        return {
            "items": [_serialize_task(t) for t in store.list_tasks(caller.id)],
            "nextCursor": None,
        }

    @app.post("/api/v1/planner/tasks", status_code=201)
    def create_task(body: TaskCreateInput, caller: CallerDep) -> dict[str, object]:
        if body.ownerGroup is not None:
            require_group_representative(caller, body.ownerGroup)
        task = store.create_task(
            user_id=caller.id,
            title=body.title.strip(),
            description=body.description.strip(),
            due_date=body.dueDate,
            minutes=body.minutes,
            priority=body.priority,
            category=body.category,
            subject=body.subject,
            owner_group=body.ownerGroup,
            now_iso=clk.now().isoformat(),
        )
        return _serialize_task(task)

    @app.patch("/api/v1/planner/tasks/{task_id}")
    def patch_task(task_id: str, body: TaskPatchInput, caller: CallerDep) -> dict[str, object]:
        current = store.get_task(task_id)
        if current and current.owner_user_id == caller.id and current.owner_group:
            require_group_representative(caller, current.owner_group)
        task = store.update_task(
            task_id=task_id,
            user_id=caller.id,
            revision=body.revision,
            title=body.title.strip() if body.title is not None else None,
            description=body.description.strip() if body.description is not None else None,
            due_date=body.dueDate,
            clear_due=body.clearDue,
            minutes=body.minutes,
            priority=body.priority,
            category=body.category,
            subject=body.subject,
            done=body.done,
            reminder_enabled=None,
            reminder_offset_minutes=None,
            now_iso=clk.now().isoformat(),
        )
        return _serialize_task(task)

    @app.delete("/api/v1/planner/tasks/{task_id}", status_code=204)
    def delete_task(task_id: str, caller: CallerDep) -> Response:
        current = store.get_task(task_id)
        if current and current.owner_user_id == caller.id and current.owner_group:
            require_group_representative(caller, current.owner_group)
        store.delete_task(task_id, caller.id)
        return Response(status_code=204)

    @app.put("/api/v1/planner/tasks/{task_id}/reminder")
    def update_task_reminder(
        task_id: str, body: TaskReminderInput, caller: CallerDep
    ) -> dict[str, object]:
        task = store.update_task(
            task_id=task_id,
            user_id=caller.id,
            revision=None,
            title=None,
            description=None,
            due_date=None,
            clear_due=False,
            minutes=None,
            priority=None,
            category=None,
            subject=None,
            done=None,
            reminder_enabled=body.enabled,
            reminder_offset_minutes=body.offsetMinutes,
            now_iso=clk.now().isoformat(),
        )
        return _serialize_task(task)

    @app.get("/api/v1/planner/events")
    def list_events(caller: CallerDep, groupId: str | None = None) -> dict[str, object]:
        events = store.list_events(caller.id, groupId)
        return {
            "items": [
                {
                    "id": e.id,
                    "title": e.title,
                    "day": e.day,
                    "start": e.start_time,
                    "end": e.end_time,
                    "kind": e.kind,
                    "group": e.group_id,
                    "busy": e.busy,
                    "revision": e.revision,
                }
                for e in events
            ],
            "nextCursor": None,
        }

    @app.post("/api/v1/planner/events", status_code=201)
    def create_event(body: EventCreateInput, caller: CallerDep) -> dict[str, object]:
        if body.kind == "groupEvent":
            require_group_representative(caller, body.groupId)
        if body.end <= body.start:
            raise ValidationError(
                "Конец события должен быть позже начала.",
                "Event end time must be after start time.",
            )
        ev = store.create_event(
            user_id=caller.id,
            title=body.title.strip(),
            day=body.day,
            start_time=body.start,
            end_time=body.end,
            kind=body.kind,
            group_id=body.groupId,
            busy=body.busy,
        )
        return {
            "id": ev.id,
            "title": ev.title,
            "day": ev.day,
            "start": ev.start_time,
            "end": ev.end_time,
            "kind": ev.kind,
            "group": ev.group_id,
            "busy": ev.busy,
            "revision": ev.revision,
        }

    @app.delete("/api/v1/planner/events/{event_id}", status_code=204)
    def delete_event(event_id: str, caller: CallerDep) -> Response:
        store.delete_event(event_id, caller.id)
        return Response(status_code=204)

    @app.get("/api/v1/planner/preferences")
    def get_preferences(caller: CallerDep) -> dict[str, object]:
        p = store.get_preferences(caller.id)
        return {
            "startTime": p.start_time,
            "endTime": p.end_time,
            "weekends": p.weekends,
            "timeZone": p.time_zone,
            "revision": p.revision,
        }

    @app.put("/api/v1/planner/preferences")
    def save_preferences(body: PreferencesInput, caller: CallerDep) -> dict[str, object]:
        if body.endTime <= body.startTime:
            raise ValidationError(
                "Конец окна должен быть позже начала.",
                "Window end must be after start.",
            )
        p = store.save_preferences(
            user_id=caller.id,
            start_time=body.startTime,
            end_time=body.endTime,
            weekends=body.weekends,
            time_zone=body.timeZone,
        )
        return {
            "startTime": p.start_time,
            "endTime": p.end_time,
            "weekends": p.weekends,
            "timeZone": p.time_zone,
            "revision": p.revision,
        }

    @app.get("/api/v1/planner/study-blocks")
    def list_study_blocks(caller: CallerDep) -> dict[str, object]:
        blocks = store.list_study_blocks(caller.id)
        return {
            "items": [
                {
                    "id": b.id,
                    "taskId": b.task_id,
                    "taskTitle": b.task_title,
                    "day": b.day,
                    "startMinute": b.start_minute,
                    "endMinute": b.end_minute,
                    "origin": b.origin,
                    "revision": b.revision,
                }
                for b in blocks
            ],
            "nextCursor": None,
        }

    @app.delete("/api/v1/planner/study-blocks/{block_id}", status_code=204)
    def delete_study_block(block_id: str, caller: CallerDep) -> Response:
        if block_id == "proposal-all":
            store.replace_proposal_study_blocks(caller.id)
        else:
            store.delete_study_block(block_id, caller.id)
        return Response(status_code=204)

    @app.post("/api/v1/planner/proposals", status_code=201)
    def create_proposal(body: ProposalCreateInput, caller: CallerDep) -> dict[str, object]:
        group_id = body.groupId or store.get_selected_group(caller.id)
        now = clk.now().astimezone(tz)
        lessons = cat.get_lessons(group_id, now - timedelta(days=7), now + timedelta(days=31))
        tasks = store.list_tasks(caller.id)
        events = store.list_events(caller.id, group_id)
        prefs = store.get_preferences(caller.id)
        items, unscheduled = compute_study_plan(
            tasks=tasks,
            lessons=lessons,
            events=events,
            prefs=prefs,
            today_iso=now.date().isoformat(),
            tz=tz,
        )
        prop = store.save_proposal(
            user_id=caller.id, items=items, unscheduled=unscheduled, now_iso=now.isoformat()
        )
        return format_proposal_dict(prop)

    @app.post("/api/v1/planner/proposals/{proposal_id}/confirm")
    def confirm_proposal(
        proposal_id: str,
        body: ProposalConfirmInput,
        caller: CallerDep,
        idempotency_key: Annotated[str | None, Header(alias="Idempotency-Key")] = None,
    ) -> dict[str, object]:
        blocks = store.confirm_proposal(
            proposal_id=proposal_id,
            user_id=caller.id,
            revision=body.revision,
            item_ids=body.itemIds,
            idempotency_key=idempotency_key,
        )
        return {
            "items": [
                {
                    "id": b.id,
                    "taskId": b.task_id,
                    "taskTitle": b.task_title,
                    "day": b.day,
                    "startMinute": b.start_minute,
                    "endMinute": b.end_minute,
                    "origin": b.origin,
                    "revision": b.revision,
                }
                for b in blocks
            ]
        }

    # --- AI Assistant ---

    @app.post("/api/v1/assistant/questions")
    def ask_assistant(
        body: AssistantQuestionInput,
        request: Request,
        caller: CallerDep,
    ) -> dict[str, object]:
        lang = negotiate_language(request.headers.get("accept-language"))
        reply = assistant.answer(
            caller=caller, question=body.question, group_id=body.groupId, lang=lang
        )
        return {
            "text": reply.text,
            "sources": [
                {
                    "kind": s.kind,
                    "id": s.id,
                    "groupId": s.group_id,
                    "startsAt": s.starts_at,
                    "label": s.label,
                }
                for s in reply.sources
            ],
            "action": (
                {
                    "kind": reply.action.kind,
                    "service": reply.action.service,
                    "location": reply.action.location,
                    "description": reply.action.description,
                }
                if reply.action is not None
                else None
            ),
        }

    # --- Messenger (aligned with backend/messenger/docs/api-schema.md) ---

    @app.get("/api/v1/messenger/conversations")
    def list_conversations(caller: CallerDep) -> dict[str, object]:
        convs = store.list_conversations(caller.id)
        return {
            "items": [
                {
                    "id": c.id,
                    "titleRu": c.title_ru,
                    "titleEn": c.title_en,
                    "initialsRu": c.initials_ru,
                    "initialsEn": c.initials_en,
                    "unread": c.unread,
                    "lastPreviewRu": c.last_preview_ru,
                    "lastPreviewEn": c.last_preview_en,
                    "lastTimeRu": c.last_time_ru,
                    "lastTimeEn": c.last_time_en,
                    "peer": c.peer,
                }
                for c in convs
            ],
            "nextCursor": None,
        }

    @app.post("/api/v1/messenger/conversations/direct")
    def open_direct_conversation(
        body: DirectConversationInput, caller: CallerDep
    ) -> dict[str, object]:
        peer_payload: dict[str, object] = {
            "id": body.peerId.strip(),
            "fullName": body.fullName.strip(),
            "role": body.role,
            "groupId": body.groupId,
            "groupName": body.groupName,
            "leadGroupId": body.leadGroupId,
            "studyMode": body.studyMode,
            "faculty": body.faculty,
            "department": body.department,
            "officeRoom": body.officeRoom,
            "disciplines": list(body.disciplines),
            "contactEmail": body.contactEmail,
            "avatar": body.avatar,
            "scheduleTeacherId": body.scheduleTeacherId,
        }
        conv = store.open_direct_conversation(
            user_id=caller.id, peer=peer_payload, now_iso=clk.now().isoformat()
        )
        return {
            "id": conv.id,
            "titleRu": conv.title_ru,
            "titleEn": conv.title_en,
            "initialsRu": conv.initials_ru,
            "initialsEn": conv.initials_en,
            "unread": conv.unread,
            "lastPreviewRu": conv.last_preview_ru,
            "lastPreviewEn": conv.last_preview_en,
            "lastTimeRu": conv.last_time_ru,
            "lastTimeEn": conv.last_time_en,
            "peer": conv.peer,
        }

    @app.get("/api/v1/messenger/conversations/{conversation_id}/messages")
    def list_conversation_messages(conversation_id: str, caller: CallerDep) -> dict[str, object]:
        msgs = store.list_messages(caller.id, conversation_id)
        return {
            "items": [
                {
                    "id": m.id,
                    "conversationId": m.conversation_id,
                    "seq": m.seq,
                    "clientMessageId": m.client_message_id,
                    "authorId": m.author_user_id,
                    "authorName": m.author_name,
                    "text": m.text,
                    "sentAt": m.sent_at,
                    "own": m.own,
                    "attachmentName": m.attachment_name,
                }
                for m in msgs
            ],
            "nextCursor": None,
        }

    @app.put("/api/v1/messenger/conversations/{conversation_id}/messages/{client_message_id}")
    def send_conversation_message(
        conversation_id: str,
        client_message_id: str,
        body: MessageSendInput,
        caller: CallerDep,
    ) -> dict[str, object]:
        attachment = None
        name = body.attachmentName
        if body.attachmentBase64 is not None:
            try:
                attachment = base64.b64decode(body.attachmentBase64, validate=True)
            except (binascii.Error, ValueError) as error:
                raise ValidationError("Повреждённое вложение.", "Invalid attachment.") from error
            if (
                not name
                or name in (".", "..")
                or any(c in name for c in "/\\")
                or not name.isprintable()
                or len(attachment) > 256 * 1024
            ):
                raise ValidationError("Некорректное вложение.", "Invalid attachment.")
        if not body.text.strip() and attachment is None:
            raise ValidationError("Добавьте текст или файл.", "Enter text or attach a file.")
        msg, cmd_id = store.send_message(
            user_id=caller.id,
            user_name=caller.display_name,
            conversation_id=conversation_id,
            client_message_id=client_message_id,
            text=body.text.strip(),
            sent_at=clk.now().isoformat(),
            attachment_name=name,
            attachment=attachment,
        )
        return {
            "commandId": cmd_id,
            "status": "applied",
            "message": {
                "id": msg.id,
                "conversationId": msg.conversation_id,
                "seq": msg.seq,
                "clientMessageId": msg.client_message_id,
                "authorId": msg.author_user_id,
                "authorName": msg.author_name,
                "text": msg.text,
                "sentAt": msg.sent_at,
                "own": msg.own,
                "attachmentName": msg.attachment_name,
            },
        }

    @app.get("/api/v1/messenger/conversations/{conversation_id}/messages/{message_id}/attachment")
    def message_attachment(
        conversation_id: str, message_id: str, caller: CallerDep
    ) -> dict[str, str]:
        name, content = store.get_message_attachment(caller.id, conversation_id, message_id)
        return {"name": name, "base64": base64.b64encode(content).decode("ascii")}

    @app.post("/api/v1/messenger/conversations/{conversation_id}/read", status_code=204)
    def read_conversation(conversation_id: str, caller: CallerDep) -> Response:
        store.mark_conversation_read(caller.id, conversation_id)
        return Response(status_code=204)

    # --- News ---

    @app.get("/api/v1/news")
    def list_news() -> dict[str, object]:
        return {
            "items": [
                {
                    "id": n.id,
                    "titleRu": n.title_ru,
                    "titleEn": n.title_en,
                    "bodyRu": n.body_ru,
                    "bodyEn": n.body_en,
                    "publishedAt": n.published_at,
                }
                for n in cat.list_news()
            ],
            "nextCursor": None,
        }

    # --- Notes ---

    @app.get("/api/v1/notes")
    def list_notes(caller: CallerDep) -> dict[str, object]:
        return {
            "items": [
                {
                    "id": n.id,
                    "title": n.title,
                    "subtitle": n.subtitle,
                    "text": n.text,
                    "date": n.date,
                    "saved": n.saved,
                    "revision": n.revision,
                }
                for n in store.list_notes(caller.id)
            ],
            "nextCursor": None,
        }

    @app.post("/api/v1/notes", status_code=201)
    def create_note(body: NoteCreateInput, caller: CallerDep) -> dict[str, object]:
        n = store.create_note(
            user_id=caller.id,
            title=body.title.strip(),
            subtitle=body.subtitle.strip(),
            text=body.text,
            date_iso=clk.now().astimezone(tz).date().isoformat(),
        )
        return {
            "id": n.id,
            "title": n.title,
            "subtitle": n.subtitle,
            "text": n.text,
            "date": n.date,
            "saved": n.saved,
            "revision": n.revision,
        }

    @app.patch("/api/v1/notes/{note_id}")
    def patch_note(note_id: str, body: NotePatchInput, caller: CallerDep) -> dict[str, object]:
        n = store.update_note(
            note_id=note_id,
            user_id=caller.id,
            title=body.title.strip() if body.title is not None else None,
            subtitle=body.subtitle.strip() if body.subtitle is not None else None,
            text=body.text,
            saved=body.saved,
        )
        return {
            "id": n.id,
            "title": n.title,
            "subtitle": n.subtitle,
            "text": n.text,
            "date": n.date,
            "saved": n.saved,
            "revision": n.revision,
        }

    @app.delete("/api/v1/notes/{note_id}", status_code=204)
    def delete_note(note_id: str, caller: CallerDep) -> Response:
        store.delete_note(note_id, caller.id)
        return Response(status_code=204)

    # --- Tickets ---

    @app.get("/api/v1/tickets")
    def list_tickets(caller: CallerDep) -> dict[str, object]:
        items = store.list_tickets(caller.id, caller.role)
        return {
            "items": [
                {
                    "id": t.id,
                    "service": t.service,
                    "location": t.location,
                    "description": t.description,
                    "status": t.status,
                    "createdAt": t.created_at,
                    "revision": t.revision,
                }
                for t in items
            ],
            "nextCursor": None,
        }

    @app.post("/api/v1/tickets", status_code=201)
    def create_ticket(body: TicketCreateInput, caller: CallerDep) -> dict[str, object]:
        t = store.create_ticket(
            user_id=caller.id,
            service=body.service.strip(),
            location=body.location.strip(),
            description=body.description.strip(),
            now_iso=clk.now().isoformat(),
        )
        return {
            "id": t.id,
            "service": t.service,
            "location": t.location,
            "description": t.description,
            "status": t.status,
            "createdAt": t.created_at,
            "revision": t.revision,
        }

    # --- Retakes, Group Posts, Meetings, Teams, Search ---

    @app.get("/api/v1/retakes")
    def list_retakes(caller: CallerDep, groupId: str | None = None) -> dict[str, object]:
        gid = groupId or store.get_selected_group(caller.id)
        reqs = {r.slot_id: r for r in store.list_retake_requests(gid)}
        return {
            "slots": [
                {
                    "id": s.id,
                    "title": s.title,
                    "day": s.day,
                    "start": s.start_time,
                    "end": s.end_time,
                    "room": s.room_id,
                    "request": (
                        {
                            "id": reqs[s.id].id,
                            "status": reqs[s.id].status,
                            "revision": reqs[s.id].revision,
                        }
                        if s.id in reqs
                        else None
                    ),
                }
                for s in cat.list_retake_slots()
            ]
        }

    @app.post("/api/v1/retakes/requests", status_code=201)
    def create_retake_request(
        body: RetakeRequestCreateInput, caller: CallerDep
    ) -> dict[str, object]:
        if not any(s.id == body.slotId for s in cat.list_retake_slots()):
            raise NotFoundError("Слот пересдачи не найден.", "Retake slot was not found.")
        req = store.create_retake_request(
            user_id=caller.id, slot_id=body.slotId, group_id=body.groupId
        )
        return {"id": req.id, "slotId": req.slot_id, "groupId": req.group_id, "status": req.status}

    @app.post("/api/v1/retakes/requests/{request_id}/decision")
    def decide_retake_request(
        request_id: str, body: RetakeDecisionInput, caller: CallerDep
    ) -> dict[str, object]:
        if caller.role not in ("teacher", "admin"):
            raise ForbiddenError()
        req = store.decide_retake_request(request_id=request_id, decision=body.decision)
        return {"id": req.id, "slotId": req.slot_id, "groupId": req.group_id, "status": req.status}

    @app.get("/api/v1/group-posts")
    def list_group_posts(caller: CallerDep, groupId: str | None = None) -> dict[str, object]:
        gid = groupId or store.get_selected_group(caller.id)
        return {
            "items": [
                {"id": p.id, "groupId": p.group_id, "title": p.title, "createdAt": p.created_at}
                for p in store.list_group_posts(gid)
            ]
        }

    @app.post("/api/v1/group-posts", status_code=201)
    def create_group_post(body: GroupPostCreateInput, caller: CallerDep) -> dict[str, object]:
        require_group_representative(caller, body.groupId)
        p = store.create_group_post(
            user_id=caller.id,
            group_id=body.groupId,
            title=body.title.strip(),
            now_iso=clk.now().isoformat(),
        )
        return {"id": p.id, "groupId": p.group_id, "title": p.title, "createdAt": p.created_at}

    @app.get("/api/v1/meetings")
    def list_meetings(caller: CallerDep) -> dict[str, object]:
        _ = caller
        return {
            "items": [
                {"lessonId": m.lesson_id, "url": m.url, "started": m.started}
                for m in store.list_meetings()
            ]
        }

    @app.put("/api/v1/meetings/{lesson_id}")
    def upsert_meeting(
        lesson_id: str, body: MeetingUpsertInput, caller: CallerDep
    ) -> dict[str, object]:
        if caller.role not in ("teacher", "admin"):
            raise ForbiddenError()
        m = store.upsert_meeting(
            lesson_id=lesson_id, url=body.url.strip(), now_iso=clk.now().isoformat()
        )
        return {"lessonId": m.lesson_id, "url": m.url, "started": m.started}

    @app.post("/api/v1/meetings/{lesson_id}/state")
    def set_meeting_state(
        lesson_id: str, body: MeetingStateInput, caller: CallerDep
    ) -> dict[str, object]:
        if caller.role not in ("teacher", "admin"):
            raise ForbiddenError()
        m = store.set_meeting_state(
            lesson_id=lesson_id, started=body.started, now_iso=clk.now().isoformat()
        )
        return {"lessonId": m.lesson_id, "url": m.url, "started": m.started}

    @app.get("/api/v1/teams")
    def list_teams(caller: CallerDep) -> dict[str, object]:
        _ = caller
        return {
            "items": [
                {
                    "id": t.id,
                    "nameRu": t.name_ru,
                    "nameEn": t.name_en,
                    "projectRu": t.project_ru,
                    "projectEn": t.project_en,
                    "skillRu": t.skill_ru,
                    "skillEn": t.skill_en,
                    "interestRu": t.interest_ru,
                    "interestEn": t.interest_en,
                    "fieldRu": t.field_ru,
                    "fieldEn": t.field_en,
                }
                for t in cat.list_teams()
            ]
        }

    @app.get("/api/v1/search")
    def search_portal(caller: CallerDep, q: str = "") -> dict[str, object]:
        _ = caller
        needle = q.strip().lower()
        groups = [
            {"id": g.id, "name": g.name, "faculty": g.faculty}
            for g in cat.list_groups(query=q, limit=15)
        ]
        rooms = [
            _serialize_room(r)
            for r in cat.list_rooms()
            if not needle
            or needle in r.label.lower()
            or needle in r.building_ru.lower()
            or needle in r.building_en.lower()
        ]
        teachers = [
            {
                "id": t.id,
                "displayName": t.display_name,
                "disciplines": list(t.disciplines),
            }
            for t in cat.list_teachers(q)
        ]
        return {"groups": groups, "rooms": rooms, "teachers": teachers}

    return app
