import re
from pathlib import Path

from alembic import op

revision = "0001"
down_revision = None
branch_labels = None
depends_on = None


def upgrade() -> None:
    sql = Path(__file__).with_suffix(".sql").read_text()

    for statement in sql.split(";\n"):
        if statement.strip():
            op.execute(statement)


def downgrade() -> None:
    sql = Path(__file__).with_suffix(".sql").read_text()

    for name in reversed(re.findall(r"CREATE TABLE (\w+)", sql)):
        op.execute(f'DROP TABLE "{name}"')
