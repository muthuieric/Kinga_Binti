"""Login, sessions, roles, organizations and the audit log."""

import re
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone

import jwt
import psycopg
import pytest
from fastapi.routing import APIRoute
from fastapi.testclient import TestClient

from app import database, security
from app.config import settings
from app.main import app
from app.routers.narratives import ANALYSIS_FIELDS
from conftest import PASSWORD
from scripts import create_admin
from test_storage import SUBMISSION, postgres_down  # noqa: F401 (fixture)

ORIGIN = {"Origin": "http://localhost:3000"}


def web():
    """A browser: keeps cookies, sends no Authorization header."""
    return TestClient(app, base_url="https://testserver")


def login(client, user, password=PASSWORD):
    return client.post("/api/auth/login", json={"email": user["email"], "password": password})


@pytest.fixture
def other_org(owner):
    owner.execute("INSERT INTO organizations (name, slug) VALUES ('Other', 'other')")
    return "other"


@pytest.fixture
def actions(owner):
    return lambda: [r[0] for r in owner.execute("SELECT action FROM audit_logs ORDER BY id")]


# --- Every route -------------------------------------------------------------------------------



def all_routes():
    for route in app.routes:
        if hasattr(route, "effective_route_contexts"):  # routers, in newer FastAPI versions
            yield from route.effective_route_contexts()
        elif isinstance(route, APIRoute):
            yield route


ROUTES = sorted((m, r.path) for r in all_routes() for m in r.methods)


def call(client, method, path, **kwargs):
    path = re.sub(r"\{\w+\}", "00000000-0000-0000-0000-000000000000", path)
    return client.request(method, path, **kwargs)


def test_every_route_has_a_rule():
    known = {(m, p.rstrip("/")) for m, p in ROUTES}
    assert known == security.PUBLIC | security.ACCESS.keys()
    assert not security.PUBLIC & security.ACCESS.keys()
    # API docs are not routes with rules, so production has none.
    assert web().get("/docs").status_code == web().get("/openapi.json").status_code == 404


def test_every_other_route_needs_a_login():
    for method, path in ROUTES:
        if (method, path.rstrip("/")) not in security.PUBLIC:
            assert call(web(), method, path).status_code == 401, path


@pytest.mark.parametrize("role", sorted(security.EVERYONE))
def test_roles_are_refused_what_is_not_listed(make_user, role):
    headers = make_user(role)["headers"]
    for method, path in ROUTES:
        key = (method, path.rstrip("/"))
        if key in security.ACCESS and role not in security.ACCESS[key]:
            res = call(web(), method, path, headers=headers)
            assert (res.status_code, res.json()["detail"]) == (403, "Your role does not allow this."), path


def test_a_route_without_a_rule_is_refused(monkeypatch, make_user):
    monkeypatch.delitem(security.ACCESS, ("GET", "/api/stats"))
    assert web().get("/api/stats", headers=make_user()["headers"]).status_code == 403


# --- Login and tokens --------------------------------------------------------------------------


def test_web_login_uses_protected_cookies(make_user, actions):
    client, user = web(), make_user("reviewer")
    res = login(client, {"email": f"  {user['email'].upper()} "})
    assert res.status_code == 200
    assert res.json()["user"]["role"] == "reviewer" and "password_hash" not in res.text
    cookies = res.headers.get_list("set-cookie")
    assert len(cookies) == 3
    for cookie in cookies:
        assert all(flag in cookie for flag in ("HttpOnly", "Secure", "SameSite=lax")), cookie
    me = client.get("/api/auth/me").json()
    assert (me["email"], me["org_slug"]) == (user["email"], "default")
    assert me["last_login_at"]
    assert actions() == ["login"]


def test_mobile_uses_the_bearer_token(make_user):
    tokens = login(web(), make_user()).json()
    headers = {"Authorization": f"Bearer {tokens['access_token']}"}
    assert web().get("/api/auth/me", headers=headers).status_code == 200
    # A refresh token is not an access token.
    headers = {"Authorization": f"Bearer {tokens['refresh_token']}"}
    assert web().get("/api/auth/me", headers=headers).status_code == 401


def test_no_reply_may_be_kept(make_user):
    user = as_user(make_user())
    replies = [
        user.get("/api/narratives"), user.get("/api/export"), user.get("/api/stats"), web().get("/api/narratives"),
        user.get("/api/none"), user.post("/api/narratives/submit", content=b"x" * (10 * 1024 * 1024 + 1)),
    ]
    assert [r.status_code for r in replies[:2]] == [200, 200] and replies[-1].status_code == 413
    assert {r.headers.get("cache-control") for r in replies} == {"no-store"}


def test_failed_logins_all_look_the_same(make_user, owner):
    user, inactive = make_user(), make_user()
    owner.execute("UPDATE users SET is_active = false WHERE id = %s", (inactive["id"],))
    answers = {
        (r.status_code, r.text)
        for r in (
            login(web(), user, "wrong password"),
            login(web(), inactive),
            login(web(), {"email": "nobody@example.org"}),
            login(web(), {"email": "null\0@example.org"}),
        )
    }
    assert len(answers) == 1 and answers.pop()[0] == 401
    logged = owner.execute("SELECT * FROM audit_logs").fetchall()
    assert len(logged) == 4
    assert "nobody" not in str(logged) and "wrong password" not in str(logged)


def test_logins_are_rate_limited_even_in_parallel(make_user):
    user = make_user()
    with ThreadPoolExecutor(10) as pool:
        codes = sorted(pool.map(lambda _: login(web(), user, "wrong").status_code, range(10)))
    assert codes == [401] * 5 + [429] * 5
    blocked = login(web(), user)
    assert blocked.status_code == 429 and int(blocked.headers["retry-after"]) > 0
    assert login(web(), make_user()).status_code == 200  # other accounts still work


def test_forged_and_expired_tokens_are_refused(make_user):
    user = make_user()
    claims = jwt.decode(user["token"], settings.JWT_SECRET_KEY, algorithms=["HS256"], issuer="kinga-binti")
    expired = {**claims, "exp": datetime.now(timezone.utc) - timedelta(seconds=1)}
    for token in (
        jwt.encode(claims, "another-secret-" * 3, algorithm="HS256"),
        jwt.encode(claims, None, algorithm="none"),
        jwt.encode(expired, settings.JWT_SECRET_KEY, algorithm="HS256"),
        jwt.encode({**claims, "iss": "x"}, settings.JWT_SECRET_KEY, algorithm="HS256"),
        "nonsense",
        "",
    ):
        res = web().get("/api/auth/me", headers={"Authorization": f"Bearer {token}"})
        assert res.status_code == 401


def test_only_hashes_are_stored(make_user, owner):
    tokens = login(web(), make_user()).json()
    stored = str(owner.execute("SELECT * FROM refresh_tokens").fetchall())
    stored += str(owner.execute("SELECT * FROM users").fetchall())
    stored += str(owner.execute("SELECT * FROM audit_logs").fetchall())
    assert security.hash_token(tokens["refresh_token"]) in stored
    assert "$argon2id$" in stored
    for secret in (tokens["refresh_token"], tokens["access_token"], PASSWORD):
        assert secret not in stored


@pytest.mark.parametrize("secret", ["", "x" * 31, "change-me-" * 5])
def test_the_api_does_not_start_without_a_signing_secret(monkeypatch, secret):
    monkeypatch.setattr(settings, "JWT_SECRET_KEY", secret)
    with pytest.raises(RuntimeError, match="JWT_SECRET_KEY"):
        with TestClient(app):
            pass


# --- Refresh and logout ------------------------------------------------------------------------


def refresh(token):
    return web().post("/api/auth/refresh", json={"refresh_token": token})


def me(tokens):
    headers = {"Authorization": f"Bearer {tokens['access_token']}"}
    return web().get("/api/auth/me", headers=headers).status_code


def test_reusing_an_old_refresh_token_ends_the_session(make_user, owner, actions):
    user = make_user()
    first, elsewhere = login(web(), user).json(), login(web(), user).json()
    second = refresh(first["refresh_token"]).json()
    assert second["refresh_token"] != first["refresh_token"]
    # Two tabs at once: refused, but the session goes on.
    assert refresh(first["refresh_token"]).status_code == 401
    assert me(second) == 200

    owner.execute("UPDATE refresh_tokens SET revoked_at = revoked_at - interval '1 minute'")
    assert refresh(first["refresh_token"]).status_code == 401
    assert me(second) == 401
    assert refresh(second["refresh_token"]).status_code == 401
    assert "refresh_token_reused" in actions()
    assert me(elsewhere) == 200  # the user's other login is untouched


def test_simultaneous_refreshes_give_one_new_token(make_user):
    token = login(web(), make_user()).json()["refresh_token"]
    with ThreadPoolExecutor(6) as pool:
        results = list(pool.map(refresh, [token] * 6))
    assert sorted(r.status_code for r in results) == [200] + [401] * 5
    [winner] = [r.json() for r in results if r.status_code == 200]
    assert me(winner) == 200


def test_web_refresh_keeps_the_token_out_of_the_page(make_user):
    client = web()
    login(client, make_user())
    old = client.cookies["kb_refresh"]
    res = client.post("/api/auth/refresh", headers=ORIGIN)
    assert res.status_code == 200 and res.json()["refresh_token"] is None
    assert client.cookies["kb_refresh"] != old
    assert client.get("/api/auth/me").status_code == 200


def test_expired_refresh_tokens_are_refused(make_user, owner):
    tokens = login(web(), make_user()).json()
    owner.execute("UPDATE refresh_tokens SET expires_at = now()")
    assert refresh(tokens["refresh_token"]).status_code == 401
    assert me(tokens) == 401


def test_a_login_ends_however_often_it_is_used(make_user, owner):
    tokens = login(web(), make_user()).json()
    owner.execute("UPDATE refresh_tokens SET created_at = now() - interval '29 days'")
    second = refresh(tokens["refresh_token"]).json()["refresh_token"]
    days_left = "SELECT extract(epoch FROM max(expires_at) - now()) / 86400 FROM refresh_tokens WHERE revoked_at IS NULL AND token_hash = %s"
    assert 0.9 < owner.execute(days_left, (security.hash_token(second),)).fetchone()[0] <= 1
    # Two days later
    owner.execute("UPDATE refresh_tokens SET created_at = created_at - interval '2 days', expires_at = expires_at - interval '2 days'")
    assert refresh(second).status_code == 401


def test_the_web_app_never_gets_the_refresh_token_in_a_reply(make_user):
    user, client = make_user(), web()
    res = client.post("/api/auth/login", json={"email": user["email"], "password": PASSWORD, "cookie_session": True})
    assert res.status_code == 200 and res.json()["refresh_token"] is None
    body = {"current_password": PASSWORD, "new_password": "another password", "cookie_session": True}
    res = client.post("/api/auth/change-password", json=body)
    assert res.status_code == 200 and res.json()["refresh_token"] is None
    assert client.post("/api/auth/refresh").status_code == 200  # the cookie works


def test_logout_ends_the_session_on_the_server(make_user, actions):
    client = web()
    tokens = login(client, make_user()).json()
    assert client.post("/api/auth/logout").status_code == 204
    assert not client.cookies
    assert me(tokens) == 401
    assert refresh(tokens["refresh_token"]).status_code == 401
    assert actions() == ["login", "logout"]
    assert client.post("/api/auth/logout").status_code == 204  # harmless without a session


def test_other_sites_cannot_use_the_cookies(make_user):
    client = web()
    login(client, make_user())
    evil = {"Origin": "https://evil.example"}
    for path in ("/api/narratives/submit", "/api/auth/refresh", "/api/auth/logout"):
        assert client.post(path, json={}, headers=evil).status_code == 403, path
    assert client.post("/api/narratives/submit", json=SUBMISSION, headers=ORIGIN).status_code == 201


def test_auth_answers_503_during_an_outage(make_user, postgres_down):  # noqa: F811
    assert login(web(), {"email": "a@example.org"}).status_code == 503
    assert refresh("x").status_code == 503


# --- Users -------------------------------------------------------------------------------------


def as_user(user):
    client = web()
    client.headers.update(user["headers"])
    return client


NEW_USER = {"email": "New@Example.org", "full_name": "New", "role": "field_worker", "password": "temporary password"}


def test_new_users_must_replace_their_password(make_user, actions):
    admin = as_user(make_user())
    created = admin.post("/api/auth/users", json=NEW_USER)
    assert created.status_code == 201
    assert created.json()["email"] == "new@example.org" and created.json()["must_change_password"]
    assert admin.post("/api/auth/users", json=NEW_USER).status_code == 409

    client = web()
    first = login(client, NEW_USER, NEW_USER["password"]).json()
    assert client.get("/api/auth/me").status_code == 200
    assert client.get("/api/narratives").status_code == 403

    def change(current, new):
        body = {"current_password": current, "new_password": new}
        return client.post("/api/auth/change-password", json=body).status_code

    assert change("wrong", "another password") == 400
    assert change(NEW_USER["password"], NEW_USER["password"]) == 400
    assert change(NEW_USER["password"], "short") == 422
    assert change(NEW_USER["password"], "another password") == 200
    assert client.get("/api/narratives").status_code == 200
    assert me(first) == 401
    assert login(web(), NEW_USER, NEW_USER["password"]).status_code == 401
    changes = [a for a in actions() if "log" not in a and "read" not in a]
    assert changes == ["user_created", "password_changed"]


@pytest.mark.parametrize("password, easy", [
    ("password1234", True), ("P@ssw0rd2026!", True), ("123456789012", True), ("KingaBinti2026", True),
    ("aaaaaaaaaaaa", True), ("wanjiku.2026", True), ("Wanjiku Example", True),
    ("correct horse battery", False), ("maji ndizi baiskeli", False), ("k7mq2xw9hbtr4ncz", False),
])
def test_easy_passwords(password, easy):
    assert security.is_easy_password(password, "wanjiku@example.org", "Wanjiku Example") == easy


def test_easy_passwords_are_refused_when_they_are_set(make_user):
    user = make_user()
    admin, worker = as_user(user), make_user("field_worker")
    easy = "password1234"
    replies = [
        admin.post("/api/auth/users", json={**NEW_USER, "password": easy}),
        admin.patch(f"/api/auth/users/{worker['id']}", json={"password": easy}),
        admin.post("/api/auth/change-password", json={"current_password": PASSWORD, "new_password": easy}),
    ]
    for res in replies:
        assert res.status_code == 400 and "too easy to guess" in res.json()["detail"]
    assert login(web(), worker).status_code == 200


def test_users_come_in_pages(make_user):
    admin = as_user(make_user())
    for _ in range(3):
        make_user("field_worker")
    everyone = admin.get("/api/auth/users").json()
    assert len(everyone) == 5  # with the admin of every test
    pages = [admin.get("/api/auth/users", params={"limit": 2, "offset": n}).json() for n in (0, 2, 4, 6)]
    assert [len(p) for p in pages] == [2, 2, 1, 0] and sum(pages, []) == everyone
    assert admin.get("/api/auth/users?limit=1000").status_code == 422


def test_changes_to_a_user_take_effect_at_once(make_user, actions):
    admin, worker = as_user(make_user()), make_user("field_worker")
    url = f"/api/auth/users/{worker['id']}"
    assert as_user(worker).get("/api/export").status_code == 403
    assert admin.patch(url, json={"role": "coordinator"}).json()["role"] == "coordinator"
    assert as_user(worker).get("/api/export").status_code == 200
    assert admin.patch(url, json={"is_active": False}).status_code == 200
    assert as_user(worker).get("/api/stats").status_code == 401
    assert login(web(), worker).status_code == 401
    admin.patch(url, json={"is_active": True, "password": "temporary password"})
    assert as_user(worker).get("/api/stats").status_code == 401  # old sessions stay ended
    assert login(web(), worker, "temporary password").json()["user"]["must_change_password"]
    assert [a for a in actions() if a.startswith("user_")] == [
        "user_role_changed_to_coordinator", "user_deactivated", "user_activated", "user_password_changed",
    ]
    for bad in ({"role": "owner"}, {"role": None}, {"email": "x@example.org"}, {"org_id": "x"}):
        assert admin.patch(url, json=bad).status_code == 422, bad


def test_admins_manage_only_their_organization_and_not_themselves(make_user, other_org):
    me_, stranger = make_user(), make_user(org=other_org)
    admin = as_user(me_)
    assert admin.patch(f"/api/auth/users/{stranger['id']}", json={"is_active": False}).status_code == 404
    assert [u["id"] for u in admin.get("/api/auth/users").json() if u["id"] == stranger["id"]] == []
    for change in ({"role": "reviewer"}, {"is_active": False}, {"password": "temporary password"}):
        assert admin.patch(f"/api/auth/users/{me_['id']}", json=change).status_code == 400
    assert admin.patch(f"/api/auth/users/{me_['id']}", json={"full_name": "Me"}).json()["full_name"] == "Me"


def test_create_admin_command(monkeypatch, capsys, actions):
    monkeypatch.setattr(create_admin.database, "close_pool", lambda: None)
    monkeypatch.setattr(create_admin.database, "open_pool", lambda: None)
    monkeypatch.setattr("sys.argv", ["create_admin"])
    values = {"ADMIN_EMAIL": "Boss@example.org", "ADMIN_FULL_NAME": "Boss", "ADMIN_PASSWORD": "tooshort"}
    for name, value in values.items():
        monkeypatch.setenv(name, value)
    with pytest.raises(SystemExit) as refused:
        create_admin.main()
    assert "password" in str(refused.value) and "tooshort" not in str(refused.value)

    monkeypatch.setenv("ADMIN_PASSWORD", PASSWORD)
    create_admin.main()
    assert PASSWORD not in capsys.readouterr().out
    assert login(web(), {"email": "boss@example.org"}).json()["user"]["role"] == "admin"
    with pytest.raises(SystemExit, match="already"):
        create_admin.main()
    assert actions() == ["admin_created_from_command_line", "login"]


# --- Organizations -----------------------------------------------------------------------------


def test_users_only_reach_their_own_organization(make_user, other_org):
    worker, colleague = as_user(make_user("field_worker")), as_user(make_user("field_worker"))
    boss, stranger = as_user(make_user("coordinator")), as_user(make_user("coordinator", org=other_org))
    nid = worker.post("/api/narratives/submit", json=SUBMISSION).json()["narrative_id"]

    def seen(client):
        return len(client.get("/api/narratives").json()), client.get("/api/stats").json()["total_narratives"]

    assert (seen(worker), seen(colleague), seen(boss), seen(stranger)) == ((1, 1), (0, 0), (1, 1), (0, 0))
    assert len(boss.get("/api/export").json()) == 1 and stranger.get("/api/export").json() == []
    assert stranger.get("/api/narratives/validation-report").json()["total_evaluated"] == 0
    points = stranger.get("/api/narratives/geographic-heatmap").json()["data_points"]
    assert sum(p["total"] for p in points) == 0
    assert stranger.get("/api/ethics/audit-ledger").json()["total_records"] == 0
    # The answer does not reveal that the record exists.
    assert stranger.post(f"/api/ethics/withdraw-consent/{nid}").status_code == 404
    assert seen(boss) == (1, 1)
    assert boss.post(f"/api/ethics/withdraw-consent/{nid}").status_code == 200


def test_field_workers_withdraw_only_their_own(make_user, row_counts):
    worker, colleague = as_user(make_user("field_worker")), as_user(make_user("field_worker"))
    nid = worker.post("/api/narratives/submit", json=SUBMISSION).json()["narrative_id"]
    url = f"/api/ethics/withdraw-consent/{nid}"
    assert colleague.post(url).status_code == 404
    assert as_user(make_user("reviewer")).post(url).status_code == 403
    assert row_counts() == (1, 1, 1, 0)
    assert worker.post(url).json()["status"] == "revoked"
    assert row_counts() == (0, 0, 1, 1)


def test_field_workers_never_get_the_analysis(make_user):
    worker, coordinator = as_user(make_user("field_worker")), as_user(make_user("coordinator"))
    text = {**SUBMISSION, "narrative": "Ukeketaji unaendelea kijijini",
            "narrative_id": "6f0b1f9e-5f0c-4a53-9d8a-0c2f3f0d1e11"}
    replies = [worker.post(path, json=text) for path in ("/api/narratives/submit", "/submit")]
    assert [r.json()["status"] for r in replies] == ["created", "existing"]
    assert [r.json()["analysis"] for r in replies] == [None, None]

    def seen(client):
        record = client.get("/api/narratives").json()[0]
        stats = client.get("/api/stats").json()
        return [record[k] for k in ANALYSIS_FIELDS] + [
            stats[k] for k in ("by_category", "by_stance", "signals_by_sub_county")
        ]

    assert seen(worker) == [None] * len(ANALYSIS_FIELDS) + [{}] * 3
    shown = seen(coordinator)
    assert shown[0] == "FGM" and None not in shown[:6] and {} not in shown
    assert shown[6:8] == [None, None]  # not reviewed yet
    assert coordinator.post("/api/narratives/submit", json=SUBMISSION).json()["analysis"]
    # What a category filter finds would give it away.
    assert worker.get("/api/narratives", params={"category": "FGM"}).status_code == 403
    assert len(coordinator.get("/api/narratives", params={"category": "FGM"}).json()) == 1


@pytest.mark.parametrize(
    "role, expected", [("field_worker", 403), ("reviewer", 403), ("coordinator", 200), ("admin", 200)]
)
def test_who_may_read_the_consent_ledger(make_user, role, expected):
    assert as_user(make_user(role)).get("/api/ethics/audit-ledger").status_code == expected


def test_samples_cannot_be_generated_in_production(make_user, monkeypatch, row_counts):
    admin = as_user(make_user())
    monkeypatch.setattr(settings, "IS_PRODUCTION", True)
    assert admin.post("/api/narratives/seed-corpus?count=5").status_code == 403
    assert row_counts() == (0, 0, 0, 0)
    monkeypatch.setattr(settings, "IS_PRODUCTION", False)
    assert admin.post("/api/narratives/seed-corpus?count=5").status_code == 200


def test_only_listed_sites_may_read_replies():
    def cors(origin):
        ask = {"Origin": origin, "Access-Control-Request-Method": "PATCH"}
        res = web().options("/api/auth/users/x", headers=ask)
        return res.headers.get("access-control-allow-origin"), res.headers.get("access-control-allow-credentials")

    assert cors(ORIGIN["Origin"]) == (ORIGIN["Origin"], "true")
    assert cors("https://evil.example")[0] is None


@pytest.mark.parametrize(
    "name, value", [("CORS_ORIGINS", ["*"]), ("CORS_ORIGINS", ["https://*.example.org"]), ("COOKIE_SECURE", False)]
)
def test_the_api_does_not_start_with_unsafe_settings(monkeypatch, name, value):
    monkeypatch.setattr(settings, "IS_PRODUCTION", True)
    monkeypatch.setattr(settings, name, value)
    with pytest.raises(RuntimeError, match=name):
        security.check_settings()


def test_real_narratives_need_an_organization(owner):
    with pytest.raises(psycopg.errors.CheckViolation):
        owner.execute(
            "INSERT INTO narratives (id, age_band, gender, sub_county, source_org, origin)"
            " VALUES (gen_random_uuid(), '50+', 'Male', 'Narok East', 'X', 'field')"
        )


# --- Audit log ---------------------------------------------------------------------------------


def test_actions_are_logged_with_ids_only(make_user, owner):
    user = make_user()
    client = as_user(user)
    nid = client.post("/api/narratives/submit", json=SUBMISSION).json()["narrative_id"]
    client.get("/api/narratives")
    client.get("/api/export")
    client.get("/api/ethics/audit-ledger")
    client.post(f"/api/ethics/withdraw-consent/{nid}")
    rows = owner.execute(
        "SELECT action, actor_user_id::text, org_id::text, resource_id FROM audit_logs ORDER BY id"
    ).fetchall()
    who = (user["id"], user["org_id"])
    assert rows == [
        ("narrative_created", *who, nid), ("narratives_read", *who, None),
        ("narratives_exported", *who, None), ("consent_ledger_read", *who, None),
        ("consent_withdrawn", *who, nid),
    ]
    assert SUBMISSION["narrative"] not in str(owner.execute("SELECT * FROM audit_logs").fetchall())


def test_nothing_happens_if_it_cannot_be_logged(make_user, break_step, row_counts):
    client = as_user(make_user())
    nid = client.post("/api/narratives/submit", json=SUBMISSION).json()["narrative_id"]
    break_step("INSERT", "audit_logs")
    assert client.post("/api/narratives/submit", json=SUBMISSION).status_code == 503
    assert client.post(f"/api/ethics/withdraw-consent/{nid}").status_code == 503
    for path in ("/api/export", "/api/narratives", "/api/ethics/audit-ledger"):
        assert client.get(path).status_code == 503, path
    assert row_counts() == (1, 1, 1, 0)


def test_the_app_role_has_only_the_rights_it_needs(owner):
    def denied(sql):
        with pytest.raises(database.StorageError) as caught:
            with database.transaction() as conn:
                conn.execute(sql)
        assert isinstance(caught.value.__cause__, psycopg.errors.InsufficientPrivilege), sql

    for sql in (
        "UPDATE audit_logs SET action = 'x'",
        "DELETE FROM audit_logs",
        "TRUNCATE audit_logs",
        "UPDATE consent_events SET event = 'granted'",
        "DELETE FROM users",
        "UPDATE users SET org_id = gen_random_uuid()",
        "UPDATE users SET email = 'x'",
        "UPDATE refresh_tokens SET expires_at = now()",
        "DELETE FROM refresh_tokens",
        "UPDATE narratives SET org_id = NULL",
        "UPDATE lexicon_terms SET weight = 1",
        "DELETE FROM lexicon_terms",
        "INSERT INTO organizations (name, slug) VALUES ('X', 'x')",
        "CREATE TABLE x ()",
        "ALTER TABLE users ADD x int",
        "DROP TABLE audit_logs",
    ):
        denied(sql)
    # Not even the owner can rewrite the log by accident.
    with pytest.raises(psycopg.errors.RaiseException, match="append-only"):
        owner.execute("DELETE FROM audit_logs")
