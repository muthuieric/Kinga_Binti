"""Narratives, their contents, and append-only consent events."""

from alembic import op

from app.config import settings

revision = "0001"
down_revision = None

SCHEMA = """
CREATE TABLE narratives (
    id uuid PRIMARY KEY,
    age_band text NOT NULL,
    gender text NOT NULL,
    sub_county text NOT NULL,
    source_org text NOT NULL CHECK (char_length(source_org) BETWEEN 1 AND 100),
    origin text NOT NULL
        CHECK (origin IN ('field', 'unverified', 'generated_sample', 'automated_test')),
    is_synthetic boolean NOT NULL
        GENERATED ALWAYS AS (origin IN ('generated_sample', 'automated_test')) STORED,
    -- Imported from SQLite and JSON, where age bands were different.
    is_legacy boolean NOT NULL DEFAULT false,
    collected_at timestamptz NOT NULL DEFAULT now(),
    CHECK (is_legacy OR age_band IN ('Under 18', '18–25', '26–35', '36–50', '50+'))
);
CREATE INDEX narratives_newest ON narratives (collected_at DESC, id);

CREATE TABLE narrative_contents (
    narrative_id uuid PRIMARY KEY REFERENCES narratives (id) ON DELETE CASCADE,
    body text NOT NULL CHECK (body ~ '\\S' AND char_length(body) BETWEEN 5 AND 10000),
    language text NOT NULL,
    label text NOT NULL CHECK (label IN ('FGM', 'Child marriage', 'Other', 'None')),
    prediction_label text NOT NULL
        CHECK (prediction_label IN ('FGM', 'Child marriage', 'Other', 'None')),
    prediction_score double precision NOT NULL,
    stance text NOT NULL
        CHECK (stance IN ('Needs review', 'Challenging / Resisting Practice', 'Neutral / Descriptive')),
    -- What decided the stance: 'legacy_rule' was "Perpetuating" before the import.
    stance_source text NOT NULL,
    analysis jsonb NOT NULL
);
-- Together with the cascade above: no narrative without text, no text without a narrative.
ALTER TABLE narratives ADD CONSTRAINT narrative_has_contents
    FOREIGN KEY (id) REFERENCES narrative_contents (narrative_id) DEFERRABLE INITIALLY DEFERRED;

-- Deliberately has no foreign key: proof of a withdrawal must outlive the narrative.
CREATE TABLE consent_events (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    narrative_id uuid NOT NULL,
    event text NOT NULL CHECK (event IN ('granted', 'withdrawn')),
    occurred_at timestamptz NOT NULL DEFAULT now(),
    source text NOT NULL,
    UNIQUE (narrative_id, event)
);

CREATE FUNCTION refuse_consent_event_change() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    RAISE EXCEPTION 'consent_events is append-only';
END $$;
CREATE TRIGGER consent_events_append_only
    BEFORE UPDATE OR DELETE OR TRUNCATE ON consent_events
    FOR EACH STATEMENT EXECUTE FUNCTION refuse_consent_event_change();

CREATE FUNCTION refuse_withdrawn_narrative() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF EXISTS (SELECT 1 FROM consent_events WHERE narrative_id = NEW.id AND event = 'withdrawn') THEN
        RAISE EXCEPTION 'Consent for this narrative was withdrawn';
    END IF;
    RETURN NEW;
END $$;
CREATE TRIGGER narratives_not_withdrawn
    BEFORE INSERT ON narratives
    FOR EACH ROW EXECUTE FUNCTION refuse_withdrawn_narrative();
"""


def upgrade():
    connection = op.get_bind()
    connection.exec_driver_sql(SCHEMA)
    role = connection.dialect.identifier_preparer.quote(settings.POSTGRES_APP_USER)
    # The app can add and withdraw narratives, but not edit them, the log or the schema.
    connection.exec_driver_sql(
        f"GRANT SELECT, INSERT, DELETE ON narratives, narrative_contents TO {role}"
    )
    connection.exec_driver_sql(f"GRANT SELECT, INSERT ON consent_events TO {role}")


def downgrade():
    # Dropping these tables would erase narratives and consent history.
    raise NotImplementedError("Restore a backup instead")
