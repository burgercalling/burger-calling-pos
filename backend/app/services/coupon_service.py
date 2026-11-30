from datetime import datetime, timezone
from decimal import Decimal, ROUND_HALF_UP
from uuid import UUID

from fastapi import HTTPException, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models.coupon import Coupon, CouponUsage
from app.models.customer import Customer
from app.models.product import Product


def evaluate_coupon_for_cart(
    db: Session,
    *,
    code: str,
    franchise_id: UUID,
    order_source: str,
    customer_phone: str | None,
    cart_lines: list[tuple[Product, Decimal, int]],
    lock_coupon: bool = False,
) -> tuple[Coupon, Decimal, str | None]:
    """
    Validates a coupon against all V1.2 rules and returns (coupon, discount_amount, free_product_name).
    Raises HTTPException(400/404) with a clear reason if invalid.
    """
    clean_code = code.strip().upper()
    stmt = select(Coupon).where(Coupon.code == clean_code, Coupon.deleted_at.is_(None))
    if lock_coupon:
        stmt = stmt.with_for_update()
    coupon = db.scalar(stmt)

    if coupon is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=f"Invalid coupon code '{clean_code}'")

    if not coupon.is_active:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=f"Coupon '{clean_code}' is inactive")

    now = datetime.now(timezone.utc)
    if coupon.start_date is not None and now < coupon.start_date:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=f"Coupon '{clean_code}' is not active yet")
    if coupon.end_date is not None and now > coupon.end_date:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=f"Coupon '{clean_code}' has expired")

    if coupon.usage_limit is not None and coupon.used_count >= coupon.usage_limit:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=f"Coupon '{clean_code}' usage limit reached")

    src_norm = (order_source or "dine_in").strip().lower()
    if coupon.applicable_order_sources:
        allowed_sources = {s.strip().lower() for s in coupon.applicable_order_sources}
        if src_norm not in allowed_sources:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Coupon '{clean_code}' is not valid for {src_norm.replace('_', ' ').title()} orders",
            )

    if coupon.applicable_outlets and str(franchise_id) not in set(coupon.applicable_outlets):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Coupon '{clean_code}' is not valid at this outlet",
        )

    if coupon.per_customer_limit is not None and customer_phone:
        cust = db.scalar(
            select(Customer).where(Customer.franchise_id == franchise_id, Customer.phone == customer_phone.strip())
        )
        if cust is not None:
            cust_uses = db.scalar(
                select(func.count(CouponUsage.id)).where(
                    CouponUsage.coupon_id == coupon.id,
                    CouponUsage.customer_id == cust.id,
                )
            ) or 0
            if cust_uses >= coupon.per_customer_limit:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail=f"Customer has already used coupon '{clean_code}' the maximum number of times",
                )

    total_subtotal = sum((unit_price * qty for _, unit_price, qty in cart_lines), Decimal("0.00"))
    if total_subtotal < coupon.min_bill_amount:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Minimum bill of ₹{coupon.min_bill_amount} required for '{clean_code}'",
        )

    cat_filter = set(coupon.applicable_categories or [])
    prod_filter = set(coupon.applicable_products or [])

    eligible_lines: list[tuple[Product, Decimal, int]] = []
    for prod, unit_price, qty in cart_lines:
        if cat_filter and str(prod.category_id) not in cat_filter:
            continue
        if prod_filter and str(prod.id) not in prod_filter:
            continue
        eligible_lines.append((prod, unit_price, qty))

    if not eligible_lines:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"No items in cart qualify for coupon '{clean_code}'",
        )

    eligible_subtotal = sum((unit_price * qty for _, unit_price, qty in eligible_lines), Decimal("0.00"))
    discount = Decimal("0.00")
    free_prod_name: str | None = None

    if coupon.coupon_type == "percentage":
        discount = (eligible_subtotal * coupon.discount_value / Decimal("100.00")).quantize(
            Decimal("0.01"), rounding=ROUND_HALF_UP
        )
        if coupon.max_discount is not None and discount > coupon.max_discount:
            discount = coupon.max_discount
    elif coupon.coupon_type in ("flat", "combo"):
        discount = min(coupon.discount_value, eligible_subtotal)
    elif coupon.coupon_type == "free_item":
        if coupon.free_product_id:
            free_line = next((line for line in cart_lines if line[0].id == coupon.free_product_id), None)
            if free_line is not None:
                discount = free_line[1]
                free_prod_name = free_line[0].name
            elif coupon.free_product is not None:
                discount = min(coupon.free_product.price, total_subtotal)
                free_prod_name = coupon.free_product.name
        else:
            discount = min(coupon.discount_value, eligible_subtotal)
    elif coupon.coupon_type == "buy_x_get_y":
        bx = coupon.buy_qty or 2
        gy = coupon.get_qty or 1
        total_eligible_qty = sum(qty for _, _, qty in eligible_lines)
        sets = total_eligible_qty // (bx + gy)
        if sets <= 0:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Add at least {bx + gy} qualifying items for '{clean_code}' (Buy {bx} Get {gy})",
            )
        free_units = sets * gy
        unit_prices_sorted = sorted(
            [unit_price for _, unit_price, qty in eligible_lines for _ in range(qty)]
        )
        discount = sum(unit_prices_sorted[:free_units], Decimal("0.00"))

    discount = min(discount, total_subtotal).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
    return coupon, discount, free_prod_name
