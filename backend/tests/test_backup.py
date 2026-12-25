"""
scripts/backup.py: encrypted backups that can really be restored, without bringing back narratives
whose consent was withdrawn.

The complete run starts PostgreSQL containers of its own, so it needs Docker and gpg:
    RUN_BACKUP_TESTS=1 venv/bin/python -m pytest tests/test_backup.py
"""

import importlib.util
import json
import os
import subprocess
import sys
import time
import uuid
from datetime import datetime, timedelta, timezone
from pathlib import Path

import pytest

BACKEND = Path(__file__).resolve().parents[1]
SCRIPT = BACKEND.parent / "scripts" / "backup.py"
PASSPHRASE = "only for tests, only for tests"
SECRET = "Simulizi ya siri kabisa"

spec = importlib.util.spec_from_file_location("backup", SCRIPT)
backup = importlib.util.module_from_spec(spec)
spec.loader.exec_module(backup)


@pytest.fixture
def settings(tmp_path, monkeypatch):
    """Settings that keep every test away from the real backups, passphrase and database."""
    secret = tmp_path / "passphrase"
    secret.write_text(PASSPHRASE + "\n")
    secret.chmod(0o600)
    for name in ("BACKUP_PASSPHRASE", "BACKUP_KEEP_DAYS", "BACKUP_KEEP_MIN"):
        monkeypatch.delenv(name, raising=False)
    monkeypatch.setenv("BACKUP_DIR", str(tmp_path / "backups"))
    monkeypatch.setenv("BACKUP_PASSPHRASE_FILE", str(secret))
    monkeypatch.setenv("BACKUP_CONTAINER", "no-such-container")
    return monkeypatch


def run(*args):
    return subprocess.run([sys.executable, "-B", SCRIPT, *args], capture_output=True, text=True)


def test_old_backups_expire_but_the_newest_are_always_kept():
    now = datetime(2027, 3, 1, 12, tzinfo=timezone.utc)

    def made(*days_ago):
        return [Path(f"backup-{now - timedelta(days=d):{backup.STAMP}}") for d in days_ago]

    paths = made(0, 1, 29, 30, 31, 90)
    assert backup.expired(paths, now, 30, 2) == paths[4:]
    assert backup.expired(paths, now, 30, 5) == paths[5:]
    # Backups stopped working months ago: what is left must not be deleted.
    assert backup.expired(made(80, 90, 100), now, 30, 3) == []


def test_only_finished_backups_are_counted(settings, tmp_path):
    root = tmp_path / "backups"
    for name in ("backup-20270101T020000Z", "backup-20270102T020000Z", ".partial-20270103T020000Z",
                 "backup-old", "legacy"):
        (root / name).mkdir(parents=True)
    (root / "backup-20270104T020000Z").write_text("a file")
    assert [p.name for p in backup.backups()] == ["backup-20270102T020000Z", "backup-20270101T020000Z"]


@pytest.mark.parametrize(
    "text, mode, message",
    [
        (PASSPHRASE, 0o644, "chmod 600"),
        ("short", 0o600, "at least 20"),
        ("", 0o600, "at least 20"),
        (None, None, "could not be read"),
    ],
)
def test_an_unsafe_passphrase_file_is_refused(settings, tmp_path, text, mode, message):
    path = tmp_path / "other"
    if text is not None:
        path.write_text(text)
        path.chmod(mode)
    settings.setenv("BACKUP_PASSPHRASE_FILE", str(path))
    result = run("create")
    assert result.returncode and message in result.stderr


def test_backups_stay_out_of_the_repository(settings):
    settings.setenv("BACKUP_DIR", str(BACKEND / "backups"))
    assert "outside the repository" in run("list").stderr
    assert not (BACKEND / "backups").exists()


# --- The complete run ----------------------------------------------------------------------------

complete = pytest.mark.skipif(
    os.environ.get("RUN_BACKUP_TESTS") != "1", reason="starts Docker containers; see the top of the file"
)


@pytest.fixture(scope="module")
def server():
    """A PostgreSQL that has nothing to do with the app's: its container name and settings."""
    name = f"kb_backup_test_{uuid.uuid4().hex[:8]}"
    subprocess.run(
        ["docker", "run", "-d", "--rm", "--name", name, "--tmpfs", "/var/lib/postgresql/data",
         "-e", "POSTGRES_USER=kingabinti_admin", "-e", "POSTGRES_PASSWORD=owner-check",
         "-p", "127.0.0.1::5432", backup.IMAGE], check=True, capture_output=True)
    try:
        port = subprocess.run(["docker", "port", name, "5432"], check=True, capture_output=True,
                              text=True).stdout.strip().rsplit(":", 1)[1]
        for _ in range(120):
            if not subprocess.run(["docker", "exec", name, "pg_isready", "-q", "-h", "127.0.0.1",
                                   "-U", "kingabinti_admin"]).returncode:
                break
            time.sleep(0.5)
        yield name, {
            **os.environ, "POSTGRES_HOST": "127.0.0.1", "POSTGRES_PORT": port,
            "POSTGRES_USER": "kingabinti_admin", "POSTGRES_PASSWORD": "owner-check",
            "POSTGRES_APP_USER": "kingabinti_app", "POSTGRES_APP_PASSWORD": "app-check",
            "POSTGRES_DB": "narratives_meta", "CONSENT_SIGNING_KEY": "backup-tests-only-" * 3,
        }
    finally:
        subprocess.run(["docker", "rm", "-fv", name], capture_output=True)


STEPS = f"""
import sys
from app import database as d
from app.security import hash_password
d.open_pool()
org = "(SELECT id FROM organizations WHERE slug = 'default')"
with d.transaction() as c:
    row = c.execute("SELECT id::text FROM users").fetchone() or c.execute(
        "INSERT INTO users (email, password_hash, full_name, role, org_id)"
        f" VALUES ('a@example.org', %s, 'Test', 'admin', {{org}}) RETURNING id::text",
        (hash_password("only for tests"),)).fetchone()
    org_id = c.execute(f"SELECT {{org}}::text AS id").fetchone()["id"]
user = d.User(row["id"], org_id, "admin", False, None)
action, *ids = sys.argv[1:]
for nid in ids:
    if action == "withdraw":
        assert d.delete_narrative_record(nid, user)
    else:
        d.save_narrative_record(
            {{"age_band": "50+", "gender": "Male", "sub_county": "Narok East", "source_org": "X"}},
            {{"narrative": "{SECRET}", "language": "Swahili", "label": "None", "prediction_label":
              "None", "prediction_score": 0.5, "discourse_stance": "Needs review"}},
            user=user, narrative_id=nid)
d.close_pool()
"""


@complete
def test_backup_and_restore(server, settings, tmp_path):
    container, app_env = server
    settings.setenv("BACKUP_CONTAINER", container)
    for name in ("POSTGRES_DB", "POSTGRES_USER", "POSTGRES_APP_USER"):
        settings.setenv(name, app_env[name])
    root = tmp_path / "backups"

    def python(*args, database="narratives_meta", **kwargs):
        result = subprocess.run(
            [sys.executable, "-B", *args], cwd=BACKEND, env={**app_env, "POSTGRES_DB": database},
            capture_output=True, text=True, **kwargs)
        assert result.returncode == 0, result.stderr
        return result.stdout

    def query(sql, database="narratives_meta"):
        return subprocess.run(
            ["docker", "exec", container, "psql", "-XAtq", "-U", "kingabinti_admin", "-d", database,
             "-c", sql], check=True, capture_output=True, text=True).stdout.split()

    def ok(*args):
        result = run(*args)
        assert result.returncode == 0, result.stderr
        time.sleep(1.1)  # the names have a resolution of one second
        return result.stdout

    kept, early, late = (str(uuid.uuid4()) for _ in range(3))
    python("-m", "app.setup_database")
    python("-c", STEPS, "add", kept, early, late)
    python("-c", STEPS, "withdraw", early)
    assert "2 narratives, 1 withdrawals" in ok("create")
    old = backup.backups()[0].name

    # Nothing readable on disk, and nobody else can open it.
    for path in [root, *root.rglob("*")]:
        assert path.stat().st_mode & 0o077 == 0
        if path.is_file():
            assert not any(s.encode() in path.read_bytes() for s in (SECRET, kept, early))
    assert "all 2 narratives" in ok("restore-test")

    # Consent for `late` is withdrawn after the old backup, which therefore still contains it.
    python("-c", STEPS, "withdraw", late)
    query("INSERT INTO narrative_reviews"
          " (narrative_id, reviewer_user_id, label, stance, model_guess_snapshot, status)"
          f" SELECT '{kept}', id, 'None', 'neutral_or_context', '{{}}', 'verified' FROM users")
    fingerprints = backup.SESSION + backup.fingerprints(backup.TABLES)
    before = query(fingerprints)
    ok("create")
    assert "Withdrawals to reapply: 1" in ok("restore-test", "--backup", old)
    assert "reapply the withdrawals" in ok("restore", "--backup", old, "--database", "restored")
    assert set(query("SELECT id FROM narratives", "restored")) == {kept, late}

    # The step from docs/TECHNICAL.md: every known withdrawal goes into the restored database.
    withdrawals = ok("withdrawals")
    assert {row[0] for row in json.loads(withdrawals)} == {early, late}
    apply = ("-m", "scripts.withdrawals", "apply", "/dev/stdin", "--database", "restored")
    assert "1 restored narratives removed again" in python(*apply, input=withdrawals)
    assert query("SELECT id FROM narratives", "restored") == [kept]
    assert "status: intact" in python("-m", "scripts.check_consent_log", "--database", "restored")

    # A newer backup that lost a withdrawal does not make the others forget it.
    settings.setenv("POSTGRES_DB", "forgetful")
    ok("restore", "--backup", old, "--database", "forgetful")
    query("DROP TABLE narrative_reviews", "forgetful")  # like a database before migration 0006
    ok("create")
    ok("restore-test")
    settings.setenv("POSTGRES_DB", "narratives_meta")
    assert {row[0] for row in json.loads(ok("withdrawals"))} == {early, late}

    # The original was only read, and an existing database is never overwritten.
    assert "already exists" in run("restore", "--database", "narratives_meta").stderr
    assert query(fingerprints) == before

    # A failed backup leaves no traces and deletes nothing, however old the others are.
    names = [p.name for p in backup.backups()]
    settings.setenv("BACKUP_KEEP_MIN", "1")
    settings.setenv("BACKUP_CONTAINER", "no-such-container")
    assert run("create").returncode
    settings.setenv("BACKUP_CONTAINER", container)
    assert sorted(p.name for p in root.iterdir()) == sorted([".lock", *names])

    # Expired backups go once a new one is complete. Other files are left alone.
    (root / names[1]).rename(root / "backup-20200101T020000Z")
    (root / "notes").mkdir()
    ok("create")
    assert "backup-20200101T020000Z" not in [p.name for p in root.iterdir()]
    assert names[0] in [p.name for p in root.iterdir()] and (root / "notes").exists()

    # Damage and a wrong passphrase are noticed.
    newest = backup.backups()[0]
    dump = newest / backup.DUMP
    data = bytearray(dump.read_bytes())
    data[len(data) // 2] ^= 1
    dump.write_bytes(data)
    assert "FAILED" in run("restore-test").stderr
    assert "FAILED" in run("restore", "--database", "damaged").stderr
    assert query("SELECT count(*) FROM pg_database WHERE datname = 'damaged'", "postgres") == ["0"]
    settings.setenv("BACKUP_PASSPHRASE", "another passphrase entirely")
    assert "wrong passphrase" in run("restore-test", "--backup", names[0]).stderr
    left = subprocess.run(["docker", "ps", "-aq", "--filter", "name=kingabinti_restore_test"],
                          capture_output=True, text=True).stdout
    assert not left
