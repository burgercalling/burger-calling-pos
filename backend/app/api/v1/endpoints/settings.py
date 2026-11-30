import re
import uuid
from datetime import datetime, timezone
from pathlib import Path
from uuid import UUID

from fastapi import APIRouter, Depends, File, HTTPException, Query, Request, UploadFile, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.deps import get_current_user, require_roles
from app.core.config import settings
from app.db.session import get_db
from app.models.activity_log import ActivityLog
from app.models.setting import Setting
from app.models.user import User, UserRole
from app.schemas.system import BrandingResponse, SettingResponse, SettingUpdate
from app.services.audit import get_client_ip, record_audit_log
from app.storage.file_utils import ensure_upload_directories
from app.storage.image_validator import has_valid_magic_bytes
from app.storage.upload_service import LocalStorageService, get_upload_service

router = APIRouter(prefix="/settings", tags=["Settings"])

MAX_LOGO_BYTES = 5 * 1024 * 1024  # 5 MB
ALLOWED_LOGO_EXTS = {"png", "jpg", "jpeg", "svg", "webp"}


def _setting_snapshot(s: Setting) -> dict:
    return {
        "brand_name": s.brand_name,
        "logo_url": s.logo_url,
        "logo_filename": s.logo_filename,
        "print_logo_on_receipt": s.print_logo_on_receipt,
        "receipt_footer": s.receipt_footer,
        "tax_enabled": s.tax_enabled,
        "tax_label": s.tax_label,
        "tax_rate": str(s.tax_rate),
        "gstin": s.gstin,
        "currency_code": s.currency_code,
        "currency_symbol": s.currency_symbol,
        "date_format": s.date_format,
        "timezone": s.timezone,
        "printer_width_mode": s.printer_width_mode.value,
        "default_kot_enabled": s.default_kot_enabled,
    }


def _validate_and_save_logo(raw: bytes, original_name: str) -> tuple[str, str]:
    if len(raw) == 0:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Uploaded logo file is empty")
    if len(raw) > MAX_LOGO_BYTES:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Logo exceeds maximum 5 MB size limit")

    ext = Path(original_name).suffix.lower().lstrip(".")
    if ext not in ALLOWED_LOGO_EXTS:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Unsupported logo format. Allowed: PNG, JPG, JPEG, SVG, WEBP",
        )

    if ext == "svg":
        text = raw.decode("utf-8", errors="ignore").lower()
        if "<svg" not in text:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid or corrupted SVG file")
        if re.search(r"<\s*script|on\w+\s*=|javascript:", text):
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Unsafe SVG content rejected")
    else:
        if not has_valid_magic_bytes(raw, ext):
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Corrupted or invalid image file")

    upload_root = ensure_upload_directories()
    logos_dir = upload_root / "logos"
    logos_dir.mkdir(parents=True, exist_ok=True)
    stored_name = f"brand_logo_{uuid.uuid4().hex[:12]}.{ext}"
    (logos_dir / stored_name).write_bytes(raw)
    return f"/uploads/logos/{stored_name}", original_name


@router.get("/branding", response_model=BrandingResponse)
def get_public_branding(db: Session = Depends(get_db)) -> BrandingResponse:
    """Public read-only branding endpoint for Login, Sidebar, POS, Reports, and future apps."""
    setting = db.scalar(select(Setting).where(Setting.franchise_id.is_(None)).limit(1))
    if setting is None:
        return BrandingResponse(brand_name="Burger Calling", logo_url=None, print_logo_on_receipt=True)
    return BrandingResponse(
        brand_name=setting.brand_name,
        logo_url=setting.logo_url,
        logo_filename=setting.logo_filename,
        logo_uploaded_at=setting.logo_uploaded_at,
        logo_updated_by=setting.logo_updated_by,
        print_logo_on_receipt=setting.print_logo_on_receipt,
    )


@router.post("/logo", response_model=SettingResponse)
async def upload_business_logo(
    request: Request,
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(UserRole.SUPER_ADMIN)),
    storage: LocalStorageService = Depends(get_upload_service),
) -> SettingResponse:
    setting = db.scalar(select(Setting).where(Setting.franchise_id.is_(None)).limit(1))
    if setting is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Global settings not found")

    raw = await file.read()
    new_url, orig_name = _validate_and_save_logo(raw, file.filename or "logo.png")
    old_logo = setting.logo_url

    setting.logo_url = new_url
    setting.logo_filename = orig_name[:255]
    setting.logo_uploaded_at = datetime.now(timezone.utc)
    setting.logo_updated_by = current_user.full_name

    if old_logo and old_logo.startswith("/uploads/") and old_logo != new_url:
        storage.delete_image(old_logo)

    client_ip = get_client_ip(request)
    record_audit_log(
        db,
        actor_user_id=current_user.id,
        franchise_id=None,
        action="LOGO_UPDATED",
        entity_type="global_settings",
        entity_id=setting.id,
        old_values={"logo_url": old_logo},
        new_values={"logo_url": new_url, "logo_filename": orig_name},
        ip_address=client_ip,
    )
    db.add(
        ActivityLog(
            franchise_id=None,
            user_id=current_user.id,
            event_type="BRAND_LOGO_UPDATED",
            description=f"Updated business logo ({orig_name})",
            ip_address=client_ip,
            user_agent=request.headers.get("User-Agent"),
        )
    )
    db.commit()
    db.refresh(setting)
    return SettingResponse.model_validate(setting)


@router.delete("/logo", response_model=SettingResponse)
def delete_business_logo(
    request: Request,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(UserRole.SUPER_ADMIN)),
    storage: LocalStorageService = Depends(get_upload_service),
) -> SettingResponse:
    setting = db.scalar(select(Setting).where(Setting.franchise_id.is_(None)).limit(1))
    if setting is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Global settings not found")

    old_logo = setting.logo_url
    if old_logo and old_logo.startswith("/uploads/"):
        storage.delete_image(old_logo)

    setting.logo_url = None
    setting.logo_filename = None
    setting.logo_uploaded_at = None
    setting.logo_updated_by = current_user.full_name

    client_ip = get_client_ip(request)
    record_audit_log(
        db,
        actor_user_id=current_user.id,
        franchise_id=None,
        action="LOGO_DELETED",
        entity_type="global_settings",
        entity_id=setting.id,
        old_values={"logo_url": old_logo},
        new_values={"logo_url": None},
        ip_address=client_ip,
    )
    db.add(
        ActivityLog(
            franchise_id=None,
            user_id=current_user.id,
            event_type="BRAND_LOGO_DELETED",
            description="Removed business logo",
            ip_address=client_ip,
            user_agent=request.headers.get("User-Agent"),
        )
    )
    db.commit()
    db.refresh(setting)
    return SettingResponse.model_validate(setting)


@router.get("/global", response_model=SettingResponse)
def get_global_settings(
    db: Session = Depends(get_db),
    _: User = Depends(require_roles(UserRole.SUPER_ADMIN)),
) -> SettingResponse:
    setting = db.scalar(select(Setting).where(Setting.franchise_id.is_(None)).limit(1))
    if setting is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Global settings not found")
    return SettingResponse.model_validate(setting)


@router.patch("/global", response_model=SettingResponse)
def update_global_settings(
    payload: SettingUpdate,
    request: Request,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(UserRole.SUPER_ADMIN)),
    storage: LocalStorageService = Depends(get_upload_service),
) -> SettingResponse:
    setting = db.scalar(select(Setting).where(Setting.franchise_id.is_(None)).limit(1))
    if setting is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Global settings not found")

    old_values = _setting_snapshot(setting)
    old_logo = setting.logo_url
    update_data = payload.model_dump(exclude_unset=True)

    for field, value in update_data.items():
        setattr(setting, field, value)

    if "logo_url" in update_data and old_logo and old_logo.startswith("/uploads/") and old_logo != setting.logo_url:
        storage.delete_image(old_logo)

    client_ip = get_client_ip(request)
    record_audit_log(
        db, actor_user_id=current_user.id, franchise_id=None, action="SETTINGS_CHANGE",
        entity_type="global_settings", entity_id=setting.id,
        old_values=old_values, new_values=_setting_snapshot(setting), ip_address=client_ip,
    )
    db.add(ActivityLog(
        franchise_id=None, user_id=current_user.id, event_type="SETTINGS_CHANGE",
        description="Updated Global POS Settings", ip_address=client_ip, user_agent=request.headers.get("User-Agent"),
    ))
    db.commit()
    db.refresh(setting)
    return SettingResponse.model_validate(setting)


@router.get("/outlet", response_model=SettingResponse)
def get_outlet_settings(
    franchise_id: UUID | None = Query(default=None),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> SettingResponse:
    target_franchise_id = franchise_id if current_user.role == UserRole.SUPER_ADMIN else current_user.franchise_id
    if target_franchise_id is None:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="franchise_id is required")
    setting = db.scalar(select(Setting).where(Setting.franchise_id == target_franchise_id).limit(1))
    if setting is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Outlet settings not found")
    return SettingResponse.model_validate(setting)


@router.patch("/outlet", response_model=SettingResponse)
def update_outlet_settings(
    payload: SettingUpdate,
    request: Request,
    franchise_id: UUID | None = Query(default=None),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
    storage: LocalStorageService = Depends(get_upload_service),
) -> SettingResponse:
    if current_user.role == UserRole.SUPER_ADMIN:
        target_franchise_id = franchise_id
    elif current_user.role == UserRole.FRANCHISE_OWNER and "settings:manage_outlet" in (current_user.permissions or []):
        target_franchise_id = current_user.franchise_id
    else:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Missing permission: settings:manage_outlet")

    if target_franchise_id is None:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="franchise_id is required")

    setting = db.scalar(select(Setting).where(Setting.franchise_id == target_franchise_id).limit(1))
    if setting is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Outlet settings not found")

    old_values = _setting_snapshot(setting)
    old_logo = setting.logo_url
    update_data = payload.model_dump(exclude_unset=True)

    for field, value in update_data.items():
        setattr(setting, field, value)

    if "logo_url" in update_data and old_logo and old_logo.startswith("/uploads/") and old_logo != setting.logo_url:
        storage.delete_image(old_logo)

    client_ip = get_client_ip(request)
    record_audit_log(
        db, actor_user_id=current_user.id, franchise_id=target_franchise_id, action="SETTINGS_CHANGE",
        entity_type="outlet_settings", entity_id=setting.id,
        old_values=old_values, new_values=_setting_snapshot(setting), ip_address=client_ip,
    )
    db.add(ActivityLog(
        franchise_id=target_franchise_id, user_id=current_user.id, event_type="SETTINGS_CHANGE",
        description="Updated outlet receipt & printer settings", ip_address=client_ip, user_agent=request.headers.get("User-Agent"),
    ))
    db.commit()
    db.refresh(setting)
    return SettingResponse.model_validate(setting)
