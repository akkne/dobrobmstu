from pydantic import BaseModel, Field

from app.infrastructure.common import Input


class UserOut(BaseModel):
    id: str
    username: str
    name: str
    role: str
    group_id: str | None
    active: bool


class Login(Input):
    username: str = Field(max_length=100)
    password: str = Field(max_length=200)


class TokenOut(BaseModel):
    access_token: str
    token_type: str = "bearer"
    expires_at: str
