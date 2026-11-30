from datetime import datetime
from decimal import Decimal
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, field_validator


class CouponCreate(BaseModel):
    code: str = Field(..., min_length=2, max_length=40)
    description: str | None = Field(default=None, max_length=500)
    coupon_type: Literal["percentage", "flat", "free_item", "buy_x_get_y", "combo"] = "percentage"
    discount_value: Decimal = Field(default=Decimal("0.00"), ge=Decimal("0.00"))
    max_discount: Decimal | None = Field(default=None, ge=Decimal("0.00"))
    min_bill_amount: Decimal = Field(default=Decimal("0.00"), ge=Decimal("0.00"))
    free_product_id: UUID | None = None
    buy_qty: int | None = Field(default=None, ge=1)
    get_qty: int | None = Field(default=None, ge=1)
    start_date: datetime | None = None
    end_date: datetime | None = None
    usage_limit: int | None = Field(default=None, ge=1)
    per_customer_limit: int | None = Field(default=None, ge=1)
    applicable_categories: list[str] = Field(default_factory=list)
    applicable_products: list[str] = Field(default_factory=list)
    applicable_order_sources: list[str] = Field(default_factory=list)
    applicable_outlets: list[str] = Field(default_factory=list)
    applicable_customer_groups: list[str] = Field(default_factory=list)
    priority: int = 0
    stackable: bool = False
    auto_apply: bool = False
    is_active: bool = True

    @field_validator("code")
    @classmethod
    def normalize_code(cls, v: str) -> str:
        return v.strip().upper()


class CouponUpdate(BaseModel):
    description: str | None = Field(default=None, max_length=500)
    coupon_type: Literal["percentage", "flat", "free_item", "buy_x_get_y", "combo"] | None = None
    discount_value: Decimal | None = Field(default=None, ge=Decimal("0.00"))
    max_discount: Decimal | None = Field(default=None, ge=Decimal("0.00"))
    min_bill_amount: Decimal | None = Field(default=None, ge=Decimal("0.00"))
    free_product_id: UUID | None = None
    buy_qty: int | None = Field(default=None, ge=1)
    get_qty: int | None = Field(default=None, ge=1)
    start_date: datetime | None = None
    end_date: datetime | None = None
    usage_limit: int | None = Field(default=None, ge=1)
    per_customer_limit: int | None = Field(default=None, ge=1)
    applicable_categories: list[str] | None = None
    applicable_products: list[str] | None = None
    applicable_order_sources: list[str] | None = None
    applicable_outlets: list[str] | None = None
    applicable_customer_groups: list[str] | None = None
    priority: int | None = None
    stackable: bool | None = None
    auto_apply: bool | None = None
    is_active: bool | None = None


class CouponResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    code: str
    description: str | None
    coupon_type: str
    discount_value: Decimal
    max_discount: Decimal | None
    min_bill_amount: Decimal
    free_product_id: UUID | None
    buy_qty: int | None
    get_qty: int | None
    start_date: datetime | None
    end_date: datetime | None
    usage_limit: int | None
    per_customer_limit: int | None
    used_count: int
    applicable_categories: list[str]
    applicable_products: list[str]
    applicable_order_sources: list[str]
    applicable_outlets: list[str]
    applicable_customer_groups: list[str]
    priority: int
    stackable: bool
    auto_apply: bool
    is_active: bool
    created_at: datetime


class CouponValidateItemInput(BaseModel):
    product_id: UUID
    quantity: int = Field(..., ge=1)


class CouponValidateRequest(BaseModel):
    code: str = Field(..., min_length=1, max_length=40)
    order_source: str = "dine_in"
    customer_phone: str | None = None
    items: list[CouponValidateItemInput] = Field(..., min_length=1)

    @field_validator("code")
    @classmethod
    def normalize_code(cls, v: str) -> str:
        return v.strip().upper()


class CouponValidateResponse(BaseModel):
    valid: bool
    coupon_id: UUID | None = None
    code: str
    coupon_type: str | None = None
    discount_amount: Decimal = Decimal("0.00")
    free_product_id: UUID | None = None
    free_product_name: str | None = None
    message: str
