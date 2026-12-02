from datetime import datetime
from typing import Literal, Self

from pydantic import BaseModel, Field, model_validator

from app.infrastructure.common import Input


class FragmentOut(BaseModel):
    id: str
    text: str


class DocumentOut(BaseModel):
    id: str
    title: str

    audience: Literal["all", "student", "teacher", "admin"]
    version: int


class VersionOut(BaseModel):
    document_id: str
    version: int

    updated_at: datetime

    fragments: list[FragmentOut]


class DocumentContent(DocumentOut, VersionOut):
    pass


class Fragment(Input):
    id: str = Field(min_length=1, max_length=100)
    text: str = Field(min_length=1, max_length=30000)


class Update(Input):
    expected_version: int = Field(ge=1)

    fragments: list[Fragment] = Field(min_length=1, max_length=100)

    @model_validator(mode="after")
    def unique(self) -> Self:
        if len({x.id for x in self.fragments}) != len(self.fragments):
            raise ValueError("Идентификаторы фрагментов должны быть уникальны")

        return self
