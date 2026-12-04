import secrets
from datetime import timedelta

from fastapi import APIRouter, HTTPException, Request
from sqlalchemy import delete, select

from app.config import settings
from app.infrastructure.clock import now
from app.infrastructure.common import row
from app.infrastructure.database import DB
from app.modules.auth.models import Token, User
from app.modules.auth.schemas import Login, TokenOut, UserOut
from app.modules.auth.service import (
    Actor,
    password_hash_async,
    token_digest,
    verify_async,
)

router = APIRouter(prefix="/auth", tags=["auth"])


@router.post("/token", response_model=TokenOut)
async def login(body: Login, session: DB) -> TokenOut:
    query = select(User).where(User.username == body.username)

    user = await session.scalar(query)

    expected = (
        user.password_hash if user else await password_hash_async("invalid", "dummy")
    )
    valid = await verify_async(body.password, expected)

    if not user or not valid or not user.active:
        raise HTTPException(401, "Неверные учетные данные")

    token = secrets.token_urlsafe(32)
    expires = await now(session) + timedelta(hours=settings.token_hours)
    session.add(Token(digest=token_digest(token), user_id=user.id, expires_at=expires))
    await session.commit()

    return TokenOut(access_token=token, expires_at=expires.isoformat())


@router.get("/me", response_model=UserOut)
async def me(user: Actor) -> dict:
    return row(user, ("password_hash",))


@router.post("/logout", status_code=204)
async def logout(request: Request, session: DB, user: Actor) -> None:
    raw = request.headers["authorization"].partition(" ")[2]
    await session.execute(delete(Token).where(Token.digest == token_digest(raw)))
