"""Queue of long-running AI jobs, worked off by app/worker.py."""

from alembic import op

from app.config import settings

revision = "0004"
down_revision = "0003"

# Payloads and results can hold what a narrator said. A payload is removed as soon as its job ends,
# and the whole job soon afterwards (see app/jobs.py).
SCHEMA = """
CREATE TABLE jobs (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    job_type text NOT NULL
        CHECK (job_type IN ('translate', 'translate_batch', 'transcribe', 'classify')),
    payload_json jsonb,
    payload_file bytea,  -- the recording to transcribe
    status text NOT NULL DEFAULT 'queued'
        CHECK (status IN ('queued', 'running', 'completed', 'failed')),
    attempts integer NOT NULL DEFAULT 0 CHECK (attempts >= 0),
    max_attempts integer NOT NULL DEFAULT 3 CHECK (max_attempts > 0),
    error_message text,
    org_id uuid NOT NULL REFERENCES organizations (id),
    created_by_user_id uuid NOT NULL REFERENCES users (id),
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    run_after timestamptz NOT NULL DEFAULT now(),  -- later than created_at after a failed attempt
    started_at timestamptz,
    finished_at timestamptz,
    result_json jsonb,
    CHECK (status IN ('queued', 'running') OR (payload_json IS NULL AND payload_file IS NULL)),
    CHECK ((status IN ('completed', 'failed')) = (finished_at IS NOT NULL))
);
CREATE INDEX jobs_waiting ON jobs (created_at) WHERE status IN ('queued', 'running');
CREATE INDEX jobs_creator ON jobs (created_by_user_id);
"""


def upgrade():
    connection = op.get_bind()
    connection.exec_driver_sql(SCHEMA)
    role = connection.dialect.identifier_preparer.quote(settings.POSTGRES_APP_USER)
    connection.exec_driver_sql(f"GRANT SELECT, INSERT, UPDATE, DELETE ON jobs TO {role}")


def downgrade():
    # Like the other migrations; the queue itself holds nothing that has to be kept.
    raise NotImplementedError("Restore a backup instead")
