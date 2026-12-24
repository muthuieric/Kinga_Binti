"""
Prepares PostgreSQL for the app: python -m app.setup_database [--database NAME]

Waits for the server, creates the database if needed, creates the app's limited role, and applies
pending migrations. Safe to repeat. Uses the owner credentials (POSTGRES_USER), which the running
app never needs.
"""

import argparse
import sys
import time
from pathlib import Path
from typing import Optional

import psycopg
from alembic import command
from alembic.config import Config
from psycopg import sql

from .config import settings
from .database import STARTUP_TIMEOUT_SECONDS


def connect_as_owner(database: str, wait_seconds: float = 0) -> psycopg.Connection:
    deadline = time.monotonic() + wait_seconds
    while True:
        try:
            return psycopg.connect(
                host=settings.POSTGRES_HOST,
                port=settings.POSTGRES_PORT,
                dbname=database,
                user=settings.POSTGRES_USER,
                password=settings.POSTGRES_PASSWORD,
                connect_timeout=5,
                autocommit=True,
            )
        except psycopg.OperationalError:
            if time.monotonic() >= deadline:
                raise
            time.sleep(1)


def _check_passwords() -> None:
    for name in ("POSTGRES_PASSWORD", "POSTGRES_APP_PASSWORD"):
        value = getattr(settings, name)
        if not value or value.startswith("change-me"):
            raise SystemExit(f"{name} is not set. Put a generated password in .env first.")
    if settings.POSTGRES_USER == settings.POSTGRES_APP_USER:
        raise SystemExit("POSTGRES_USER and POSTGRES_APP_USER must be different roles.")


def setup_database(database: Optional[str] = None) -> None:
    _check_passwords()
    database = database or settings.POSTGRES_DB
    role = sql.Identifier(settings.POSTGRES_APP_USER)

    with connect_as_owner("postgres", STARTUP_TIMEOUT_SECONDS) as conn:
        if not conn.execute("SELECT 1 FROM pg_database WHERE datname = %s", (database,)).fetchone():
            conn.execute(sql.SQL("CREATE DATABASE {}").format(sql.Identifier(database)))
        if not conn.execute(
            "SELECT 1 FROM pg_roles WHERE rolname = %s", (settings.POSTGRES_APP_USER,)
        ).fetchone():
            conn.execute(sql.SQL("CREATE ROLE {}").format(role))
        conn.execute(
            sql.SQL(
                "ALTER ROLE {} LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE PASSWORD {}"
            ).format(role, sql.Literal(settings.POSTGRES_APP_PASSWORD))
        )

    config = Config()
    config.set_main_option("script_location", str(Path(__file__).parent / "migrations"))
    config.attributes["database"] = database
    command.upgrade(config, "head")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Create or upgrade the PostgreSQL database.")
    parser.add_argument("--database", help=f"default: {settings.POSTGRES_DB}")
    args = parser.parse_args()
    try:
        setup_database(args.database)
    except psycopg.Error as exc:
        sys.exit(f"Database setup failed: {exc}")
    print(f"Database {args.database or settings.POSTGRES_DB} is ready.")
