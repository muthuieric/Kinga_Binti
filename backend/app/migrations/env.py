"""Alembic environment. Migrations run as the database owner, never as the app's own role."""

from alembic import context
from sqlalchemy import URL, create_engine, pool

from app.config import settings

url = URL.create(
    "postgresql+psycopg",
    username=settings.POSTGRES_USER,
    password=settings.POSTGRES_PASSWORD,
    host=settings.POSTGRES_HOST,
    port=settings.POSTGRES_PORT,
    database=context.config.attributes.get("database", settings.POSTGRES_DB),
)
with create_engine(url, poolclass=pool.NullPool).connect() as connection:
    context.configure(connection=connection)
    with context.begin_transaction():
        context.run_migrations()
