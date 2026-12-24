"""
Runs every backend test on a real but separate PostgreSQL database, "kingabinti_test".

Uses the server and passwords from .env or the environment, but never the app's own database.
The tables are emptied before each test.
"""

import os
import sys

import psycopg
import pytest

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

from app import database  # noqa: E402
from app.config import settings  # noqa: E402
from app.setup_database import connect_as_owner, setup_database  # noqa: E402

TEST_DATABASE = "kingabinti_test"


@pytest.fixture(scope="session")
def owner():
    """A connection as the database owner, for preparing tests and causing failures."""
    settings.POSTGRES_DB = TEST_DATABASE
    try:
        connect_as_owner("postgres").close()
    except psycopg.Error as exc:
        pytest.exit(f"The tests need PostgreSQL (see README, Running Tests): {exc}", returncode=2)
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
        owner.execute("TRUNCATE narratives, narrative_contents, consent_events")
    if database._pool is None:
        database.open_pool()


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
