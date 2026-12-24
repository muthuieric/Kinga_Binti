"""
The queue of long-running AI jobs: one row per job in the PostgreSQL table `jobs`.

The API adds jobs and reports on them, app/worker.py runs them. A job belongs to the user who
added it, and nobody else can read it.
"""

import uuid
from typing import Any, Dict, Optional

from psycopg.types.json import Jsonb

from .database import User, transaction

MAX_WAITING_PER_USER = 5
# A worker renews its job every few seconds, so one that stays silent this long has died.
LEASE_SECONDS = 120
RETRY_DELAY_SECONDS = 10  # doubles with every attempt
# Results can hold what a narrator said, so they are kept only until the app has fetched them.
KEEP_FINISHED_MINUTES = 60
# Nobody waits this long for an answer: a job that no worker took is dropped with its payload.
KEEP_WAITING_HOURS = 24

_WORKER_DIED = "The job was interrupted too often. Please try again."


class TooManyJobs(RuntimeError):
    """The user has to wait for earlier jobs first."""


def add_job(user: User, job_type: str, payload: Dict[str, Any], file: Optional[bytes] = None) -> str:
    with transaction() as conn:
        # One request at a time per user, or simultaneous ones would all pass the check below.
        conn.execute("SELECT pg_advisory_xact_lock(hashtext('jobs'), hashtext(%s))", (user.id,))
        waiting = conn.execute(
            """
            SELECT count(*) AS n FROM jobs
            WHERE created_by_user_id = %s AND status IN ('queued', 'running')
            """,
            (user.id,),
        ).fetchone()["n"]
        if waiting >= MAX_WAITING_PER_USER:
            raise TooManyJobs(f"{waiting} of your earlier requests are still being worked on.")
        return conn.execute(
            """
            INSERT INTO jobs (job_type, payload_json, payload_file, org_id, created_by_user_id)
            VALUES (%s, %s, %s, %s, %s) RETURNING id::text
            """,
            (job_type, Jsonb(payload), file, user.org_id, user.id),
        ).fetchone()["id"]


def get_job(job_id: uuid.UUID, user: User) -> Optional[Dict[str, Any]]:
    with transaction() as conn:
        return conn.execute(
            """
            SELECT id::text, job_type, status, attempts, max_attempts, error_message,
                   created_at, updated_at, started_at, finished_at, result_json AS result
            FROM jobs WHERE id = %s AND created_by_user_id = %s AND org_id = %s
            """,
            (job_id, user.id, user.org_id),
        ).fetchone()


# --- For the worker ----------------------------------------------------------------------------


def claim_job() -> Optional[Dict[str, Any]]:
    """Takes the oldest job that is due. Several workers never get the same one."""
    with transaction() as conn:
        return conn.execute(
            """
            UPDATE jobs SET status = 'running', attempts = attempts + 1, updated_at = now(),
                            started_at = COALESCE(started_at, now())
            WHERE id = (
                SELECT id FROM jobs
                WHERE (status = 'queued' AND run_after <= now())
                   OR (status = 'running' AND attempts < max_attempts
                       AND updated_at < now() - make_interval(secs => %s))
                ORDER BY created_at LIMIT 1 FOR UPDATE SKIP LOCKED)
            RETURNING id::text, job_type, payload_json, payload_file, attempts, max_attempts,
                      org_id::text, created_by_user_id::text
            """,
            (LEASE_SECONDS,),
        ).fetchone()


# Each change below names the attempt. A worker that was silent for too long has lost its job to
# another one and must not touch it any more.
_THIS_ATTEMPT = " WHERE id = %(id)s AND status = 'running' AND attempts = %(attempts)s"


def _change(job: Dict[str, Any], assignments: str, **values: Any) -> bool:
    with transaction() as conn:
        return bool(conn.execute(
            f"UPDATE jobs SET updated_at = now(), {assignments}{_THIS_ATTEMPT}", {**job, **values}
        ).rowcount)


def renew(job: Dict[str, Any]) -> bool:
    return _change(job, "status = 'running'")


def complete(job: Dict[str, Any], result: Dict[str, Any]) -> bool:
    return _change(
        job,
        """
        status = 'completed', finished_at = now(), result_json = %(result)s, error_message = NULL,
        payload_json = NULL, payload_file = NULL
        """,
        result=Jsonb(result),
    )


def fail(job: Dict[str, Any], message: str, *, retry: bool) -> bool:
    """`message` is shown to the user, so it must not contain internal details."""
    if retry and job["attempts"] < job["max_attempts"]:
        return _change(
            job,
            """
            status = 'queued', error_message = %(message)s,
            run_after = now() + make_interval(secs => %(delay)s)
            """,
            message=message, delay=RETRY_DELAY_SECONDS * 2 ** (job["attempts"] - 1),
        )
    return _change(
        job,
        """
        status = 'failed', finished_at = now(), error_message = %(message)s,
        payload_json = NULL, payload_file = NULL
        """,
        message=message,
    )


def release(job: Dict[str, Any]) -> bool:
    """Gives back a job that this worker cannot finish, without counting the attempt."""
    return _change(job, "status = 'queued', attempts = attempts - 1, run_after = now()")


def clean_up() -> None:
    """Fails jobs whose workers keep dying, and deletes the ones that nobody needs any more."""
    with transaction() as conn:
        conn.execute(
            """
            UPDATE jobs SET status = 'failed', finished_at = now(), updated_at = now(),
                            error_message = %s, payload_json = NULL, payload_file = NULL
            WHERE status = 'running' AND attempts >= max_attempts
              AND updated_at < now() - make_interval(secs => %s)
            """,
            (_WORKER_DIED, LEASE_SECONDS),
        )
        conn.execute(
            """
            DELETE FROM jobs
            WHERE finished_at < now() - make_interval(mins => %s)
               OR (status = 'queued' AND created_at < now() - make_interval(hours => %s))
            """,
            (KEEP_FINISHED_MINUTES, KEEP_WAITING_HOURS),
        )
