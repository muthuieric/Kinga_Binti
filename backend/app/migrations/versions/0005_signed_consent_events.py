"""Signatures for consent events, made when an event is written (see app/consent_log.py)."""

from alembic import op

revision = "0005"
down_revision = "0004"

# Older events stay unsigned: nobody signed them when they were written, and signing them now would
# claim otherwise. NOT VALID checks new rows only.
SCHEMA = """
ALTER TABLE consent_events
    ADD COLUMN org_id uuid REFERENCES organizations (id),
    ADD COLUMN key_id text,
    ADD COLUMN signature text CHECK (signature ~ '^[0-9a-f]{64}$');
ALTER TABLE consent_events ADD CONSTRAINT consent_events_signed
    CHECK (key_id IS NOT NULL AND signature IS NOT NULL) NOT VALID;
CREATE INDEX consent_events_org ON consent_events (org_id);
"""


def upgrade():
    # The app's role may already read and add rows; that covers the new columns.
    op.get_bind().exec_driver_sql(SCHEMA)


def downgrade():
    raise NotImplementedError("Restore a backup instead")
