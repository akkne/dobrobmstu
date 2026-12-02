from fastapi import APIRouter, HTTPException, Request
from sqlalchemy import select

from app.infrastructure.clock import now
from app.infrastructure.common import admin, require, row
from app.infrastructure.database import DB
from app.infrastructure.idempotency import execute
from app.modules.auth.service import Actor
from app.modules.documents.models import Document, DocumentVersion
from app.modules.documents.schemas import (
    DocumentContent,
    DocumentOut,
    FragmentOut,
    Update,
    VersionOut,
)

router = APIRouter(prefix="/documents", tags=["documents"])


async def accessible(session: DB, user: Actor, document_id: str) -> Document:
    doc = await require(session, Document, document_id)

    if user.role != "admin" and doc.audience not in ("all", user.role):
        raise HTTPException(403, "Недостаточно прав для документа")

    return doc


@router.get("", response_model=list[DocumentOut])
async def documents(session: DB, user: Actor) -> list[dict]:
    stmt = select(Document)

    if user.role != "admin":
        stmt = stmt.where(Document.audience.in_(["all", user.role]))

    query = stmt.order_by(Document.id)

    records = await session.scalars(query)

    return [row(x) for x in records.all()]


@router.get("/{document_id}", response_model=DocumentContent)
async def document(document_id: str, session: DB, user: Actor) -> dict:
    doc = await accessible(session, user, document_id)
    version = await require(session, DocumentVersion, (doc.id, doc.version))

    return {**row(doc), **row(version)}


@router.get("/{document_id}/fragments", response_model=list[FragmentOut])
async def fragments(
    document_id: str,
    session: DB,
    user: Actor,
    version: int | None = None,
) -> list[dict]:
    doc = await accessible(session, user, document_id)
    obj = await require(
        session,
        DocumentVersion,
        (doc.id, doc.version if version is None else version),
    )

    return obj.fragments


@router.get("/{document_id}/versions/{version}", response_model=VersionOut)
async def version(document_id: str, version: int, session: DB, user: Actor) -> dict:
    await accessible(session, user, document_id)

    obj = await require(session, DocumentVersion, (document_id, version))

    return row(obj)


@router.put("/{document_id}", response_model=DocumentContent)
async def update(
    document_id: str,
    body: Update,
    request: Request,
    session: DB,
    user: Actor,
) -> dict:
    admin(user)

    async def action() -> dict:
        query = select(Document).where(Document.id == document_id).with_for_update()

        doc = await session.scalar(query)

        if not doc:
            raise HTTPException(404, "Документ не найден")

        if doc.version != body.expected_version:
            raise HTTPException(409, "version_conflict: документ уже обновлен")

        doc.version += 1
        version = DocumentVersion(
            document_id=doc.id,
            version=doc.version,
            updated_at=await now(session),
            fragments=[x.model_dump() for x in body.fragments],
        )
        session.add(version)
        await session.flush()

        return {**row(doc), **row(version)}

    return await execute(session, request, user, body.model_dump(), action)
