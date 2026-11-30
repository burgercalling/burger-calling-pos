"""v1.2 commercial features: packing charges, order charges, and promo coupons

Revision ID: 0010_v1_2_commercial
Revises: 0009_v1_1_inv_sr_fixes
Create Date: 2026-11-30 19:35:00
"""

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0010_v1_2_commercial"
down_revision: Union[str, None] = "0009_v1_1_inv_sr_fixes"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "coupons",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True, nullable=False),
        sa.Column("code", sa.String(length=40), nullable=False),
        sa.Column("description", sa.Text(), nullable=True),
        sa.Column("coupon_type", sa.String(length=30), server_default="percentage", nullable=False),
        sa.Column("discount_value", sa.Numeric(precision=10, scale=2), server_default="0.00", nullable=False),
        sa.Column("max_discount", sa.Numeric(precision=10, scale=2), nullable=True),
        sa.Column("min_bill_amount", sa.Numeric(precision=10, scale=2), server_default="0.00", nullable=False),
        sa.Column("free_product_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("products.id", ondelete="SET NULL"), nullable=True),
        sa.Column("buy_qty", sa.Integer(), nullable=True),
        sa.Column("get_qty", sa.Integer(), nullable=True),
        sa.Column("start_date", sa.DateTime(timezone=True), nullable=True),
        sa.Column("end_date", sa.DateTime(timezone=True), nullable=True),
        sa.Column("usage_limit", sa.Integer(), nullable=True),
        sa.Column("per_customer_limit", sa.Integer(), nullable=True),
        sa.Column("used_count", sa.Integer(), server_default="0", nullable=False),
        sa.Column("applicable_categories", postgresql.JSONB(astext_type=sa.Text()), server_default="[]", nullable=False),
        sa.Column("applicable_products", postgresql.JSONB(astext_type=sa.Text()), server_default="[]", nullable=False),
        sa.Column("applicable_order_sources", postgresql.JSONB(astext_type=sa.Text()), server_default="[]", nullable=False),
        sa.Column("applicable_outlets", postgresql.JSONB(astext_type=sa.Text()), server_default="[]", nullable=False),
        sa.Column("applicable_customer_groups", postgresql.JSONB(astext_type=sa.Text()), server_default="[]", nullable=False),
        sa.Column("priority", sa.Integer(), server_default="0", nullable=False),
        sa.Column("stackable", sa.Boolean(), server_default="false", nullable=False),
        sa.Column("auto_apply", sa.Boolean(), server_default="false", nullable=False),
        sa.Column("is_active", sa.Boolean(), server_default="true", nullable=False),
        sa.Column("deleted_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
    )
    op.create_index("ix_coupons_code", "coupons", ["code"], unique=True)
    op.create_index("ix_coupons_active_auto", "coupons", ["is_active", "auto_apply"])

    op.create_table(
        "coupon_usages",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True, nullable=False),
        sa.Column("coupon_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("coupons.id", ondelete="CASCADE"), nullable=False),
        sa.Column("order_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("orders.id", ondelete="CASCADE"), nullable=False),
        sa.Column("franchise_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("franchises.id", ondelete="RESTRICT"), nullable=False),
        sa.Column("customer_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("customers.id", ondelete="SET NULL"), nullable=True),
        sa.Column("discount_amount", sa.Numeric(precision=10, scale=2), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
    )
    op.create_index("ix_coupon_usages_coupon_id", "coupon_usages", ["coupon_id"])
    op.create_index("ix_coupon_usages_order_id", "coupon_usages", ["order_id"])
    op.create_index("ix_coupon_usages_franchise_id", "coupon_usages", ["franchise_id"])
    op.create_index("ix_coupon_usages_customer_id", "coupon_usages", ["customer_id"])

    op.add_column("settings", sa.Column("packing_charge_enabled", sa.Boolean(), server_default="true", nullable=False))
    op.add_column("settings", sa.Column("default_packing_charge", sa.Numeric(precision=10, scale=2), server_default="0.00", nullable=False))
    op.add_column("settings", sa.Column("packing_charge_taxable", sa.Boolean(), server_default="false", nullable=False))
    op.add_column(
        "settings",
        sa.Column(
            "packing_defaults_json",
            postgresql.JSONB(astext_type=sa.Text()),
            server_default='{"dine_in": "0.00", "takeaway": "0.00", "swiggy": "0.00", "zomato": "0.00"}',
            nullable=False,
        ),
    )

    op.add_column("orders", sa.Column("packing_charge", sa.Numeric(precision=10, scale=2), server_default="0.00", nullable=False))
    op.add_column("orders", sa.Column("delivery_charge", sa.Numeric(precision=10, scale=2), server_default="0.00", nullable=False))
    op.add_column("orders", sa.Column("service_charge", sa.Numeric(precision=10, scale=2), server_default="0.00", nullable=False))
    op.add_column("orders", sa.Column("coupon_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("coupons.id", ondelete="SET NULL"), nullable=True))
    op.add_column("orders", sa.Column("coupon_code", sa.String(length=40), nullable=True))
    op.add_column("orders", sa.Column("coupon_discount", sa.Numeric(precision=10, scale=2), server_default="0.00", nullable=False))
    op.create_index("ix_orders_coupon_id", "orders", ["coupon_id"])
    op.create_index("ix_orders_coupon_code", "orders", ["coupon_code"])


def downgrade() -> None:
    op.drop_index("ix_orders_coupon_code", table_name="orders")
    op.drop_index("ix_orders_coupon_id", table_name="orders")
    op.drop_column("orders", "coupon_discount")
    op.drop_column("orders", "coupon_code")
    op.drop_column("orders", "coupon_id")
    op.drop_column("orders", "service_charge")
    op.drop_column("orders", "delivery_charge")
    op.drop_column("orders", "packing_charge")

    op.drop_column("settings", "packing_defaults_json")
    op.drop_column("settings", "packing_charge_taxable")
    op.drop_column("settings", "default_packing_charge")
    op.drop_column("settings", "packing_charge_enabled")

    op.drop_table("coupon_usages")
    op.drop_table("coupons")
