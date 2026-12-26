"""TRIAL: public posts and news from the internet, apart from the stories that people told us."""

from alembic import op

from app.config import settings

revision = "0008"
down_revision = "0007"

# No column for a writer's name, picture or profile, or for a place: neither is ever stored. Nothing
# here refers to `narratives`, so these items cannot get into the counts, the map or the consent log.
SCHEMA = """
CREATE TABLE online_items (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    org_id uuid NOT NULL REFERENCES organizations (id),
    source text NOT NULL CHECK (source IN ('news', 'gdelt', 'youtube', 'sample')),
    kind text NOT NULL CHECK (kind IN ('article', 'comment')),
    -- A one-way code of the item's address, to notice it when it is found again.
    fingerprint text NOT NULL,
    -- The website, or the title of the video.
    found_in text NOT NULL,
    -- The article or the video, never a single comment, which would lead to its writer.
    url text,
    text text NOT NULL,
    language text NOT NULL,
    published_on date,
    collected_at timestamptz NOT NULL DEFAULT now(),
    expires_at timestamptz NOT NULL,
    guess text NOT NULL,
    markers jsonb NOT NULL,
    label text CHECK (label IN ('FGM', 'Child marriage', 'Other', 'None', 'Not sure')),
    stance text CHECK (stance IN ('harm_reported', 'supports_practice',
        'opposition_or_advocacy', 'neutral_or_context', 'needs_review')),
    reviewed_by uuid REFERENCES users (id) ON DELETE SET NULL,
    reviewed_at timestamptz,
    UNIQUE (org_id, fingerprint)
);
CREATE INDEX online_items_expiry ON online_items (expires_at);
"""


def upgrade():
    connection = op.get_bind()
    connection.exec_driver_sql(SCHEMA)
    role = connection.dialect.identifier_preparer.quote(settings.POSTGRES_APP_USER)
    connection.exec_driver_sql(f"GRANT SELECT, INSERT, UPDATE, DELETE ON online_items TO {role}")


def downgrade():
    raise NotImplementedError("Restore a backup instead")
