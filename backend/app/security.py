import hashlib
import hmac
import os
from datetime import datetime, timedelta

import jwt
import logging

from fastapi import Depends, HTTPException, Request, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.orm import Session

from .database import get_db
from .models import Member

SECRET = os.getenv("UNNATI_SECRET", "unnati-dev-secret-change-in-production")
ALGO = "HS256"
TOKEN_HOURS = int(os.getenv("UNNATI_TOKEN_TTL_HOURS", "24"))
bearer = HTTPBearer(auto_error=False)
log = logging.getLogger("unnati.auth")


def hash_pin(pin: str) -> str:
    salt = os.getenv("UNNATI_PIN_SALT", "unnati-static-salt").encode()
    return hashlib.pbkdf2_hmac("sha256", pin.encode(), salt, 120_000).hex()


def verify_pin(pin: str, pin_hash: str) -> bool:
    return hmac.compare_digest(hash_pin(pin), pin_hash)


def create_token(member: Member) -> str:
    payload = {
        "sub": str(member.id),
        "role": member.role,
        "name": member.name,
        "exp": datetime.utcnow() + timedelta(hours=TOKEN_HOURS),
        "iat": datetime.utcnow(),
    }
    return jwt.encode(payload, SECRET, algorithm=ALGO)


def _carried_token(request: Request, creds: HTTPAuthorizationCredentials | None):
    """Find the session token wherever the client could put it.

    Sandbox/preview proxies are not all equally careful with the standard
    Authorization header, so the same token may also arrive as a custom header,
    a cookie or a query parameter. Accepting all of them keeps the app working
    behind proxies we do not control.
    """
    if creds is not None and creds.credentials:
        return creds.credentials, "authorization-header"
    custom = request.headers.get("x-unnati-token")
    if custom:
        return custom, "x-unnati-token"
    cookie = request.cookies.get("unnati_token")
    if cookie:
        return cookie, "cookie"
    query = request.query_params.get("t") or request.query_params.get("token")
    if query:
        return query, "query-param"
    return None, None


def current_member(
    request: Request,
    creds: HTTPAuthorizationCredentials | None = Depends(bearer),
    db: Session = Depends(get_db),
) -> Member:
    token, carrier = _carried_token(request, creds)
    if not token:
        log.warning("401 %s — no token carried (headers=%s)", request.url.path,
                    sorted(k for k in request.headers.keys() if k.lower() in
                           {"authorization", "x-unnati-token", "cookie"}))
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Not authenticated")
    try:
        payload = jwt.decode(token, SECRET, algorithms=[ALGO])
    except jwt.PyJWTError:
        log.warning("401 %s — token rejected (carried by %s)", request.url.path, carrier)
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Session expired, please sign in again")
    member = db.get(Member, int(payload["sub"]))
    if not member or not member.is_active:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Account not found")
    return member


def require_leader(member: Member = Depends(current_member)) -> Member:
    if member.role not in ("leader", "facilitator"):
        raise HTTPException(status.HTTP_403_FORBIDDEN,
                            "This action is limited to the SHG leader")
    return member
