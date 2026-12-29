"""Public posts and news from the internet, apart from the stories that people told us."""

from alembic import op

from app.config import settings

revision = "0008"
down_revision = "0007"

# No column for a writer's name, picture or profile: they are never stored. Nothing here refers to
# `narratives`, so these items cannot get into the counts, the map or the consent log.
SCHEMA = """
CREATE TABLE online_items (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    org_id uuid NOT NULL REFERENCES organizations (id),
    source text NOT NULL CHECK (source IN
        ('news', 'gdelt', 'youtube', 'bluesky', 'mastodon', 'manual', 'sample')),
    kind text NOT NULL CHECK (kind IN ('article', 'comment', 'post')),
    -- A one-way code of the item's address, to notice it when it is found again.
    fingerprint text NOT NULL,
    -- The website, the title of the video, or the platform.
    found_in text NOT NULL,
    -- The article or the video, never a single comment or post, which would lead to its writer.
    url text,
    text text NOT NULL,
    language text NOT NULL,
    -- Counties named in an article. Empty for what private people wrote.
    counties text[] NOT NULL,
    published_on date,
    collected_at timestamptz NOT NULL DEFAULT now(),
    expires_at timestamptz NOT NULL,
    guess text NOT NULL,
    markers jsonb NOT NULL,
    label text CHECK (label IN ('FGM', 'Child marriage', 'GBV', 'Other', 'None', 'Not sure')),
    stance text CHECK (stance IN ('harm_reported', 'supports_practice',
        'opposition_or_advocacy', 'neutral_or_context', 'needs_review')),
    reviewed_by uuid REFERENCES users (id) ON DELETE SET NULL,
    reviewed_at timestamptz,
    UNIQUE (org_id, fingerprint)
);
CREATE INDEX online_items_expiry ON online_items (expires_at);

-- What was found before, without its text: so that a deleted item does not come back, and for counts
-- of news over a year.
CREATE TABLE online_seen (
    org_id uuid NOT NULL REFERENCES organizations (id),
    fingerprint text NOT NULL,
    kind text NOT NULL,
    topics text[] NOT NULL,
    published_on date,
    forget_at timestamptz NOT NULL,
    PRIMARY KEY (org_id, fingerprint)
);
CREATE INDEX online_seen_forget ON online_seen (forget_at);

-- How the last search of each source went.
CREATE TABLE online_status (
    org_id uuid NOT NULL REFERENCES organizations (id),
    source text NOT NULL,
    topic text NOT NULL,
    searched_at timestamptz NOT NULL DEFAULT now(),
    saved integer NOT NULL,
    problems jsonb NOT NULL,
    PRIMARY KEY (org_id, source, topic)
);

-- Organizations that want automatic searches. No row: none.
CREATE TABLE online_schedule (
    org_id uuid PRIMARY KEY REFERENCES organizations (id),
    every_hours integer NOT NULL CHECK (every_hours IN (24, 168)),
    next_run_at timestamptz NOT NULL DEFAULT now()
);
"""


def upgrade():
    connection = op.get_bind()
    connection.exec_driver_sql(SCHEMA)
    role = connection.dialect.identifier_preparer.quote(settings.POSTGRES_APP_USER)
    connection.exec_driver_sql(
        "GRANT SELECT, INSERT, UPDATE, DELETE"
        f" ON online_items, online_seen, online_status, online_schedule TO {role}"
    )


def downgrade():
    raise NotImplementedError("Restore a backup instead")
