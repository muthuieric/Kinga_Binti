"""
Keeps every backend test away from real data.

Each test gets its own empty SQLite and JSON stores in a temporary folder, and connections
to PostgreSQL and MongoDB are refused, whatever .env or the environment says.
"""

import os
import sys

import psycopg2
import pymongo
import pytest

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

from app import database  # noqa: E402


def _refuse(*args, **kwargs):
    raise ConnectionError("Real databases are disabled in tests")


@pytest.fixture(autouse=True)
def temporary_stores(tmp_path, monkeypatch):
    monkeypatch.setattr(database.settings, "SQLITE_PATH", str(tmp_path / "meta.db"))
    monkeypatch.setattr(database.settings, "JSON_DOCS_PATH", str(tmp_path / "docs.json"))
    monkeypatch.setattr(psycopg2, "connect", _refuse)
    monkeypatch.setattr(pymongo, "MongoClient", _refuse)
    # Restored after the test, so no connection state leaks between tests.
    for name in (
        "_use_sqlite_fallback",
        "_use_json_fallback",
        "_mongo_client",
        "_initialized",
        "_records_cache",
    ):
        monkeypatch.setattr(database, name, getattr(database, name))
    database.init_databases()
    assert database._use_sqlite_fallback and database._use_json_fallback
