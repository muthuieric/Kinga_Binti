"""Two independent answers per narrative, and "speaks for the practice" as a reviewer's answer."""

from alembic import op

from app.config import settings

revision = "0007"
down_revision = "0006"

# narrative_reviews holds what currently counts, and can be changed after the guess was shown. This
# table holds what each reviewer answered before seeing anything, so it is never changed.
# Only the role "reviewer" is asked twice: coordinators and admins can look up the guess.
SCHEMA = """
CREATE TABLE review_answers (
    narrative_id uuid NOT NULL REFERENCES narratives (id) ON DELETE CASCADE,
    position smallint NOT NULL CHECK (position IN (1, 2)),
    reviewer_user_id uuid NOT NULL REFERENCES users (id),
    label text NOT NULL
        CHECK (label IN ('FGM', 'Child marriage', 'Other', 'None', 'Not sure')),
    stance text NOT NULL CHECK (stance IN ('harm_reported', 'supports_practice',
        'opposition_or_advocacy', 'neutral_or_context', 'needs_review')),
    created_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (narrative_id, position),
    UNIQUE (narrative_id, reviewer_user_id)
);
CREATE INDEX review_answers_reviewer ON review_answers (reviewer_user_id);

-- Reviews that were never changed are still what the reviewer answered at first.
INSERT INTO review_answers (narrative_id, position, reviewer_user_id, label, stance, created_at)
SELECT v.narrative_id, 1, v.reviewer_user_id, v.label, v.stance, v.created_at
FROM narrative_reviews v JOIN users u ON u.id = v.reviewer_user_id
WHERE v.version = 1 AND u.role = 'reviewer';

ALTER TABLE narrative_reviews
    DROP CONSTRAINT narrative_reviews_stance_check,
    ADD CONSTRAINT narrative_reviews_stance_check CHECK (stance IN ('harm_reported',
        'supports_practice', 'opposition_or_advocacy', 'neutral_or_context', 'needs_review'));
"""


def upgrade():
    connection = op.get_bind()
    connection.exec_driver_sql(SCHEMA)
    role = connection.dialect.identifier_preparer.quote(settings.POSTGRES_APP_USER)
    connection.exec_driver_sql(f"GRANT SELECT, INSERT ON review_answers TO {role}")


def downgrade():
    raise NotImplementedError("Restore a backup instead")
