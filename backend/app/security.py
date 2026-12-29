"""
Passwords, tokens, and who may call what.

Every request passes check_access() (see main.py), which refuses any route that is not listed in
PUBLIC or ACCESS. Reading and writing is further limited to the user's organization in database.py.
"""

import hashlib
import re
import secrets
import threading
import time
from collections import defaultdict
from datetime import datetime, timedelta, timezone
from ipaddress import ip_address
from typing import Annotated, Dict, List, Optional

import jwt
from argon2 import PasswordHasher
from argon2.exceptions import InvalidHashError, VerificationError
from fastapi import Depends, HTTPException, Request

from .config import settings
from .database import User, find_session_user

ACCESS_COOKIE = "kb_access"
# Holds no secret: tells the web app's server that there is a session, see frontend/src/proxy.ts.
SESSION_COOKIE = "kb_session"
REFRESH_COOKIE = "kb_refresh"
MIN_SECRET_LENGTH = 32

FIELD_WORKER, REVIEWER, COORDINATOR, ADMIN = "field_worker", "reviewer", "coordinator", "admin"
EVERYONE = {FIELD_WORKER, REVIEWER, COORDINATOR, ADMIN}
REVIEWERS = {REVIEWER, COORDINATOR, ADMIN}
COORDINATORS = {COORDINATOR, ADMIN}


def may_see_analysis(role: str) -> bool:
    """
    Field workers never get what the keywords suggest: they often have the narrator next to them,
    and it is a prompt for reviewers, not a finding.
    """
    return role in REVIEWERS


def may_see_unreviewed_guess(role: str) -> bool:
    """Reviewers decide for themselves first, so they get no guess for a story without a review."""
    return role in COORDINATORS


def guess_is_visible(role: str, review_status: str) -> bool:
    return may_see_analysis(role) and (may_see_unreviewed_guess(role) or review_status != "waiting")


# No access token needed. Refresh and logout check the refresh token themselves.
PUBLIC = {
    ("GET", "/api/health"),
    ("GET", "/api/health/ready"),
    ("POST", "/api/auth/login"),
    ("POST", "/api/auth/refresh"),
    ("POST", "/api/auth/logout"),
}
# Still allowed while a user has to replace a password that an admin chose.
BEFORE_PASSWORD_CHANGE = {("GET", "/api/auth/me"), ("POST", "/api/auth/change-password")}
ACCESS = {
    ("GET", "/health"): EVERYONE,
    ("GET", "/api/auth/me"): EVERYONE,
    ("POST", "/api/auth/change-password"): EVERYONE,
    ("GET", "/api/auth/users"): {ADMIN},
    ("POST", "/api/auth/users"): {ADMIN},
    ("PATCH", "/api/auth/users/{user_id}"): {ADMIN},
    ("POST", "/api/narratives/submit"): EVERYONE,
    ("POST", "/submit"): EVERYONE,
    # Field workers get only the narratives they recorded themselves (see database.py).
    ("GET", "/api/narratives"): EVERYONE,
    ("GET", "/api/stats"): EVERYONE,
    ("GET", "/api/narratives/geographic-heatmap"): REVIEWERS,
    ("GET", "/api/narratives/validation-report"): REVIEWERS,
    ("GET", "/api/narratives/lexicon-evaluation"): REVIEWERS,
    ("POST", "/api/narratives/batch-import"): COORDINATORS,
    ("POST", "/api/narratives/seed-corpus"): {ADMIN},  # and never in production
    ("GET", "/api/reviews/queue"): REVIEWERS,
    ("POST", "/api/reviews/{narrative_id}"): REVIEWERS,
    ("GET", "/api/export"): COORDINATORS,
    ("GET", "/api/export/count"): COORDINATORS,
    ("GET", "/export"): COORDINATORS,
    ("GET", "/api/ethics/audit-ledger"): COORDINATORS,
    ("GET", "/api/ethics/ledger-check"): COORDINATORS,
    # Field workers: only for narratives they recorded (see database.py).
    ("POST", "/api/ethics/withdraw-consent/{narrative_id}"): {FIELD_WORKER, COORDINATOR, ADMIN},
    ("GET", "/api/lexicon"): EVERYONE,
    ("POST", "/api/lexicon/term"): {ADMIN},  # shared by all organizations
    # Public posts and news, see routers/online.py.
    ("GET", "/api/online"): REVIEWERS,
    ("GET", "/api/online/summary"): REVIEWERS,
    ("POST", "/api/online/{item_id}/review"): REVIEWERS,
    ("POST", "/api/online/{item_id}/remove"): COORDINATORS,
    ("POST", "/api/online/add"): REVIEWERS,
    ("POST", "/api/online/collect"): COORDINATORS,
    ("POST", "/api/online/schedule"): COORDINATORS,
    ("POST", "/api/online/remove-all"): COORDINATORS,
    ("GET", "/api/translate/status"): EVERYONE,
    ("GET", "/api/transcribe/status"): EVERYONE,
    ("POST", "/api/jobs/translate"): EVERYONE,
    ("POST", "/api/jobs/translate/batch"): EVERYONE,
    ("POST", "/api/jobs/transcribe"): EVERYONE,
    # Only for narratives that the user may read.
    ("POST", "/api/jobs/classify"): REVIEWERS,
    # Only the user's own jobs (see jobs.py).
    ("GET", "/api/jobs/{job_id}"): EVERYONE,
}


def check_settings() -> None:
    """Stops the API from starting with unsafe settings."""
    secret = settings.JWT_SECRET_KEY
    if len(secret) < MIN_SECRET_LENGTH or secret.startswith("change-me"):
        raise RuntimeError(
            f"JWT_SECRET_KEY must be set to at least {MIN_SECRET_LENGTH} random characters"
            " (see .env.example)."
        )
    signing_key = settings.CONSENT_SIGNING_KEY
    if len(signing_key) < MIN_SECRET_LENGTH or signing_key.startswith("change-me"):
        raise RuntimeError(
            f"CONSENT_SIGNING_KEY must be set to at least {MIN_SECRET_LENGTH} random characters"
            " (see .env.example)."
        )
    if signing_key == secret:
        raise RuntimeError("CONSENT_SIGNING_KEY and JWT_SECRET_KEY must be different.")
    if any("*" in origin for origin in settings.CORS_ORIGINS):
        raise RuntimeError("CORS_ORIGINS must list exact addresses, not '*'.")
    if settings.IS_PRODUCTION and not settings.COOKIE_SECURE:
        raise RuntimeError("AUTH_COOKIE_SECURE can only be false with APP_ENV=development.")


# --- Passwords ---------------------------------------------------------------------------------

_hasher = PasswordHasher()  # Argon2id, 64 MiB per hash
_hashing = threading.BoundedSemaphore(4)  # keeps many logins at once from using up the memory
# Checked when the email is unknown, so that such logins take as long as others.
_DUMMY_HASH = _hasher.hash(secrets.token_urlsafe(16))


def hash_password(password: str) -> str:
    with _hashing:
        return _hasher.hash(password)


def verify_password(password_hash: Optional[str], password: str) -> bool:
    with _hashing:
        try:
            _hasher.verify(password_hash or _DUMMY_HASH, password)
        except (VerificationError, InvalidHashError):
            return False
    return password_hash is not None


# What a guesser tries first, longest first. Not a complete list.
_COMMON_WORDS = (
    "abcdefghijklmnopqrstuvwxyz", "abcdefghijkl", "1234567890", "qwertyuiop", "kingabinti",
    "123456789", "asdfghjkl", "password", "passwort", "iloveyou", "12345678", "87654321", "kajiado",
    "welcome", "letmein", "nairobi", "nywila", "qwerty", "zxcvbn", "monkey", "dragon", "123456",
    "654321", "karibu", "admin", "kinga", "binti", "kenya", "narok", "login", "12345", "1234", "abc",
)
_LOOKALIKES = str.maketrans("@$430", "asaeo")


def is_easy_password(password: str, *personal: str) -> bool:
    """Whether little is left of it without common words and the user's own name and email."""
    if len(set(password.lower())) < 5:
        return True
    own = {part for text in personal for part in re.split(r"[^\w]+", text.lower()) if len(part) > 2}
    words = sorted({*_COMMON_WORDS, *own}, key=len, reverse=True)

    def left(text: str) -> int:
        for word in words:
            text = text.replace(word, " ")
        return sum(c.isalnum() for c in text)

    text = password.lower()
    return min(left(text), left(text.translate(_LOOKALIKES))) < 5


def needs_rehash(password_hash: str) -> bool:
    return _hasher.check_needs_rehash(password_hash)


# --- Tokens ------------------------------------------------------------------------------------


def create_access_token(user_id: str, session_id: str) -> str:
    now = datetime.now(timezone.utc)
    claims = {
        "iss": "kinga-binti",
        "sub": user_id,
        "sid": session_id,
        "iat": now,
        "exp": now + timedelta(minutes=settings.ACCESS_TOKEN_MINUTES),
    }
    return jwt.encode(claims, settings.JWT_SECRET_KEY, algorithm="HS256")


def new_refresh_token() -> str:
    return secrets.token_urlsafe(48)


def hash_token(token: str) -> str:
    # The token is 384 random bits, so a fast hash is enough (unlike for passwords).
    return hashlib.sha256(token.encode()).hexdigest()


# --- Login attempts ----------------------------------------------------------------------------


class LoginLimiter:
    """Counts failed logins in this process. A successful login is not counted."""

    WINDOW_SECONDS = 15 * 60
    PER_ACCOUNT_AND_IP = 5
    PER_IP = 30

    def __init__(self) -> None:
        self._attempts: Dict[tuple, List[float]] = defaultdict(list)
        self._lock = threading.Lock()

    def start(self, email: str, ip: Optional[str]) -> None:
        """Counts the attempt before the password is checked, so parallel guesses count too."""
        now = time.monotonic()
        limits = {(email, ip): self.PER_ACCOUNT_AND_IP, (ip,): self.PER_IP}
        with self._lock:
            for key in list(self._attempts):
                recent = [t for t in self._attempts[key] if now - t < self.WINDOW_SECONDS]
                if recent:
                    self._attempts[key] = recent
                else:
                    del self._attempts[key]
            for key, limit in limits.items():
                attempts = self._attempts.get(key, [])
                if len(attempts) >= limit:
                    wait = int(self.WINDOW_SECONDS - (now - attempts[0])) + 1
                    raise HTTPException(
                        429,
                        "Too many failed logins. Please try again later.",
                        {"Retry-After": str(wait)},
                    )
            for key in limits:
                self._attempts[key].append(now)

    def succeeded(self, email: str, ip: Optional[str]) -> None:
        with self._lock:
            self._attempts.pop((email, ip), None)
            if self._attempts.get((ip,)):
                self._attempts[(ip,)].pop()

    def reset(self) -> None:
        with self._lock:
            self._attempts.clear()


login_limiter = LoginLimiter()


# --- Requests ----------------------------------------------------------------------------------


def client_ip(request: Request) -> Optional[str]:
    try:
        return str(ip_address(request.client.host))
    except (AttributeError, ValueError):
        return None


def refuse_foreign_origin(request: Request) -> None:
    """Cookies are sent automatically, so changes must come from our own pages."""
    origin = request.headers.get("origin")
    if request.method not in ("GET", "HEAD") and origin and origin not in settings.CORS_ORIGINS:
        raise HTTPException(403, "This request came from another site.")


def _authenticate(request: Request) -> User:
    scheme, _, token = request.headers.get("authorization", "").partition(" ")
    if scheme.lower() != "bearer" or not token:
        token = request.cookies.get(ACCESS_COOKIE, "")
        if token:
            refuse_foreign_origin(request)
    try:
        claims = jwt.decode(
            token,
            settings.JWT_SECRET_KEY,
            algorithms=["HS256"],
            issuer="kinga-binti",
            options={"require": ["exp", "sub", "sid"]},
        )
    except jwt.InvalidTokenError:
        claims = None
    # Read on every request, so deactivation, role changes and logout take effect at once.
    user = claims and find_session_user(claims["sub"], claims["sid"], client_ip(request))
    if not user:
        raise HTTPException(401, "Please log in.", {"WWW-Authenticate": "Bearer"})
    return user


def _route_path(request: Request) -> str:
    """The matched route as listed in ACCESS, e.g. /api/auth/users/{user_id}."""
    prefix, path = settings.API_V1_STR + "/", request.scope["route"].path
    # Newer FastAPI versions leave out the prefix that main.py adds to every router.
    if request.scope["path"].startswith(prefix) and not path.startswith(prefix):
        path = settings.API_V1_STR + path
    return path.rstrip("/")


def check_access(request: Request) -> None:
    key = (request.method, _route_path(request))
    if key in PUBLIC:
        return
    user = _authenticate(request)
    if user.role not in ACCESS.get(key, ()):
        raise HTTPException(403, "Your role does not allow this.")
    if user.must_change_password and key not in BEFORE_PASSWORD_CHANGE:
        raise HTTPException(403, "Please change your password first.")
    request.state.user = user


def _current_user(request: Request) -> User:
    return request.state.user


CurrentUser = Annotated[User, Depends(_current_user)]
