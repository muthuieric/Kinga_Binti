"""Login, sessions and user management."""

from datetime import datetime
from typing import Annotated, List, Literal, Optional
from uuid import UUID

from fastapi import APIRouter, HTTPException, Query, Request, Response, status
from pydantic import AfterValidator, BaseModel, ConfigDict, Field, StringConstraints

from .. import accounts
from ..config import settings
from ..schemas import no_null_characters
from ..security import (
    ACCESS_COOKIE,
    REFRESH_COOKIE,
    SESSION_COOKIE,
    CurrentUser,
    client_ip,
    create_access_token,
    hash_password,
    is_easy_password,
    login_limiter,
    needs_rehash,
    refuse_foreign_origin,
    verify_password,
)

router = APIRouter(prefix="/auth", tags=["Accounts"])

Role = Literal["field_worker", "reviewer", "coordinator", "admin"]
Email = Annotated[
    str,
    StringConstraints(
        strip_whitespace=True, to_lower=True, max_length=254,
        pattern=r"^[^@\s\x00]+@[^@\s\x00]+\.[^@\s\x00]+$",
    ),
]
NewPassword = Annotated[str, Field(min_length=12, max_length=128)]
AnyPassword = Annotated[str, Field(max_length=128)]
FullName = Annotated[
    str,
    StringConstraints(strip_whitespace=True, min_length=1, max_length=200),
    AfterValidator(no_null_characters),
]


class LoginRequest(BaseModel):
    email: Annotated[str, StringConstraints(strip_whitespace=True, to_lower=True, max_length=254)]
    password: AnyPassword
    cookie_session: bool = Field(False, description="Leave the refresh token out of the reply")


class RefreshRequest(BaseModel):
    refresh_token: Optional[str] = Field(default=None, max_length=200)


class ChangePasswordRequest(BaseModel):
    current_password: AnyPassword
    new_password: NewPassword
    cookie_session: bool = False


class CreateUserRequest(BaseModel):
    email: Email
    full_name: FullName
    role: Role
    password: NewPassword = Field(..., description="Temporary: the user must replace it")


class UpdateUserRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    full_name: FullName = None
    role: Role = None
    is_active: bool = None
    password: NewPassword = Field(default=None, description="Temporary: the user must replace it")


class Profile(BaseModel):
    id: str
    email: str
    full_name: str
    role: Role
    is_active: bool
    must_change_password: bool
    created_at: datetime
    last_login_at: Optional[datetime]
    org_id: str
    org_name: str
    org_slug: str


class TokenResponse(BaseModel):
    access_token: str
    # Left out when it came from a cookie, because page scripts should not see it.
    refresh_token: Optional[str]
    token_type: Literal["bearer"] = "bearer"
    expires_in: int
    user: Profile


def _reply(
    response: Response, user_id: str, refresh_token: str, session_id: str, in_body: bool = True
) -> TokenResponse:
    access_token = create_access_token(user_id, session_id)
    cookie = {"httponly": True, "secure": settings.COOKIE_SECURE, "samesite": "lax"}
    response.set_cookie(
        ACCESS_COOKIE, access_token, max_age=settings.ACCESS_TOKEN_MINUTES * 60, path="/", **cookie
    )
    response.set_cookie(
        REFRESH_COOKIE, refresh_token, max_age=settings.REFRESH_TOKEN_DAYS * 86400,
        path="/api/auth", **cookie,
    )
    response.set_cookie(
        SESSION_COOKIE, "1", max_age=settings.REFRESH_TOKEN_DAYS * 86400, path="/", **cookie
    )
    response.headers["Cache-Control"] = "no-store"
    return TokenResponse(
        access_token=access_token,
        refresh_token=refresh_token if in_body else None,
        expires_in=settings.ACCESS_TOKEN_MINUTES * 60,
        user=accounts.get_profile(user_id),
    )


def _refuse_easy(password: str, *personal: str) -> None:
    if is_easy_password(password, *personal):
        raise HTTPException(
            status.HTTP_400_BAD_REQUEST,
            "This password is too easy to guess. Use a few words that do not belong together.",
        )


def _refresh_token(request: Request, body: Optional[RefreshRequest]) -> tuple[Optional[str], bool]:
    """The token, and whether it came from a cookie."""
    if body and body.refresh_token:
        return body.refresh_token, False
    refuse_foreign_origin(request)
    return request.cookies.get(REFRESH_COOKIE), True


@router.post("/login", response_model=TokenResponse)
def login(body: LoginRequest, request: Request, response: Response):
    """Sets cookies for the web app; other clients send `Authorization: Bearer <access_token>`."""
    ip, user_agent = client_ip(request), request.headers.get("user-agent")
    login_limiter.start(body.email, ip)
    found = None if "\0" in body.email else accounts.find_login(body.email)
    session = None
    if verify_password(found and found["password_hash"], body.password) and found["is_active"]:
        new_hash = hash_password(body.password) if needs_rehash(found["password_hash"]) else None
        session = accounts.start_session(found, ip, user_agent, new_hash)
    if not session:
        accounts.log_failed_login(found, ip)
        # The same answer whether the email, the password or the account is the problem.
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "The email or password is wrong.")
    login_limiter.succeeded(body.email, ip)
    return _reply(response, found["id"], *session, in_body=not body.cookie_session)


@router.post("/refresh", response_model=TokenResponse)
def refresh(request: Request, response: Response, body: Optional[RefreshRequest] = None):
    """Each refresh token works once. Using one again ends the session."""
    token, from_cookie = _refresh_token(request, body)
    rotated = token and accounts.rotate(token, client_ip(request), request.headers.get("user-agent"))
    if not rotated:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Please log in again.")
    refresh_token, session_id, user_id = rotated
    return _reply(response, user_id, refresh_token, session_id, in_body=not from_cookie)


@router.post("/logout", status_code=status.HTTP_204_NO_CONTENT)
def logout(request: Request, response: Response, body: Optional[RefreshRequest] = None):
    token, _ = _refresh_token(request, body)
    if token:
        accounts.end_session(token, client_ip(request))
    cookie = {"httponly": True, "secure": settings.COOKIE_SECURE, "samesite": "lax"}
    response.delete_cookie(ACCESS_COOKIE, path="/", **cookie)
    response.delete_cookie(SESSION_COOKIE, path="/", **cookie)
    response.delete_cookie(REFRESH_COOKIE, path="/api/auth", **cookie)


@router.get("/me", response_model=Profile)
def me(user: CurrentUser):
    return accounts.get_profile(user.id)


@router.post("/change-password", response_model=TokenResponse)
def change_password(
    body: ChangePasswordRequest, user: CurrentUser, request: Request, response: Response
):
    """Logs the user out everywhere else."""
    profile = accounts.get_profile(user.id)
    email = profile["email"]
    login_limiter.start(email, user.ip)
    if not verify_password(accounts.find_login(email)["password_hash"], body.current_password):
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "The current password is wrong.")
    login_limiter.succeeded(email, user.ip)
    if body.new_password == body.current_password:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "The new password must be different.")
    _refuse_easy(body.new_password, email, profile["full_name"])
    session = accounts.change_password(user, body.new_password, request.headers.get("user-agent"))
    return _reply(response, user.id, *session, in_body=not body.cookie_session)


@router.get("/users", response_model=List[Profile])
def list_users(
    user: CurrentUser,
    limit: int = Query(50, ge=1, le=200),
    offset: int = Query(0, ge=0, le=1_000_000),
):
    """One page of the users of the admin's own organization, by email."""
    return accounts.list_users(user, limit, offset)


@router.post("/users", response_model=Profile, status_code=status.HTTP_201_CREATED)
def create_user(body: CreateUserRequest, user: CurrentUser):
    """Adds a user to the admin's own organization."""
    _refuse_easy(body.password, body.email, body.full_name)
    user_id = accounts.create_user(user, body.email, body.password, body.full_name, body.role)
    if not user_id:
        raise HTTPException(status.HTTP_409_CONFLICT, "This email is already in use.")
    return accounts.get_profile(user_id)


@router.patch("/users/{user_id}", response_model=Profile)
def update_user(user_id: UUID, body: UpdateUserRequest, user: CurrentUser):
    changes = body.model_dump(exclude_unset=True)
    # So that an organization always keeps an admin.
    if str(user_id) == user.id and changes.keys() - {"full_name"}:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "You can only change your own name here.")
    if body.password:
        _refuse_easy(body.password)
    if not accounts.update_user(user, str(user_id), changes):
        raise HTTPException(status.HTTP_404_NOT_FOUND, "There is no such user.")
    return accounts.get_profile(str(user_id))
