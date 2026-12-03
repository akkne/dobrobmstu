import asyncio
import hashlib
import hmac
import secrets
from typing import Annotated

from fastapi import Depends, HTTPException
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

from app.infrastructure.clock import now
from app.infrastructure.database import DB
from app.modules.auth.models import Token, User

bearer = HTTPBearer(auto_error=False)


def password_hash(password: str, salt: str | None = None) -> str:
    salt = salt or secrets.token_hex(16)
    digest = hashlib.pbkdf2_hmac(
        "sha256",
        password.encode(),
        salt.encode(),
        120_000,
    ).hex()

    return f"{salt}${digest}"


def verify(password: str, expected: str) -> bool:
    return hmac.compare_digest(
        password_hash(password, expected.split("$")[0]),
        expected,
    )


async def password_hash_async(password: str, salt: str | None = None) -> str:
    loop = asyncio.get_running_loop()

    return await loop.run_in_executor(None, password_hash, password, salt)


async def verify_async(password: str, expected: str) -> bool:
    computed = await password_hash_async(password, expected.split("$")[0])

    return hmac.compare_digest(computed, expected)


def token_digest(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


async def current_user(
    session: DB,
    credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(bearer)],
) -> User:
    error = HTTPException(
        401,
        "Токен отсутствует, недействителен или истек",
        headers={"WWW-Authenticate": "Bearer"},
    )

    if not credentials:
        raise error

    token = await session.get(Token, token_digest(credentials.credentials))

    if not token or token.expires_at <= await now(session):
        raise error

    user = await session.get(User, token.user_id)

    if not user or not user.active:
        raise error

    return user


Actor = Annotated[User, Depends(current_user)]
