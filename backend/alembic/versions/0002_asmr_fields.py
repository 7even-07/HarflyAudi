"""Add ASMR transcription/translation options and segment confidence columns.

Revision ID: 0002_asmr_fields
Revises: 0001_initial
Create Date: 2026-11-30
"""

from alembic import op
import sqlalchemy as sa

revision = "0002_asmr_fields"
down_revision = "0001_initial"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("jobs", sa.Column("initial_prompt", sa.Text(), nullable=True))
    op.add_column("jobs", sa.Column("scene_description", sa.Text(), nullable=True))
    op.add_column(
        "jobs",
        sa.Column("translation_mode", sa.String(length=32), nullable=False, server_default="fast"),
    )
    op.add_column(
        "jobs",
        sa.Column("enhance_audio", sa.Boolean(), nullable=False, server_default=sa.true()),
    )

    op.add_column("transcript_segments", sa.Column("avg_logprob", sa.Float(), nullable=True))
    op.add_column("transcript_segments", sa.Column("no_speech_prob", sa.Float(), nullable=True))
    op.add_column("transcript_segments", sa.Column("confidence", sa.Float(), nullable=True))


def downgrade() -> None:
    op.drop_column("transcript_segments", "confidence")
    op.drop_column("transcript_segments", "no_speech_prob")
    op.drop_column("transcript_segments", "avg_logprob")
    op.drop_column("jobs", "enhance_audio")
    op.drop_column("jobs", "translation_mode")
    op.drop_column("jobs", "scene_description")
    op.drop_column("jobs", "initial_prompt")
