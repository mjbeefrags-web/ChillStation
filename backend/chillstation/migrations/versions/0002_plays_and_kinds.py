"""listening history (plays) and content kinds (music/podcast/audiobook)

Revision ID: 0002
Revises: 0001
Create Date: 2026-12-12
"""
import sqlalchemy as sa
from alembic import op

revision = "0002"
down_revision = "0001"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "plays",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("track_id", sa.Integer(), nullable=False),
        sa.Column("played_at", sa.DateTime(), nullable=False),
        sa.Column("seconds", sa.Float(), nullable=False, server_default="0"),
        sa.ForeignKeyConstraint(["track_id"], ["tracks.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    with op.batch_alter_table("plays", schema=None) as batch:
        batch.create_index(batch.f("ix_plays_track_id"), ["track_id"], unique=False)
        batch.create_index(batch.f("ix_plays_played_at"), ["played_at"], unique=False)

    # server_default fills existing rows; the model keeps the Python default for new ones.
    with op.batch_alter_table("albums", schema=None) as batch:
        batch.add_column(sa.Column("kind", sa.String(length=12), nullable=False, server_default="music"))
        batch.create_index(batch.f("ix_albums_kind"), ["kind"], unique=False)
    with op.batch_alter_table("tracks", schema=None) as batch:
        batch.add_column(sa.Column("kind", sa.String(length=12), nullable=False, server_default="music"))
        batch.add_column(sa.Column("resume_at", sa.Float(), nullable=False, server_default="0"))
        batch.create_index(batch.f("ix_tracks_kind"), ["kind"], unique=False)
    with op.batch_alter_table("download_jobs", schema=None) as batch:
        batch.add_column(sa.Column("kind", sa.String(length=12), nullable=False, server_default="music"))


def downgrade():
    with op.batch_alter_table("download_jobs", schema=None) as batch:
        batch.drop_column("kind")
    with op.batch_alter_table("tracks", schema=None) as batch:
        batch.drop_index(batch.f("ix_tracks_kind"))
        batch.drop_column("resume_at")
        batch.drop_column("kind")
    with op.batch_alter_table("albums", schema=None) as batch:
        batch.drop_index(batch.f("ix_albums_kind"))
        batch.drop_column("kind")
    with op.batch_alter_table("plays", schema=None) as batch:
        batch.drop_index(batch.f("ix_plays_played_at"))
        batch.drop_index(batch.f("ix_plays_track_id"))
    op.drop_table("plays")
