import base64
import datetime as dt
import hashlib
import hmac
import os

import jwt
from argon2 import PasswordHasher
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

from .config import settings

ph = PasswordHasher()
bearer = HTTPBearer(auto_error=False)


def hash_password(password: str) -> str:
    return ph.hash(password)


def verify_password(stored: str, supplied: str) -> bool:
    try:
        return ph.verify(stored, supplied)
    except Exception:
        return False


def make_token(user_id: str, role: str) -> str:
    expiry = dt.datetime.now(dt.timezone.utc) + dt.timedelta(minutes=settings.jwt_expire_min)
    return jwt.encode(
        {"sub": user_id, "role": role, "exp": expiry},
        settings.jwt_secret,
        algorithm="HS256",
    )


def decode_token(token: str) -> dict:
    try:
        return jwt.decode(token, settings.jwt_secret, algorithms=["HS256"])
    except jwt.PyJWTError:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Invalid or expired token")


def current_user(cred: HTTPAuthorizationCredentials | None = Depends(bearer)) -> dict:
    if cred is None:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Authentication required")
    return decode_token(cred.credentials)


def require(*roles: str):
    allowed = {r.upper() for r in roles}

    def dependency(user: dict = Depends(current_user)) -> dict:
        if user.get("role", "").upper() not in allowed:
            raise HTTPException(status.HTTP_403_FORBIDDEN, "Forbidden")
        return user

    return dependency


def _key() -> bytes:
    raw = settings.field_encryption_key
    try:
        key = base64.b64decode(raw)
        if len(key) == 32:
            return key
    except Exception:
        pass
    return hashlib.sha256(settings.jwt_secret.encode()).digest()


def phone_lookup(phone: str) -> str:
    """Stable, keyed lookup value for encrypted phone numbers."""
    normalized = phone.strip().replace(" ", "")
    return hmac.new(_key(), normalized.encode(), hashlib.sha256).hexdigest()


def encrypt_field(text: str) -> str:
    if not text:
        return ""
    nonce = os.urandom(12)
    blob = nonce + AESGCM(_key()).encrypt(nonce, text.encode(), None)
    return base64.b64encode(blob).decode()


def decrypt_field(token: str) -> str:
    if not token:
        return ""
    raw = base64.b64decode(token)
    return AESGCM(_key()).decrypt(raw[:12], raw[12:], None).decode()
