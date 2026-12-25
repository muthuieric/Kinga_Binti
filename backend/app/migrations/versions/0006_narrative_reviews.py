"""What reviewers decided about each narrative, and details in the audit log."""

from alembic import op

from app.config import settings

revision = "0006"
down_revision = "0005"

# One current review per narrative; `version` counts its changes, and audit_logs keeps who made
# them. Withdrawing consent deletes the review together with the narrative.
# `details` holds counts and settings, for example of an export: never text, names or searches.
SCHEMA = """
CREATE TABLE narrative_reviews (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    narrative_id uuid NOT NULL UNIQUE REFERENCES narratives (id) ON DELETE CASCADE,
    reviewer_user_id uuid NOT NULL REFERENCES users (id),
    label text NOT NULL
        CHECK (label IN ('FGM', 'Child marriage', 'Other', 'None', 'Not sure')),
    stance text NOT NULL
        CHECK (stance IN ('harm_reported', 'opposition_or_advocacy', 'neutral_or_context', 'needs_review')),
    notes text CHECK (char_length(notes) BETWEEN 1 AND 500),
    model_guess_snapshot jsonb NOT NULL,
    status text NOT NULL CHECK (status IN ('verified', 'corrected', 'flagged')),
    version integer NOT NULL DEFAULT 1 CHECK (version > 0),
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    CHECK ((status = 'flagged') = (label = 'Not sure' OR stance = 'needs_review'))
);
CREATE INDEX narrative_reviews_reviewer ON narrative_reviews (reviewer_user_id);
ALTER TABLE audit_logs ADD COLUMN details jsonb;
"""


def upgrade():
    connection = op.get_bind()
    connection.exec_driver_sql(SCHEMA)
    role = connection.dialect.identifier_preparer.quote(settings.POSTGRES_APP_USER)
    connection.exec_driver_sql(f"GRANT SELECT, INSERT, UPDATE ON narrative_reviews TO {role}")


def downgrade():
    raise NotImplementedError("Restore a backup instead")
