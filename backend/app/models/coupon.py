import uuid
from datetime import datetime
from decimal import Decimal

from sqlalchemy import Boolean, DateTime, ForeignKey, Index, Integer, Numeric, String, Text, func
from sqlalchemy.dialects.postgresql import JSONB, UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base
from app.models.mixins import SoftDeleteMixin, TimestampMixin, UUIDPrimaryKeyMixin


class Coupon(UUIDPrimaryKeyMixin, TimestampMixin, SoftDeleteMixin, Base):
    __tablename__ = "coupons"

    code: Mapped[str] = mapped_column(String(40), unique=True, nullable=False, index=True)
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    coupon_type: Mapped[str] = mapped_column(String(30), nullable=False, default="percentage")
    discount_value: Mapped[Decimal] = mapped_column(Numeric(10, 2), nullable=False, default=Decimal("0.00"))
    max_discount: Mapped[Decimal | None] = mapped_column(Numeric(10, 2), nullable=True)
    min_bill_amount: Mapped[Decimal] = mapped_column(
        Numeric(10, 2), nullable=False, default=Decimal("0.00"), server_default="0.00"
    )
    free_product_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("products.id", ondelete="SET NULL"), nullable=True
    )
    buy_qty: Mapped[int | None] = mapped_column(Integer, nullable=True)
    get_qty: Mapped[int | None] = mapped_column(Integer, nullable=True)
    start_date: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    end_date: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    usage_limit: Mapped[int | None] = mapped_column(Integer, nullable=True)
    per_customer_limit: Mapped[int | None] = mapped_column(Integer, nullable=True)
    used_count: Mapped[int] = mapped_column(Integer, nullable=False, default=0, server_default="0")

    applicable_categories: Mapped[list[str]] = mapped_column(JSONB, default=list, server_default="[]", nullable=False)
    applicable_products: Mapped[list[str]] = mapped_column(JSONB, default=list, server_default="[]", nullable=False)
    applicable_order_sources: Mapped[list[str]] = mapped_column(JSONB, default=list, server_default="[]", nullable=False)
    applicable_outlets: Mapped[list[str]] = mapped_column(JSONB, default=list, server_default="[]", nullable=False)
    applicable_customer_groups: Mapped[list[str]] = mapped_column(JSONB, default=list, server_default="[]", nullable=False)

    priority: Mapped[int] = mapped_column(Integer, nullable=False, default=0, server_default="0")
    stackable: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False, server_default="false")
    auto_apply: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False, server_default="false")

    free_product = relationship("Product", lazy="joined")

    __table_args__ = (Index("ix_coupons_active_auto", "is_active", "auto_apply"),)


class CouponUsage(UUIDPrimaryKeyMixin, Base):
    __tablename__ = "coupon_usages"

    coupon_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("coupons.id", ondelete="CASCADE"), nullable=False, index=True
    )
    order_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("orders.id", ondelete="CASCADE"), nullable=False, index=True
    )
    franchise_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("franchises.id", ondelete="RESTRICT"), nullable=False, index=True
    )
    customer_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("customers.id", ondelete="SET NULL"), nullable=True, index=True
    )
    discount_amount: Mapped[Decimal] = mapped_column(Numeric(10, 2), nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )
