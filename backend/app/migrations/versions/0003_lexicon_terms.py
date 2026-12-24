"""Lexicon terms added by admins, in addition to the built-in ones in nlp/lexicon.py."""

from alembic import op

from app.config import settings

revision = "0003"
down_revision = "0002"

SCHEMA = """
CREATE TABLE lexicon_terms (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    language text NOT NULL CHECK (language IN ('english', 'maa', 'swahili')),
    category text NOT NULL CHECK (category IN ('fgm', 'child_marriage', 'advocacy_challenge')),
    term text NOT NULL CHECK (term = btrim(term) AND char_length(term) BETWEEN 2 AND 100),
    meaning text NOT NULL CHECK (char_length(meaning) BETWEEN 3 AND 300),
    weight double precision NOT NULL CHECK (weight BETWEEN 0.1 AND 1),
    added_by_user_id uuid REFERENCES users (id),
    created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX lexicon_terms_once ON lexicon_terms (language, category, lower(term));
"""


def upgrade():
    connection = op.get_bind()
    connection.exec_driver_sql(SCHEMA)
    role = connection.dialect.identifier_preparer.quote(settings.POSTGRES_APP_USER)
    connection.exec_driver_sql(f"GRANT SELECT, INSERT ON lexicon_terms TO {role}")


def downgrade():
    # Dropping the table would erase the terms that admins added.
    raise NotImplementedError("Restore a backup instead")
