"""Organizations, users, sessions and the audit log; narratives belong to an organization."""

from alembic import op

from app.config import settings

revision = "0002"
down_revision = "0001"

SCHEMA = """
CREATE TYPE user_role AS ENUM ('field_worker', 'reviewer', 'coordinator', 'admin');

CREATE TABLE organizations (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    name text NOT NULL CHECK (name ~ '\\S'),
    slug text NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
    created_at timestamptz NOT NULL DEFAULT now()
);
INSERT INTO organizations (name, slug) VALUES ('Default organization', 'default');

CREATE TABLE users (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    email text NOT NULL UNIQUE CHECK (email = lower(email)),
    password_hash text NOT NULL CHECK (password_hash LIKE '$argon2id$%'),
    full_name text NOT NULL,
    role user_role NOT NULL,
    org_id uuid NOT NULL REFERENCES organizations (id),
    is_active boolean NOT NULL DEFAULT true,
    must_change_password boolean NOT NULL DEFAULT true,
    created_at timestamptz NOT NULL DEFAULT now(),
    last_login_at timestamptz
);
CREATE INDEX users_org ON users (org_id);

-- One row per refresh token. family_id is the login it descends from, so that a stolen token
-- can end the whole session.
CREATE TABLE refresh_tokens (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    family_id uuid NOT NULL,
    token_hash text NOT NULL UNIQUE CHECK (token_hash ~ '^[0-9a-f]{64}$'),
    expires_at timestamptz NOT NULL,
    revoked_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now(),
    user_agent text
);
CREATE INDEX refresh_tokens_user ON refresh_tokens (user_id);
CREATE INDEX refresh_tokens_family ON refresh_tokens (family_id);

-- IDs only: never narrative text, passwords, tokens or the email of a failed login.
CREATE TABLE audit_logs (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    actor_user_id uuid REFERENCES users (id),
    action text NOT NULL,
    resource_type text,
    resource_id text,
    org_id uuid REFERENCES organizations (id),
    ip_address inet,
    created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX audit_logs_org ON audit_logs (org_id, created_at DESC);

CREATE FUNCTION refuse_audit_log_change() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    RAISE EXCEPTION 'audit_logs is append-only';
END $$;
CREATE TRIGGER audit_logs_append_only
    BEFORE UPDATE OR DELETE OR TRUNCATE ON audit_logs
    FOR EACH STATEMENT EXECUTE FUNCTION refuse_audit_log_change();

ALTER TABLE narratives
    ADD COLUMN org_id uuid REFERENCES organizations (id),
    ADD COLUMN created_by_user_id uuid REFERENCES users (id);
UPDATE narratives SET org_id = (SELECT id FROM organizations WHERE slug = 'default')
    WHERE NOT is_synthetic;
-- Only generated samples and old test records may be without an organization.
ALTER TABLE narratives ADD CONSTRAINT narratives_have_org CHECK (org_id IS NOT NULL OR is_synthetic);
CREATE INDEX narratives_org ON narratives (org_id, collected_at DESC);
CREATE INDEX narratives_creator ON narratives (created_by_user_id);
"""

GRANTS = """
GRANT SELECT ON organizations TO {role};
GRANT SELECT, INSERT ON users, refresh_tokens, audit_logs TO {role};
GRANT UPDATE (password_hash, full_name, role, is_active, must_change_password, last_login_at)
    ON users TO {role};
GRANT UPDATE (revoked_at) ON refresh_tokens TO {role};
"""


def upgrade():
    connection = op.get_bind()
    connection.exec_driver_sql(SCHEMA.replace("%", "%%"))
    role = connection.dialect.identifier_preparer.quote(settings.POSTGRES_APP_USER)
    connection.exec_driver_sql(GRANTS.format(role=role))


def downgrade():
    # Dropping these tables would erase accounts and the audit log.
    raise NotImplementedError("Restore a backup instead")
