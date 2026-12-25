"""Users and their sessions. A session is a family of refresh tokens, each used once."""

import uuid
from typing import Any, Dict, List, Optional, Tuple

import psycopg
import psycopg.sql

from .config import settings
from .database import User, audit, transaction
from .security import hash_password, hash_token, new_refresh_token

# Two tabs may refresh at the same moment. The slower one is refused, but this soon after the
# first it is not treated as theft.
REUSE_GRACE_SECONDS = 10

_PROFILE = """
    SELECT u.id::text, u.email, u.full_name, u.role::text, u.is_active, u.must_change_password,
           u.created_at, u.last_login_at, u.org_id::text, o.name AS org_name, o.slug AS org_slug
    FROM users u JOIN organizations o ON o.id = u.org_id
"""


def find_login(email: str) -> Optional[Dict[str, Any]]:
    with transaction() as conn:
        return conn.execute(
            "SELECT id::text, org_id::text, password_hash, is_active FROM users WHERE email = %s",
            (email,),
        ).fetchone()


def log_failed_login(login: Optional[Dict[str, Any]], ip: Optional[str]) -> None:
    with transaction() as conn:
        audit(
            conn, "login_failed", ip=ip, resource_type="user" if login else None,
            resource_id=login and login["id"], org_id=login and login["org_id"],
        )


def get_profile(user_id: str) -> Dict[str, Any]:
    with transaction() as conn:
        return conn.execute(_PROFILE + "WHERE u.id = %s", (user_id,)).fetchone()


def list_users(actor: User, limit: int, offset: int) -> List[Dict[str, Any]]:
    with transaction() as conn:
        return conn.execute(
            _PROFILE + "WHERE u.org_id = %s ORDER BY u.email LIMIT %s OFFSET %s",
            (actor.org_id, limit, offset),
        ).fetchall()


def insert_user(
    conn: psycopg.Connection, *, email: str, password_hash: str, full_name: str, role: str,
    org_id: str, must_change_password: bool,
) -> Optional[str]:
    """Returns the new ID, or None if the email is taken."""
    row = conn.execute(
        """
        INSERT INTO users (email, password_hash, full_name, role, org_id, must_change_password)
        VALUES (%s, %s, %s, %s, %s, %s) ON CONFLICT (email) DO NOTHING RETURNING id::text
        """,
        (email, password_hash, full_name, role, org_id, must_change_password),
    ).fetchone()
    return row and row["id"]


def create_user(actor: User, email: str, password: str, full_name: str, role: str) -> Optional[str]:
    password_hash = hash_password(password)
    with transaction() as conn:
        user_id = insert_user(
            conn, email=email, password_hash=password_hash, full_name=full_name, role=role,
            org_id=actor.org_id, must_change_password=True,
        )
        if user_id:
            audit(conn, "user_created", actor, "user", user_id)
    return user_id


def update_user(actor: User, user_id: str, changes: Dict[str, Any]) -> bool:
    """Changes a user of the actor's organization. False if there is no such user."""
    values = dict(changes)
    if password := values.pop("password", None):
        values.update(password_hash=hash_password(password), must_change_password=True)
    with transaction() as conn:
        found = conn.execute(
            "SELECT 1 FROM users WHERE id = %s AND org_id = %s FOR NO KEY UPDATE",
            (user_id, actor.org_id),
        ).fetchone()
        if not found:
            return False
        for column, value in values.items():
            conn.execute(
                psycopg.sql.SQL("UPDATE users SET {} = %s WHERE id = %s").format(
                    psycopg.sql.Identifier(column)
                ),
                (value, user_id),
            )
        if password or values.get("is_active") is False:
            _revoke(conn, user_id)
        for name, value in changes.items():
            if name == "role":
                action = f"user_role_changed_to_{value}"
            elif name == "is_active":
                action = "user_activated" if value else "user_deactivated"
            else:
                action = f"user_{name}_changed"
            audit(conn, action, actor, "user", user_id)
    return True


def change_password(user: User, new_password: str, user_agent: Optional[str]) -> Tuple[str, str]:
    """Ends every session of the user and starts a new one. Returns (refresh token, session)."""
    password_hash = hash_password(new_password)
    with transaction() as conn:
        _lock_user(conn, user.id)
        conn.execute(
            "UPDATE users SET password_hash = %s, must_change_password = false WHERE id = %s",
            (password_hash, user.id),
        )
        _revoke(conn, user.id)
        audit(conn, "password_changed", user, "user", user.id)
        return _issue(conn, user.id, str(uuid.uuid4()), user_agent)


def _lock_user(conn: psycopg.Connection, user_id: str) -> Dict[str, Any]:
    """One session change at a time per user, so ending a session cannot miss a new token."""
    return conn.execute(
        "SELECT is_active, org_id::text, password_hash FROM users WHERE id = %s FOR NO KEY UPDATE",
        (user_id,),
    ).fetchone()


def _issue(
    conn: psycopg.Connection, user_id: str, family_id: str, user_agent: Optional[str]
) -> Tuple[str, str]:
    """The token ends after REFRESH_TOKEN_DAYS, or when the login is SESSION_MAX_DAYS old."""
    token = new_refresh_token()
    conn.execute(
        """
        INSERT INTO refresh_tokens (user_id, family_id, token_hash, expires_at, user_agent)
        VALUES (%(user)s, %(family)s, %(hash)s, LEAST(
            now() + make_interval(days => %(days)s),
            COALESCE((SELECT min(created_at) FROM refresh_tokens WHERE family_id = %(family)s), now())
                + make_interval(days => %(max_days)s)), %(agent)s)
        """,
        {
            "user": user_id, "family": family_id, "hash": hash_token(token),
            "days": settings.REFRESH_TOKEN_DAYS, "max_days": settings.SESSION_MAX_DAYS,
            "agent": (user_agent or "")[:300],
        },
    )
    return token, family_id


def _revoke(conn: psycopg.Connection, user_id: str, family_id: Optional[str] = None) -> None:
    conn.execute(
        "UPDATE refresh_tokens SET revoked_at = clock_timestamp()"
        " WHERE user_id = %s AND revoked_at IS NULL AND (%s::uuid IS NULL OR family_id = %s)",
        (user_id, family_id, family_id),
    )


def start_session(
    login: Dict[str, Any], ip: Optional[str], user_agent: Optional[str], new_hash: Optional[str]
) -> Optional[Tuple[str, str]]:
    """Returns (refresh token, session), or None if the account changed during the login."""
    with transaction() as conn:
        current = _lock_user(conn, login["id"])
        if not current["is_active"] or current["password_hash"] != login["password_hash"]:
            return None
        conn.execute(
            "UPDATE users SET last_login_at = now(), password_hash = COALESCE(%s, password_hash)"
            " WHERE id = %s",
            (new_hash, login["id"]),
        )
        audit(
            conn, "login", ip=ip, actor_id=login["id"], org_id=login["org_id"],
            resource_type="user", resource_id=login["id"],
        )
        return _issue(conn, login["id"], str(uuid.uuid4()), user_agent)


def _find_token(conn: psycopg.Connection, token: str) -> Optional[Dict[str, Any]]:
    """The token's row with its user locked, or None."""
    token_hash = hash_token(token)
    owner = conn.execute(
        "SELECT user_id::text FROM refresh_tokens WHERE token_hash = %s", (token_hash,)
    ).fetchone()
    if not owner:
        return None
    user = _lock_user(conn, owner["user_id"])
    row = conn.execute(
        """
        SELECT id, user_id::text, family_id::text, revoked_at IS NOT NULL AS used,
               expires_at <= now() AS expired,
               revoked_at > now() - make_interval(secs => %s) AS just_used
        FROM refresh_tokens WHERE token_hash = %s
        """,
        (REUSE_GRACE_SECONDS, token_hash),
    ).fetchone()
    return {**row, "is_active": user["is_active"], "org_id": user["org_id"]}


def rotate(
    token: str, ip: Optional[str], user_agent: Optional[str]
) -> Optional[Tuple[str, str, str]]:
    """Swaps a refresh token for a new one: (refresh token, session, user ID), or None."""
    with transaction() as conn:
        row = _find_token(conn, token)
        if not row or not row["is_active"] or row["expired"]:
            return None
        if row["used"]:
            if not row["just_used"]:
                # Someone kept a copy. It is unknown who is genuine, so the session ends for both.
                _revoke(conn, row["user_id"], row["family_id"])
                audit(
                    conn, "refresh_token_reused", ip=ip, org_id=row["org_id"],
                    resource_type="user", resource_id=row["user_id"],
                )
            return None
        conn.execute(
            "UPDATE refresh_tokens SET revoked_at = clock_timestamp() WHERE id = %s", (row["id"],)
        )
        return (*_issue(conn, row["user_id"], row["family_id"], user_agent), row["user_id"])


def end_session(token: str, ip: Optional[str]) -> None:
    with transaction() as conn:
        row = _find_token(conn, token)
        if row:
            _revoke(conn, row["user_id"], row["family_id"])
            audit(
                conn, "logout", ip=ip, actor_id=row["user_id"], org_id=row["org_id"],
                resource_type="user", resource_id=row["user_id"],
            )
