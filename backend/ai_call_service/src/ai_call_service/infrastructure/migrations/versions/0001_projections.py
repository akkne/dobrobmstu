"""Initial local read projections. No source event contract is implied."""

import sqlalchemy as sa
from alembic import op

revision = "0001"
down_revision = None
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "projection_states",
        sa.Column("source", sa.String(32), primary_key=True),
        sa.Column("scope", sa.String(128), primary_key=True),
        sa.Column("synced_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("coverage_start", sa.DateTime(timezone=True)),
        sa.Column("coverage_end", sa.DateTime(timezone=True)),
        sa.CheckConstraint(
            "(coverage_start IS NULL AND coverage_end IS NULL) OR "
            "(coverage_start IS NOT NULL AND coverage_end IS NOT NULL "
            "AND coverage_end > coverage_start)",
            name="valid_coverage",
        ),
    )
    op.create_table(
        "group_grants",
        sa.Column("user_id", sa.Uuid(), primary_key=True),
        sa.Column("group_id", sa.String(128), primary_key=True),
    )
    op.create_table(
        "lessons",
        sa.Column("id", sa.String(128), primary_key=True),
        sa.Column("group_id", sa.String(128), nullable=False),
        sa.Column("subject_id", sa.String(128), nullable=False),
        sa.Column("title", sa.String(300), nullable=False),
        sa.Column("teacher_id", sa.String(128)),
        sa.Column("starts_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("ends_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("room", sa.String(200)),
        sa.Column("status", sa.String(16), nullable=False),
        sa.CheckConstraint("ends_at > starts_at", name="positive_lesson_duration"),
        sa.CheckConstraint("status IN ('scheduled', 'cancelled')", name="lesson_status"),
    )
    op.create_index("ix_lessons_group_start", "lessons", ["group_id", "starts_at"])
    op.create_table(
        "teachers",
        sa.Column("id", sa.String(128), primary_key=True),
        sa.Column("display_name", sa.String(200), nullable=False),
    )


def downgrade() -> None:
    for table in ("teachers", "lessons", "group_grants", "projection_states"):
        op.drop_table(table)
