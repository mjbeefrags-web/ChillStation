"""Alembic environment. Runs inside the app (connection passed in) or from the CLI."""
from alembic import context
from sqlalchemy import engine_from_config, pool

from chillstation import models  # noqa: F401  (registers tables)
from chillstation.db import Base

config = context.config
target = Base.metadata


def run(connection):
    # batch mode lets SQLite alter tables (it can't ALTER COLUMN natively)
    context.configure(connection=connection, target_metadata=target, render_as_batch=True, compare_type=True)
    with context.begin_transaction():
        context.run_migrations()


connection = config.attributes.get("connection")
if connection is not None:
    run(connection)
else:
    engine = engine_from_config(config.get_section(config.config_ini_section) or {}, prefix="sqlalchemy.",
                                poolclass=pool.NullPool)
    with engine.connect() as conn:
        run(conn)
