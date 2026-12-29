"""
Runs every backend test on a real but separate PostgreSQL database, "kingabinti_test".

Uses the server and passwords from .env or the environment, but never the app's own database.
The tables are emptied before each test.
"""

import os
import sys
import uuid

import psycopg
import pytest

os.environ["APP_ENV"] = "production"
sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

from app import accounts, database, security  # noqa: E402
from app.config import settings  # noqa: E402
from app.main import app  # noqa: E402, F401 (loaded with production settings)
from app.nlp.classifier import classifier_engine  # noqa: E402
from app.setup_database import connect_as_owner, setup_database  # noqa: E402

# Another name lets parts of the tests run side by side; empty_database() checks its ending.
TEST_DATABASE = os.environ.get("TEST_DATABASE", "kingabinti_test")
settings.IS_PRODUCTION = False  # lets tests generate samples; test_auth.py covers production
settings.JWT_SECRET_KEY = "only-for-tests-" * 3
settings.CONSENT_SIGNING_KEY = "consent-tests-only-" * 3
PASSWORD = "correct horse battery"
_PASSWORD_HASH = security.hash_password(PASSWORD)


@pytest.fixture(scope="session")
def owner():
    """A connection as the database owner, for preparing tests and causing failures."""
    settings.POSTGRES_DB = TEST_DATABASE
    try:
        connect_as_owner("postgres").close()
    except psycopg.Error as exc:
        pytest.exit(f"The tests need PostgreSQL (see docs/TECHNICAL.md, Tests): {exc}", returncode=2)
    setup_database()
    with connect_as_owner(TEST_DATABASE) as conn:
        yield conn


@pytest.fixture(autouse=True)
def empty_database(owner):
    assert settings.POSTGRES_DB.endswith("_test")
    assert owner.info.dbname.endswith("_test")
    with owner.transaction():
        # Only a superuser can switch off the trigger that keeps consent_events append-only.
        owner.execute("SET LOCAL session_replication_role = replica")
        owner.execute("TRUNCATE narratives, narrative_contents, consent_events, users, refresh_tokens, audit_logs, lexicon_terms, jobs, narrative_reviews, review_answers, online_items, online_seen, online_status, online_schedule")
        owner.execute("DELETE FROM organizations WHERE slug <> 'default'")
    security.login_limiter.reset()
    classifier_engine.use_added_terms([])
    if database._pool is None:
        database.open_pool()


@pytest.fixture
def make_user():
    """make_user(role) adds a user and returns it; its password is PASSWORD."""

    def make(role="admin", org="default", must_change_password=False):
        with database.transaction() as conn:
            org_id = conn.execute(
                "SELECT id::text FROM organizations WHERE slug = %s", (org,)
            ).fetchone()["id"]
            email = f"{role}-{uuid.uuid4().hex[:8]}@example.org"
            user_id = accounts.insert_user(
                conn, email=email, password_hash=_PASSWORD_HASH, full_name="Test", role=role,
                org_id=org_id, must_change_password=must_change_password,
            )
            _, session = accounts._issue(conn, user_id, str(uuid.uuid4()), None)
        token = security.create_access_token(user_id, session)
        return {
            "id": user_id, "email": email, "org_id": org_id, "token": token,
            "headers": {"Authorization": f"Bearer {token}"},
            "user": database.User(user_id, org_id, role, must_change_password, None),
        }

    return make


@pytest.fixture(autouse=True)
def log_in(request, empty_database, make_user):
    """The test module's `client` sends its requests as an admin."""
    client = getattr(request.module, "client", None)
    admin = make_user()
    if client is not None:
        client.cookies.clear()
        client.headers["Authorization"] = admin["headers"]["Authorization"]
    return admin


@pytest.fixture
def break_step(owner):
    """break_step("INSERT", "narratives") makes PostgreSQL fail that step until it is undone."""
    broken = []

    def undo():
        while broken:
            owner.execute(f"DROP TRIGGER broken ON {broken.pop()}")

    def do(operation, table):
        owner.execute(
            "CREATE OR REPLACE FUNCTION fail() RETURNS trigger LANGUAGE plpgsql AS"
            " $$ BEGIN RAISE EXCEPTION 'secret'; END $$"
        )
        owner.execute(
            f"CREATE TRIGGER broken BEFORE {operation} ON {table} FOR EACH ROW EXECUTE FUNCTION fail()"
        )
        broken.append(table)
        return undo

    yield do
    undo()


@pytest.fixture
def row_counts(owner):
    """Numbers of narratives, contents, granted and withdrawn events."""

    def count():
        return owner.execute(
            """
            SELECT (SELECT count(*) FROM narratives), (SELECT count(*) FROM narrative_contents),
                   (SELECT count(*) FROM consent_events WHERE event = 'granted'),
                   (SELECT count(*) FROM consent_events WHERE event = 'withdrawn')
            """
        ).fetchone()

    return count
