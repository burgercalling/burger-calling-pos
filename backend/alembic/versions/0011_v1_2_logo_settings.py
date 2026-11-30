"""v1.2 dynamic logo metadata and receipt logo toggle

Revision ID: 0011_v1_2_logo_settings
Revises: 0010_v1_2_commercial
Create Date: 2026-11-30 21:55:00
"""

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "0011_v1_2_logo_settings"
down_revision: Union[str, None] = "0010_v1_2_commercial"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column("settings", sa.Column("logo_filename", sa.String(length=255), nullable=True))
    op.add_column("settings", sa.Column("logo_uploaded_at", sa.DateTime(timezone=True), nullable=True))
    op.add_column("settings", sa.Column("logo_updated_by", sa.String(length=150), nullable=True))
    op.add_column(
        "settings",
        sa.Column("print_logo_on_receipt", sa.Boolean(), server_default="true", nullable=False),
    )


def downgrade() -> None:
    op.drop_column("settings", "print_logo_on_receipt")
    op.drop_column("settings", "logo_updated_by")
    op.drop_column("settings", "logo_uploaded_at")
    op.drop_column("settings", "logo_filename")
