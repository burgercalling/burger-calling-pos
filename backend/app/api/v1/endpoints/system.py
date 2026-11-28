import json
import logging
from datetime import datetime
from typing import Literal
from zoneinfo import ZoneInfo

from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, Request, UploadFile, status
from fastapi.responses import FileResponse, Response
from sqlalchemy.orm import Session

from app.api.deps import require_roles
from app.core.config import settings
from app.db.session import get_db
from app.models.activity_log import ActivityLog
from app.models.user import User, UserRole
from app.schemas.auth import MessageResponse
from app.schemas.system import (
    AutoBackupConfig,
    AutoBackupConfigUpdate,
    BackupCreateRequest,
    BackupMetadata,
    BackupVerifyResponse,
    DataEraseRequest,
    DataEraseResponse,
    PaginatedBackupsResponse,
    RestorePreviewResponse,
    RestoreResultResponse,
)
from app.services.audit import get_client_ip
from app.services.backup_service import (
    build_snapshot_dict,
    create_backup_zip,
    delete_backup_file,
    execute_restore,
    execute_secure_erase,
    get_auto_backup_config,
    list_backups,
    preview_restore_payload,
    prune_expired_backups,
    run_auto_backup_if_due,
    save_auto_backup_config,
    verify_backup_file,
    _validate_backup_filename,
)

router = APIRouter(prefix="/system", tags=["System Backup & Restore"])
logger = logging.getLogger("burger_calling_pos.system")
IST = ZoneInfo("Asia/Kolkata")


@router.get("/backup")
def export_database_backup(
    request: Request,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(UserRole.SUPER_ADMIN)),
) -> Response:
    """Legacy JSON snapshot download endpoint (maintained for backward compatibility)."""
    try:
        snapshot, table_counts, _ = build_snapshot_dict(db, current_user.username)
        db.add(
            ActivityLog(
                franchise_id=None,
                user_id=current_user.id,
                event_type="DATABASE_BACKUP_EXPORTED",
                description=f"Exported full JSON snapshot ({sum(table_counts.values())} rows)",
                ip_address=get_client_ip(request),
                user_agent=request.headers.get("User-Agent"),
            )
        )
        db.commit()

        now_ist = datetime.now(IST)
        filename = f"burger-calling-pos-backup-{now_ist.strftime('%Y%m%d-%H%M')}.json"
        return Response(
            content=json.dumps(snapshot, indent=2),
            media_type="application/json",
            headers={"Content-Disposition": f'attachment; filename="{filename}"'},
        )
    except HTTPException:
        raise
    except Exception as exc:
        db.rollback()
        logger.exception("Export backup failed")
        raise HTTPException(status_code=status.HTTP_500_INTERNAL_SERVER_ERROR, detail=f"Backup failed: {exc}") from exc


@router.post("/restore", response_model=RestoreResultResponse)
async def restore_database_backup(
    request: Request,
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(UserRole.SUPER_ADMIN)),
) -> RestoreResultResponse:
    """Legacy direct restore endpoint (supports .zip and .json)."""
    raw = await file.read()
    return execute_restore(
        db=db,
        raw_bytes=raw,
        filename=file.filename or "backup.json",
        actor_user=current_user,
        client_ip=get_client_ip(request),
        user_agent=request.headers.get("User-Agent"),
    )


@router.get("/backups", response_model=PaginatedBackupsResponse)
def list_system_backups(
    search: str | None = Query(default=None, max_length=100),
    sort_by: Literal["created_at", "size_bytes", "filename"] = Query(default="created_at"),
    sort_dir: Literal["asc", "desc"] = Query(default="desc"),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
    db: Session = Depends(get_db),
    _: User = Depends(require_roles(UserRole.SUPER_ADMIN)),
) -> PaginatedBackupsResponse:
    run_auto_backup_if_due(db, force=False)
    return list_backups(search=search, sort_by=sort_by, sort_dir=sort_dir, page=page, page_size=page_size)


@router.post("/backups", response_model=BackupMetadata, status_code=status.HTTP_201_CREATED)
def create_system_backup(
    payload: BackupCreateRequest,
    request: Request,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(UserRole.SUPER_ADMIN)),
) -> BackupMetadata:
    try:
        meta = create_backup_zip(
            db=db,
            created_by=current_user.username,
            prefix="BurgerCalling_Backup",
            backup_type="manual",
            encryption_password=payload.encryption_password,
        )
        cfg = get_auto_backup_config()
        prune_expired_backups(cfg.retention_days)

        db.add(
            ActivityLog(
                franchise_id=None,
                user_id=current_user.id,
                event_type="DATABASE_BACKUP_CREATED",
                description=f"Created backup '{meta.filename}' ({meta.total_records} rows, {meta.size_bytes} bytes)",
                ip_address=get_client_ip(request),
                user_agent=request.headers.get("User-Agent"),
            )
        )
        db.commit()
        return meta
    except HTTPException:
        raise
    except Exception as exc:
        db.rollback()
        logger.exception("Create backup failed")
        raise HTTPException(status_code=status.HTTP_500_INTERNAL_SERVER_ERROR, detail=f"Backup failed: {exc}") from exc


@router.get("/backups/{filename}/download")
def download_system_backup(
    filename: str,
    request: Request,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(UserRole.SUPER_ADMIN)),
) -> FileResponse:
    target = _validate_backup_filename(filename)
    if not target.exists():
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Backup file not found")

    db.add(
        ActivityLog(
            franchise_id=None,
            user_id=current_user.id,
            event_type="DATABASE_BACKUP_DOWNLOADED",
            description=f"Downloaded backup '{filename}'",
            ip_address=get_client_ip(request),
            user_agent=request.headers.get("User-Agent"),
        )
    )
    db.commit()

    return FileResponse(
        path=str(target),
        media_type="application/zip",
        filename=filename,
    )


@router.post("/backups/{filename}/verify", response_model=BackupVerifyResponse)
def verify_system_backup(
    filename: str,
    encryption_password: str | None = Query(default=None),
    _: User = Depends(require_roles(UserRole.SUPER_ADMIN)),
) -> BackupVerifyResponse:
    return verify_backup_file(filename, encryption_password=encryption_password)


@router.delete("/backups/{filename}", response_model=MessageResponse)
def delete_system_backup(
    filename: str,
    request: Request,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(UserRole.SUPER_ADMIN)),
) -> MessageResponse:
    delete_backup_file(filename)
    db.add(
        ActivityLog(
            franchise_id=None,
            user_id=current_user.id,
            event_type="DATABASE_BACKUP_DELETED",
            description=f"Deleted backup '{filename}'",
            ip_address=get_client_ip(request),
            user_agent=request.headers.get("User-Agent"),
        )
    )
    db.commit()
    return MessageResponse(message=f"Deleted backup '{filename}'")


@router.get("/auto-backup", response_model=AutoBackupConfig)
def read_auto_backup_config(
    _: User = Depends(require_roles(UserRole.SUPER_ADMIN)),
) -> AutoBackupConfig:
    return get_auto_backup_config()


@router.put("/auto-backup", response_model=AutoBackupConfig)
def update_auto_backup_config(
    payload: AutoBackupConfigUpdate,
    request: Request,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(UserRole.SUPER_ADMIN)),
) -> AutoBackupConfig:
    existing = get_auto_backup_config()
    updated = AutoBackupConfig(
        schedule=payload.schedule,
        retention_days=payload.retention_days,
        last_run_at=existing.last_run_at,
        encrypt_by_default=payload.encrypt_by_default,
    )
    save_auto_backup_config(updated)
    removed = prune_expired_backups(updated.retention_days)

    db.add(
        ActivityLog(
            franchise_id=None,
            user_id=current_user.id,
            event_type="AUTO_BACKUP_CONFIGURED",
            description=f"Auto-backup set to {updated.schedule} (retention {updated.retention_days} days, pruned {removed})",
            ip_address=get_client_ip(request),
            user_agent=request.headers.get("User-Agent"),
        )
    )
    db.commit()
    return updated


@router.post("/auto-backup/run", response_model=BackupMetadata)
def trigger_auto_backup_now(
    db: Session = Depends(get_db),
    _: User = Depends(require_roles(UserRole.SUPER_ADMIN)),
) -> BackupMetadata:
    meta = run_auto_backup_if_due(db, force=True)
    if meta is None:
        raise HTTPException(status_code=500, detail="Auto-backup failed to run")
    return meta


@router.post("/restore/preview", response_model=RestorePreviewResponse)
async def preview_system_restore(
    file: UploadFile | None = File(default=None),
    backup_filename: str | None = Form(default=None),
    encryption_password: str | None = Form(default=None),
    _: User = Depends(require_roles(UserRole.SUPER_ADMIN)),
) -> RestorePreviewResponse:
    if file is not None:
        raw = await file.read()
        fname = file.filename or "upload.zip"
    elif backup_filename:
        target = _validate_backup_filename(backup_filename)
        if not target.exists():
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Backup file not found")
        raw = target.read_bytes()
        fname = backup_filename
    else:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Provide a backup file or backup_filename")

    return preview_restore_payload(raw, fname, encryption_password=encryption_password)


@router.post("/restore/execute", response_model=RestoreResultResponse)
async def execute_system_restore(
    request: Request,
    file: UploadFile | None = File(default=None),
    backup_filename: str | None = Form(default=None),
    encryption_password: str | None = Form(default=None),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(UserRole.SUPER_ADMIN)),
) -> RestoreResultResponse:
    if file is not None:
        raw = await file.read()
        fname = file.filename or "upload.zip"
    elif backup_filename:
        target = _validate_backup_filename(backup_filename)
        if not target.exists():
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Backup file not found")
        raw = target.read_bytes()
        fname = backup_filename
    else:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Provide a backup file or backup_filename")

    return execute_restore(
        db=db,
        raw_bytes=raw,
        filename=fname,
        actor_user=current_user,
        client_ip=get_client_ip(request),
        user_agent=request.headers.get("User-Agent"),
        encryption_password=encryption_password,
    )


@router.post("/erase", response_model=DataEraseResponse)
def secure_erase_system_data(
    payload: DataEraseRequest,
    request: Request,
    response: Response,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(UserRole.SUPER_ADMIN)),
) -> DataEraseResponse:
    result = execute_secure_erase(
        db=db,
        payload=payload,
        actor_user=current_user,
        client_ip=get_client_ip(request),
        user_agent=request.headers.get("User-Agent"),
    )
    if result.requires_relogin:
        response.delete_cookie(
            key=settings.COOKIE_NAME,
            domain=settings.COOKIE_DOMAIN,
            path="/",
        )
    return result
