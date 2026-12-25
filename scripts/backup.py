#!/usr/bin/env python3
"""
Encrypted backups of the PostgreSQL database. Needs only Python, Docker and gpg.

    python3 scripts/backup.py create         # one backup, then removes old ones (run every night)
    python3 scripts/backup.py restore-test   # proves that the newest backup can be restored
    python3 scripts/backup.py list
    python3 scripts/backup.py restore --database NAME [--backup BACKUP]   # into a NEW database
    python3 scripts/backup.py withdrawals    # prints all withdrawals that the backups know of

No command changes or replaces an existing database. See "Backups" in docs/TECHNICAL.md for the setup and
for restoring step by step. Nothing is written to disk unencrypted.

Settings, from the environment:
    BACKUP_PASSPHRASE_FILE  file with the passphrase, readable by you only
                            (default ~/.config/kinga-binti/backup-passphrase)
    BACKUP_PASSPHRASE       the passphrase itself, instead of a file
    BACKUP_DIR              default ~/kinga-binti-backups/nightly
    BACKUP_KEEP_DAYS        default 30: older backups are deleted
    BACKUP_KEEP_MIN         default 7: the newest ones are kept however old they are
    BACKUP_CONTAINER        default kingabinti_postgres
    POSTGRES_DB, POSTGRES_USER, POSTGRES_APP_USER   as in .env.example
"""

import argparse
import contextlib
import fcntl
import json
import os
import re
import shutil
import stat
import subprocess
import sys
import time
import uuid
from datetime import datetime, timedelta, timezone
from pathlib import Path

REPO = Path(__file__).resolve().parents[1]
IMAGE = "postgres:16-alpine"  # as in docker-compose.yml
MIN_PASSPHRASE = 20
STAMP = "%Y%m%dT%H%M%SZ"
NAME = re.compile(r"backup-(\d{8}T\d{6}Z)")
PARTIAL = re.compile(r"\.partial-\d{8}T\d{6}Z")
DUMP, WITHDRAWALS, MANIFEST = "database.dump.gpg", "withdrawals.json.gpg", "manifest.json.gpg"

# The tables that a restore is checked against, with what to sort them by.
TABLES = {
    "narratives": "id", "narrative_contents": "narrative_id", "consent_events": "id", "users": "id",
    "organizations": "id", "narrative_reviews": "narrative_id",
    "review_answers": "narrative_id, position",
}
# Older databases do not have all of them.
EXISTING = "SELECT json_agg(tablename) FROM pg_tables WHERE schemaname = 'public'"


def fingerprints(tables):
    """In one JSON line. The hashes do not depend on where or when they are made."""
    return "SELECT json_build_object({}) ".format(", ".join(
        f"'{table}', (SELECT json_build_array(count(*), md5(coalesce(string_agg(md5(t::text), '' ORDER BY {TABLES[table]}), '')))"
        f" FROM {table} t)"
        for table in tables
    ))


# org_id is read through JSON, because databases before migration 0005 have none here.
WITHDRAWN = """
    SELECT coalesce(json_agg(json_build_array(
        narrative_id::text, occurred_at::text, source, to_jsonb(e) ->> 'org_id') ORDER BY id), '[]')
    FROM consent_events e WHERE event = 'withdrawn'
"""
SESSION = "SET timezone = 'UTC'; SET datestyle = 'ISO'; SET extra_float_digits = 1;"


class Failed(Exception):
    """Shown to the user without a traceback."""


def env(name, default):
    return os.environ.get(name) or default


def number(name, default):
    value = env(name, str(default))
    if not value.isdigit() or int(value) < 1:
        raise Failed(f"{name} must be a whole number of at least 1.")
    return int(value)


CONTAINER = env("BACKUP_CONTAINER", "kingabinti_postgres")
DATABASE = env("POSTGRES_DB", "narratives_meta")
OWNER = env("POSTGRES_USER", "kingabinti_admin")
APP_ROLE = env("POSTGRES_APP_USER", "kingabinti_app")


# --- Encryption ----------------------------------------------------------------------------------


def passphrase():
    value = os.environ.get("BACKUP_PASSPHRASE")
    if not value:
        path = Path(
            env("BACKUP_PASSPHRASE_FILE", "~/.config/kinga-binti/backup-passphrase")
        ).expanduser()
        try:
            info = path.stat()
            if info.st_uid != os.getuid() or stat.S_IMODE(info.st_mode) & 0o077:
                raise Failed(f"{path} must belong to you and be private: chmod 600 {path}")
            value = path.read_text().strip()
        except OSError as exc:
            raise Failed(f"The passphrase could not be read: {exc}. See Backups in docs/TECHNICAL.md.")
    if len(value) < MIN_PASSPHRASE or "\n" in value:
        raise Failed(f"The passphrase must be one line of at least {MIN_PASSPHRASE} characters.")
    return value


@contextlib.contextmanager
def gpg(*args, **kwargs):
    """Runs gpg. The passphrase goes through a pipe, so that it never shows in the process list."""
    read, write = os.pipe()
    try:
        os.write(write, passphrase().encode() + b"\n")
        os.close(write)
        write = None
        process = subprocess.Popen(
            ["gpg", "--batch", "--quiet", "--no-symkey-cache", "--pinentry-mode", "loopback",
             "--passphrase-fd", str(read), *args],
            pass_fds=[read], **kwargs,
        )
    finally:
        os.close(read)
        if write is not None:
            os.close(write)
    try:
        yield process
    finally:
        if process.poll() is None:
            process.kill()
        process.wait()


def encrypting(path, **kwargs):
    return gpg(
        "--symmetric", "--cipher-algo", "AES256", "--s2k-digest-algo", "SHA512",
        "--s2k-count", "65011712", "--output", str(path), **kwargs,
    )


def write_encrypted(path, text):
    with encrypting(path, stdin=subprocess.PIPE) as process:
        process.communicate(text.encode())
        if process.returncode:
            raise Failed(f"{path.name} could not be encrypted.")


def read_encrypted(path):
    with gpg("--decrypt", str(path), stdout=subprocess.PIPE) as process:
        text = process.communicate()[0]
        if process.returncode:
            raise Failed(f"{path} could not be decrypted: wrong passphrase, or damaged.")
    return text.decode()


def decrypt_into(path, command):
    """Pipes a decrypted file into a command."""
    with gpg("--decrypt", str(path), stdout=subprocess.PIPE) as source:
        result = subprocess.run(command, stdin=source.stdout, stdout=subprocess.DEVNULL)
        source.stdout.close()
        # Damage shows at the end of the file, so gpg's verdict counts even if the command is happy.
        if source.wait():
            raise Failed(f"{path} could not be decrypted: wrong passphrase, or damaged.")
    if result.returncode:
        raise Failed(f"PostgreSQL could not read {path}.")


# --- PostgreSQL in Docker ------------------------------------------------------------------------


def docker(*args, **kwargs):
    kwargs.setdefault("check", True)
    try:
        return subprocess.run(["docker", *args], text=True, **kwargs)
    except subprocess.CalledProcessError as exc:
        raise Failed(f"docker {args[0]} failed. {(exc.stderr or '').strip()}")


def in_container(container, *command):
    return ["docker", "exec", "-i", container, *command]


def psql(container, database, sql):
    result = subprocess.run(
        in_container(container, "psql", "-XAtq", "-v", "ON_ERROR_STOP=1", "-U", OWNER, "-d", database),
        input=SESSION + sql, text=True, capture_output=True,
    )
    if result.returncode:
        raise Failed(f"PostgreSQL: {result.stderr.strip()}")
    return result.stdout.strip()


class Snapshot:
    """A read-only transaction whose view of the data pg_dump can share."""

    def __enter__(self):
        self._process = subprocess.Popen(
            in_container(CONTAINER, "psql", "-XAtq", "-v", "ON_ERROR_STOP=1", "-U", OWNER, "-d", DATABASE),
            stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True,
        )
        self.id = self.ask(
            SESSION + "BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY; SELECT pg_export_snapshot()"
        )
        return self

    def ask(self, sql):
        """The answer to a query with one line as its result."""
        try:
            self._process.stdin.write(sql + ";\n")
            self._process.stdin.flush()
            answer = self._process.stdout.readline().strip()
        except BrokenPipeError:
            answer = ""
        if not answer:
            raise Failed(f"The database {DATABASE} in {CONTAINER} did not answer.")
        return answer

    def __exit__(self, *_):
        with contextlib.suppress(BrokenPipeError):
            self._process.stdin.close()
        self._process.wait()
        self._process.stdout.close()


# --- Backups on disk -----------------------------------------------------------------------------


def folder():
    path = Path(env("BACKUP_DIR", "~/kinga-binti-backups/nightly")).expanduser().resolve()
    if REPO in [path, *path.parents]:
        raise Failed("BACKUP_DIR must be outside the repository.")
    path.mkdir(parents=True, exist_ok=True, mode=0o700)
    return path


def backups():
    """Finished backups, newest first."""
    return sorted(
        (p for p in folder().iterdir() if NAME.fullmatch(p.name) and p.is_dir() and not p.is_symlink()),
        reverse=True,
    )


def choose(name):
    found = backups()
    if name:
        found = [p for p in found if p.name == name]
    if not found:
        raise Failed(f"There is no {'backup ' + name if name else 'backup'} in {folder()}.")
    return found[0]


def all_withdrawals():
    """
    From every backup, not only the newest: if an older database was once restored without
    reapplying them, the newest list is missing some.
    """
    found = {}
    for path in backups():
        for row in json.loads(read_encrypted(path / WITHDRAWALS)):
            found.setdefault(row[0], row)
    return sorted(found.values(), key=lambda row: row[1])


def made_at(path):
    stamp = NAME.fullmatch(path.name).group(1)
    return datetime.strptime(stamp, STAMP).replace(tzinfo=timezone.utc)


def expired(paths, now, keep_days, keep_min):
    """Which of the backups, newest first, can be deleted."""
    return [p for p in paths[keep_min:] if now - made_at(p) > timedelta(days=keep_days)]


@contextlib.contextmanager
def only_one():
    with open(folder() / ".lock", "w") as lock:
        try:
            fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError:
            raise Failed("Another backup is running.")
        yield


# --- Commands ------------------------------------------------------------------------------------


def dump(snapshot, target):
    with subprocess.Popen(
        in_container(CONTAINER, "pg_dump", "-U", OWNER, "-Fc", f"--snapshot={snapshot.id}", DATABASE),
        stdout=subprocess.PIPE,
    ) as source:
        with encrypting(target, stdin=source.stdout) as process:
            source.stdout.close()
            encrypted = process.wait() == 0
        if source.wait() or not encrypted:
            raise Failed("The database could not be dumped.")


def create(_):
    keep_days, keep_min = number("BACKUP_KEEP_DAYS", 30), number("BACKUP_KEEP_MIN", 7)
    passphrase()  # complain before doing any work
    with only_one():
        for leftover in folder().iterdir():  # of a run that was killed
            if PARTIAL.fullmatch(leftover.name):
                shutil.rmtree(leftover)
        stamp = datetime.now(timezone.utc).strftime(STAMP)
        target, work = folder() / f"backup-{stamp}", folder() / f".partial-{stamp}"
        if target.exists():
            raise Failed(f"{target} already exists. Try again in a second.")
        work.mkdir(mode=0o700)
        try:
            with Snapshot() as snapshot:
                existing = json.loads(snapshot.ask(EXISTING))
                tables = [table for table in TABLES if table in existing]
                manifest = {
                    "created": stamp,
                    "database": DATABASE,
                    "owner": OWNER,
                    "app_role": APP_ROLE,
                    "schema": snapshot.ask("SELECT version_num FROM alembic_version"),
                    "tables": json.loads(snapshot.ask(fingerprints(tables))),
                }
                dump(snapshot, work / DUMP)
            # After the dump, so that a withdrawal in between is in this list.
            withdrawals = psql(CONTAINER, DATABASE, WITHDRAWN)
            manifest["withdrawals"] = len(json.loads(withdrawals))
            write_encrypted(work / WITHDRAWALS, withdrawals)
            write_encrypted(work / MANIFEST, json.dumps(manifest))
            # Read it back completely before it counts as a backup.
            decrypt_into(work / DUMP, in_container(CONTAINER, "pg_restore", "-f", "/dev/null"))
            if read_encrypted(work / WITHDRAWALS) != withdrawals:
                raise Failed("The withdrawals did not match after reading them back.")
            work.rename(target)
        except BaseException:
            shutil.rmtree(work, ignore_errors=True)
            raise
        print(f"Created {target}: {manifest['tables']['narratives'][0]} narratives,"
              f" {manifest['withdrawals']} withdrawals, schema {manifest['schema']}.")
        for old in expired(backups(), datetime.now(timezone.utc), keep_days, keep_min):
            shutil.rmtree(old)
            print(f"Deleted {old.name}, which was older than {keep_days} days.")


def load(container, backup, manifest, database):
    """Restores into a new, empty database."""
    psql(container, "postgres", f'CREATE DATABASE "{database}"')
    decrypt_into(
        backup / DUMP,
        in_container(container, "pg_restore", "--exit-on-error", "-U", OWNER, "-d", database),
    )
    restored = json.loads(psql(container, database, fingerprints(manifest["tables"])))
    if restored != manifest["tables"]:
        different = [t for t in restored if restored[t] != manifest["tables"][t]]
        raise Failed(f"The restored data differs from the original in: {', '.join(different)}.")


def restore_test(args):
    """Uses a PostgreSQL of its own: without network, and with its data in memory only."""
    backup = choose(args.backup)
    manifest = json.loads(read_encrypted(backup / MANIFEST))
    withdrawals = all_withdrawals()
    container = f"kingabinti_restore_test_{uuid.uuid4().hex[:8]}"
    try:
        docker(
            "run", "-d", "--rm", "--name", container, "--network", "none",
            "--tmpfs", "/var/lib/postgresql/data", "-e", f"POSTGRES_USER={OWNER}",
            "-e", "POSTGRES_HOST_AUTH_METHOD=trust", IMAGE, capture_output=True,
        )
        for _ in range(120):
            # Over TCP: the image's first-start setup answers on the socket before the server is ready.
            ready = docker("exec", container, "pg_isready", "-q", "-h", "127.0.0.1", "-U", OWNER,
                           check=False, capture_output=True)
            if ready.returncode == 0:
                break
            time.sleep(0.5)
        else:
            raise Failed("The PostgreSQL for the test did not start.")
        psql(container, "postgres", f'CREATE ROLE "{manifest["app_role"]}"')
        load(container, backup, manifest, "restore_test")
        broken = psql(container, "restore_test", """
            SELECT count(*) FROM narratives n FULL JOIN narrative_contents c ON c.narrative_id = n.id
            WHERE n.id IS NULL OR c.narrative_id IS NULL
        """)
        if broken != "0":
            raise Failed(f"{broken} narratives are incomplete.")
        stored = set(psql(container, "restore_test", "SELECT id FROM narratives").split())
    finally:
        docker("rm", "-fv", container, check=False, capture_output=True)
    again = sum(row[0] in stored for row in withdrawals)
    print(f"{backup.name} can be restored: all {len(stored)} narratives, the consent log and the"
          f" accounts are identical to the original. Withdrawals to reapply: {again}.")


def restore(args):
    backup = choose(args.backup)
    if not re.fullmatch(r"[a-z][a-z0-9_]{0,62}", args.database):
        raise Failed("Use only a-z, 0-9 and _ in the name of the new database.")
    manifest = json.loads(read_encrypted(backup / MANIFEST))
    if psql(CONTAINER, "postgres", f"SELECT 1 FROM pg_database WHERE datname = '{args.database}'"):
        raise Failed(f"{args.database} already exists. Choose a new name: nothing is overwritten.")
    if not psql(CONTAINER, "postgres", f"SELECT 1 FROM pg_roles WHERE rolname = '{manifest['app_role']}'"):
        raise Failed("The app's role is missing. Run app.setup_database first (see docs/TECHNICAL.md).")
    try:
        load(CONTAINER, backup, manifest, args.database)
    except Failed:
        # Only what this command created itself.
        with contextlib.suppress(Failed):
            psql(CONTAINER, "postgres", f'DROP DATABASE IF EXISTS "{args.database}"')
        raise
    print(f"Restored {backup.name} into the new database {args.database}.\n"
          "DO NOT USE IT YET: reapply the withdrawals first, or deleted narratives come back."
          " See Backups in docs/TECHNICAL.md.")


def show_withdrawals(_):
    choose(None)  # complain if there are no backups
    print(json.dumps(all_withdrawals()))


def show_list(_):
    for path in backups():
        size = sum(f.stat().st_size for f in path.iterdir())
        print(f"{path.name}  {size / 1024:.0f} KB")


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawTextHelpFormatter)
    commands = parser.add_subparsers(dest="command", required=True)
    for name, run in (("create", create), ("restore-test", restore_test), ("list", show_list),
                      ("restore", restore), ("withdrawals", show_withdrawals)):
        command = commands.add_parser(name)
        command.set_defaults(run=run)
        if name in ("restore-test", "restore"):
            command.add_argument("--backup", help="its name, as shown by list (default: the newest)")
        if name == "restore":
            command.add_argument("--database", required=True, help="name of the new database")
    args = parser.parse_args()
    os.umask(0o077)
    try:
        args.run(args)
    except Failed as exc:
        sys.exit(f"FAILED: {exc}")
    except FileNotFoundError as exc:
        sys.exit(f"FAILED: {exc.filename} was not found.")


if __name__ == "__main__":
    main()
