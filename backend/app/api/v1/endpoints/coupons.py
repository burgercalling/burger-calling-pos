from datetime import datetime, timezone
from decimal import Decimal
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Request, status
from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from app.api.deps import get_current_user, require_roles
from app.db.session import get_db
from app.models.activity_log import ActivityLog
from app.models.coupon import Coupon
from app.models.product import Product
from app.models.user import User, UserRole
from app.schemas.coupon import (
    CouponCreate,
    CouponResponse,
    CouponUpdate,
    CouponValidateRequest,
    CouponValidateResponse,
)
from app.services.audit import get_client_ip, record_audit_log
from app.services.coupon_service import evaluate_coupon_for_cart

router = APIRouter(prefix="/coupons", tags=["Coupons & Promotions"])


def _resolve_channel_price(product: Product, order_source: str) -> Decimal:
    src = (order_source or "dine_in").strip().lower()
    for pp in product.prices or []:
        if pp.order_source.strip().lower() == src:
            return pp.price
    return product.price


@router.get("", response_model=list[CouponResponse])
def list_coupons(
    active_only: bool = False,
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
) -> list[CouponResponse]:
    filters = [Coupon.deleted_at.is_(None)]
    if active_only:
        filters.append(Coupon.is_active.is_(True))
    rows = db.scalars(
        select(Coupon).where(*filters).order_by(Coupon.priority.desc(), Coupon.created_at.desc())
    ).all()
    return [CouponResponse.model_validate(r) for r in rows]


@router.post("", response_model=CouponResponse, status_code=status.HTTP_201_CREATED)
def create_coupon(
    payload: CouponCreate,
    request: Request,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(UserRole.SUPER_ADMIN)),
) -> CouponResponse:
    existing = db.scalar(select(Coupon).where(Coupon.code == payload.code))
    if existing is not None:
        if existing.deleted_at is None:
            raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=f"Coupon code '{payload.code}' already exists")
        existing.deleted_at = None
        for k, v in payload.model_dump(exclude={"code"}).items():
            setattr(existing, k, v)
        coupon = existing
    else:
        coupon = Coupon(**payload.model_dump())
        db.add(coupon)
    db.flush()

    record_audit_log(
        db,
        actor_user_id=current_user.id,
        franchise_id=None,
        action="CREATE",
        entity_type="coupon",
        entity_id=coupon.id,
        old_values=None,
        new_values={"code": coupon.code, "type": coupon.coupon_type, "value": str(coupon.discount_value)},
        ip_address=get_client_ip(request),
    )
    db.add(
        ActivityLog(
            franchise_id=None,
            user_id=current_user.id,
            event_type="COUPON_CREATED",
            description=f"Created coupon '{coupon.code}' ({coupon.coupon_type})",
            ip_address=get_client_ip(request),
            user_agent=request.headers.get("User-Agent"),
        )
    )
    db.commit()
    db.refresh(coupon)
    return CouponResponse.model_validate(coupon)


@router.patch("/{coupon_id}", response_model=CouponResponse)
def update_coupon(
    coupon_id: UUID,
    payload: CouponUpdate,
    request: Request,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(UserRole.SUPER_ADMIN)),
) -> CouponResponse:
    coupon = db.scalar(select(Coupon).where(Coupon.id == coupon_id, Coupon.deleted_at.is_(None)))
    if coupon is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Coupon not found")

    for k, v in payload.model_dump(exclude_unset=True).items():
        setattr(coupon, k, v)

    record_audit_log(
        db,
        actor_user_id=current_user.id,
        franchise_id=None,
        action="UPDATE",
        entity_type="coupon",
        entity_id=coupon.id,
        old_values=None,
        new_values={"code": coupon.code, "is_active": coupon.is_active},
        ip_address=get_client_ip(request),
    )
    db.commit()
    db.refresh(coupon)
    return CouponResponse.model_validate(coupon)


@router.delete("/{coupon_id}", response_model=CouponResponse)
def delete_coupon(
    coupon_id: UUID,
    request: Request,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(UserRole.SUPER_ADMIN)),
) -> CouponResponse:
    coupon = db.scalar(select(Coupon).where(Coupon.id == coupon_id, Coupon.deleted_at.is_(None)))
    if coupon is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Coupon not found")
    coupon.is_active = False
    coupon.deleted_at = datetime.now(timezone.utc)
    record_audit_log(
        db,
        actor_user_id=current_user.id,
        franchise_id=None,
        action="SOFT_DELETE",
        entity_type="coupon",
        entity_id=coupon.id,
        old_values={"code": coupon.code},
        new_values={"is_active": False},
        ip_address=get_client_ip(request),
    )
    db.commit()
    db.refresh(coupon)
    return CouponResponse.model_validate(coupon)


@router.post("/validate", response_model=CouponValidateResponse)
def validate_coupon(
    payload: CouponValidateRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> CouponValidateResponse:
    if current_user.franchise_id is None:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Coupon validation requires an outlet context")

    product_ids = [line.product_id for line in payload.items]
    products = db.scalars(
        select(Product).options(selectinload(Product.prices)).where(Product.id.in_(product_ids))
    ).all()
    prod_map = {p.id: p for p in products}

    cart_lines = [
        (prod_map[line.product_id], _resolve_channel_price(prod_map[line.product_id], payload.order_source), line.quantity)
        for line in payload.items
        if line.product_id in prod_map
    ]

    coupon, discount, free_prod_name = evaluate_coupon_for_cart(
        db,
        code=payload.code,
        franchise_id=current_user.franchise_id,
        order_source=payload.order_source,
        customer_phone=payload.customer_phone,
        cart_lines=cart_lines,
        lock_coupon=False,
    )
    return CouponValidateResponse(
        valid=True,
        coupon_id=coupon.id,
        code=coupon.code,
        coupon_type=coupon.coupon_type,
        discount_amount=discount,
        free_product_id=coupon.free_product_id,
        free_product_name=free_prod_name,
        message=f"Coupon '{coupon.code}' applied: ₹{discount} OFF",
    )
