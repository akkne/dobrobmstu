from datetime import datetime
from typing import Self

from pydantic import BaseModel, Field, model_validator

from app.infrastructure.common import Input


class ReceiptOut(BaseModel):
    message_id: str
    user_id: str
    read_at: datetime


class ReadOut(ReceiptOut):
    id: str


class MessageOut(BaseModel):
    id: str
    sender_id: str
    recipient_id: str | None
    group_id: str | None

    text: str

    sent_at: datetime


class ReceivedMessage(MessageOut):
    read_by: list[ReceiptOut]


class MessageList(BaseModel):
    messages: list[ReceivedMessage]
    offset: int


class MessageIn(Input):
    recipient_id: str | None = None
    group_id: str | None = None

    text: str = Field(min_length=1, max_length=10000)

    @model_validator(mode="after")
    def target(self) -> Self:
        if (self.recipient_id is None) == (self.group_id is None):
            raise ValueError(
                "Укажите ровно одного получателя: recipient_id или group_id",
            )

        return self
