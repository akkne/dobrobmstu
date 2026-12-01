from datetime import datetime
from typing import Any

from sqlalchemy import DateTime, ForeignKey
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from app.infrastructure.database import Base


class Document(Base):
    __tablename__ = "documents"

    id: Mapped[str] = mapped_column(primary_key=True)
    title: Mapped[str]
    audience: Mapped[str]
    version: Mapped[int]


class DocumentVersion(Base):
    __tablename__ = "document_versions"

    document_id: Mapped[str] = mapped_column(
        ForeignKey("documents.id"),
        primary_key=True,
    )
    version: Mapped[int] = mapped_column(primary_key=True)

    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    fragments: Mapped[list[dict[str, Any]]] = mapped_column(JSONB)
