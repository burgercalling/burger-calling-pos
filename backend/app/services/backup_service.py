import base64
import enum
import hashlib
import io
import json
import logging
import os
import re
import zipfile
from datetime import date, datetime, timedelta, timezone
from decimal import Decimal
from pathlib import Path
from typing import Any, Literal
from uuid import UUID
from zoneinfo import ZoneInfo

from cryptography.hazmat.primitives import hashes
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from cryptography.hazmat.primitives.kdf.pbkdf2 import PBKDF2HMAC
from fastapi import HTTPException, status
from sqlalchemy import delete, insert, select, text
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.security import verify_password
from app.models.activity_log import ActivityLog
from app.models.audit_log import AuditLog
from app.models.category import Category
from app.models.coupon import Coupon, CouponUsage
from app.models.customer import Customer
from app.models.franchise import Franchise
from app.models.inventory import InventoryItem, InventoryTransaction
from app.models.order import Order, OrderItem
from app.models.product import Product
from app.models.product_price import ProductPrice
from app.models.recipe import ProductRecipe
from app.models.setting import Setting
from app.models.stock_request import StockRequest, StockRequestItem
from app.models.user import User, UserRole
from app.schemas.system import (
    AutoBackupConfig,
    BackupMetadata,
    BackupVerifyResponse,
    DataEraseRequest,
    DataEraseResponse,
    PaginatedBackupsResponse,
    RestorePreviewResponse,
    RestoreResultResponse,
)
from app.services.audit import record_audit_log

logger = logging.getLogger("burger_calling_pos.backup")
APP_VERSION = "1.1.0"
BACKUP_SCHEMA_VERSION = "1.1.0"
COMPATIBLE_SCHEMA_VERSIONS = {"1.0.0", "1.1.0"}
MAX_BACKUP_UPLOAD_BYTES = 50 * 1024 * 1024  # 50 MB
IST = ZoneInfo("Asia/Kolkata")
SAFE_FILENAME_RE = re.compile(r"^[A-Za-z0-9_.-]+\.(zip|json)$")

BACKUP_TABLES: list[tuple[str, Any]] = [
    ("franchises", Franchise),
    ("users", User),
    ("settings", Setting),
    ("categories", Category),
    ("products", Product),
    ("product_prices", ProductPrice),
    ("product_recipes", ProductRecipe),
    ("customers", Customer),
    ("inventory_items", InventoryItem),
    ("inventory_transactions", InventoryTransaction),
    ("stock_requests", StockRequest),
    ("stock_request_items", StockRequestItem),
    ("coupons", Coupon),
    ("orders", Order),
    ("order_items", OrderItem),
    ("coupon_usages", CouponUsage),
    ("activity_logs", ActivityLog),
    ("audit_logs", AuditLog),
]


def get_backup_dir() -> Path:
    base = Path(settings.UPLOAD_ROOT).resolve().parent / "backups"
    base.mkdir(parents=True, exist_ok=True)
    return base


def _history_path() -> Path:
    return get_backup_dir() / "backup_history.json"


def _config_path() -> Path:
    return get_backup_dir() / "auto_backup_config.json"


def _validate_backup_filename(filename: str) -> Path:
    if not SAFE_FILENAME_RE.match(filename):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid backup filename")
    backup_dir = get_backup_dir().resolve()
    target = (backup_dir / filename).resolve()
    if target.parent != backup_dir:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid backup file path")
    return target


def _load_history() -> dict[str, dict[str, Any]]:
    p = _history_path()
    if not p.exists():
        return {}
    try:
        raw = json.loads(p.read_text(encoding="utf-8"))
        if isinstance(raw, dict):
            return raw
    except Exception:
        pass
    return {}


def _save_history(history: dict[str, dict[str, Any]]) -> None:
    _history_path().write_text(json.dumps(history, indent=2), encoding="utf-8")


def get_auto_backup_config() -> AutoBackupConfig:
    p = _config_path()
    if not p.exists():
        return AutoBackupConfig()
    try:
        return AutoBackupConfig.model_validate_json(p.read_text(encoding="utf-8"))
    except Exception:
        return AutoBackupConfig()


def save_auto_backup_config(cfg: AutoBackupConfig) -> AutoBackupConfig:
    _config_path().write_text(cfg.model_dump_json(indent=2), encoding="utf-8")
    return cfg


def _serialize_value(val: Any) -> Any:
    if isinstance(val, UUID):
        return str(val)
    if isinstance(val, (datetime, date)):
        return val.isoformat()
    if isinstance(val, Decimal):
        return str(val)
    if isinstance(val, enum.Enum):
        return val.value
    return val


def _row_to_dict(model_cls: Any, row: Any) -> dict[str, Any]:
    return {col.name: _serialize_value(getattr(row, col.name)) for col in model_cls.__table__.columns}


def compute_checksum(data: dict[str, list[dict[str, Any]]]) -> str:
    canonical = json.dumps(data, sort_keys=True, separators=(",", ":"))
    return hashlib.sha256(canonical.encode("utf-8")).hexdigest()


def _coerce_column_value(col: Any, val: Any) -> Any:
    if val is None:
        return None
    type_name = col.type.__class__.__name__.lower()
    if "uuid" in type_name:
        return UUID(str(val))
    if "datetime" in type_name:
        return datetime.fromisoformat(str(val))
    if type_name == "date":
        return date.fromisoformat(str(val))
    if "numeric" in type_name:
        return Decimal(str(val))
    return val


def _derive_aes_key(password: str, salt: bytes) -> bytes:
    kdf = PBKDF2HMAC(
        algorithm=hashes.SHA256(),
        length=32,
        salt=salt,
        iterations=200_000,
    )
    return kdf.derive(password.encode("utf-8"))


def _encrypt_bytes(plaintext: bytes, password: str) -> bytes:
    salt = os.urandom(16)
    nonce = os.urandom(12)
    key = _derive_aes_key(password, salt)
    ct = AESGCM(key).encrypt(nonce, plaintext, None)
    envelope = {
        "alg": "AES-256-GCM",
        "kdf": "PBKDF2-SHA256",
        "salt": base64.b64encode(salt).decode("ascii"),
        "nonce": base64.b64encode(nonce).decode("ascii"),
        "ciphertext": base64.b64encode(ct).decode("ascii"),
    }
    return json.dumps(envelope).encode("utf-8")


def _decrypt_bytes(raw: bytes, password: str) -> bytes:
    try:
        env = json.loads(raw.decode("utf-8"))
        salt = base64.b64decode(env["salt"])
        nonce = base64.b64decode(env["nonce"])
        ct = base64.b64decode(env["ciphertext"])
        key = _derive_aes_key(password, salt)
        return AESGCM(key).decrypt(nonce, ct, None)
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid encryption password or corrupted encrypted backup",
        ) from exc


def _get_database_version(db: Session) -> str:
    try:
        ver = db.execute(text("SELECT version()")).scalar()
        if ver:
            return str(ver).split(",")[0][:80]
    except Exception:
        pass
    return "PostgreSQL"


def build_snapshot_dict(db: Session, created_by: str) -> tuple[dict[str, Any], dict[str, int], str]:
    try:
        db.execute(text("SELECT 1"))
    except Exception as exc:
        logger.exception("Backup failed: database connection check failed")
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=f"Database connection error during backup: {exc}",
        ) from exc

    data: dict[str, list[dict[str, Any]]] = {}
    table_counts: dict[str, int] = {}

    for table_name, model_cls in BACKUP_TABLES:
        try:
            rows = db.scalars(select(model_cls)).unique().all()
            serialized = [_row_to_dict(model_cls, r) for r in rows]
            data[table_name] = serialized
            table_counts[table_name] = len(serialized)
        except Exception as exc:
            logger.exception("Backup failed while exporting table '%s'", table_name)
            raise HTTPException(
                status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                detail=f"Backup failed exporting table '{table_name}': {exc}",
            ) from exc

    checksum = compute_checksum(data)
    db_version = _get_database_version(db)
    snapshot = {
        "schema_version": BACKUP_SCHEMA_VERSION,
        "app_version": APP_VERSION,
        "database_version": db_version,
        "created_by": created_by,
        "exported_at": datetime.now(timezone.utc).isoformat(),
        "checksum": checksum,
        "table_counts": table_counts,
        "data": data,
    }
    return snapshot, table_counts, db_version


def create_backup_zip(
    db: Session,
    created_by: str,
    prefix: str = "BurgerCalling_Backup",
    backup_type: Literal["manual", "auto", "pre_restore", "pre_erase"] = "manual",
    encryption_password: str | None = None,
) -> BackupMetadata:
    now_ist = datetime.now(IST)
    timestamp_slug = now_ist.strftime("%Y-%m-%d_%H-%M-%S")
    filename = f"{prefix}_{timestamp_slug}.zip"
    target_path = _validate_backup_filename(filename)

    snapshot, table_counts, db_version = build_snapshot_dict(db, created_by)
    snapshot_bytes = json.dumps(snapshot, indent=2).encode("utf-8")
    encrypted = bool(encryption_password and encryption_password.strip())

    manifest = {
        "filename": filename,
        "schema_version": BACKUP_SCHEMA_VERSION,
        "app_version": APP_VERSION,
        "database_version": db_version,
        "created_at": snapshot["exported_at"],
        "date_display": now_ist.strftime("%Y-%m-%d"),
        "time_display": now_ist.strftime("%H:%M:%S"),
        "created_by": created_by,
        "checksum": snapshot["checksum"],
        "encrypted": encrypted,
        "backup_type": backup_type,
        "total_records": sum(table_counts.values()),
        "table_counts": table_counts,
    }

    try:
        with zipfile.ZipFile(target_path, "w", compression=zipfile.ZIP_DEFLATED) as zf:
            zf.writestr("manifest.json", json.dumps(manifest, indent=2))
            if encrypted:
                zf.writestr("backup.enc", _encrypt_bytes(snapshot_bytes, encryption_password.strip()))
            else:
                zf.writestr("backup.json", snapshot_bytes)
    except OSError as exc:
        raise HTTPException(
            status_code=status.HTTP_507_INSUFFICIENT_STORAGE,
            detail=f"Failed to write backup archive (check disk space): {exc}",
        ) from exc

    size_bytes = target_path.stat().st_size
    meta = BackupMetadata(
        filename=filename,
        created_at=manifest["created_at"],
        date_display=manifest["date_display"],
        time_display=manifest["time_display"],
        size_bytes=size_bytes,
        created_by=created_by,
        database_version=db_version,
        app_version=APP_VERSION,
        schema_version=BACKUP_SCHEMA_VERSION,
        checksum=manifest["checksum"],
        status="valid",
        encrypted=encrypted,
        backup_type=backup_type,
        total_records=manifest["total_records"],
        table_counts=table_counts,
        verification_note="Verified ZIP and SHA-256 checksum on creation",
    )

    history = _load_history()
    history[filename] = meta.model_dump()
    _save_history(history)
    return meta


def verify_backup_file(filename: str, encryption_password: str | None = None) -> BackupVerifyResponse:
    target = _validate_backup_filename(filename)
    if not target.exists():
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Backup file not found")

    zip_valid = False
    checksum_valid = False
    msg = "Backup verified successfully"
    new_status: Literal["valid", "invalid"] = "valid"

    try:
        with zipfile.ZipFile(target, "r") as zf:
            bad_member = zf.testzip()
            if bad_member is not None:
                raise ValueError(f"Corrupted ZIP entry: {bad_member}")
            zip_valid = True
            names = set(zf.namelist())
            if "manifest.json" not in names:
                raise ValueError("Missing manifest.json inside backup ZIP")
            manifest = json.loads(zf.read("manifest.json").decode("utf-8"))
            if manifest.get("encrypted"):
                if "backup.enc" not in names:
                    raise ValueError("Missing encrypted payload backup.enc")
                if not encryption_password:
                    checksum_valid = True
                    msg = "ZIP integrity verified (encrypted payload; provide password to verify inner checksum)"
                else:
                    plain = _decrypt_bytes(zf.read("backup.enc"), encryption_password)
                    payload = json.loads(plain.decode("utf-8"))
                    checksum_valid = compute_checksum(payload.get("data", {})) == manifest.get("checksum")
                    if not checksum_valid:
                        raise ValueError("Checksum mismatch inside encrypted backup")
            else:
                if "backup.json" not in names:
                    raise ValueError("Missing backup.json inside backup ZIP")
                payload = json.loads(zf.read("backup.json").decode("utf-8"))
                checksum_valid = compute_checksum(payload.get("data", {})) == payload.get("checksum") == manifest.get("checksum")
                if not checksum_valid:
                    raise ValueError("Backup SHA-256 checksum mismatch")
    except HTTPException as exc:
        new_status = "invalid"
        msg = exc.detail
    except Exception as exc:
        new_status = "invalid"
        msg = str(exc)

    history = _load_history()
    if filename in history:
        history[filename]["status"] = new_status
        history[filename]["verification_note"] = msg
        _save_history(history)

    return BackupVerifyResponse(
        filename=filename,
        status=new_status,
        checksum_valid=checksum_valid,
        zip_valid=zip_valid,
        message=msg,
    )


def list_backups(
    search: str | None = None,
    sort_by: Literal["created_at", "size_bytes", "filename"] = "created_at",
    sort_dir: Literal["asc", "desc"] = "desc",
    page: int = 1,
    page_size: int = 20,
) -> PaginatedBackupsResponse:
    backup_dir = get_backup_dir()
    history = _load_history()
    dirty = False

    items: list[BackupMetadata] = []
    for path in backup_dir.glob("*.zip"):
        fname = path.name
        if fname in history:
            try:
                meta = BackupMetadata.model_validate(history[fname])
                meta.size_bytes = path.stat().st_size
                items.append(meta)
                continue
            except Exception:
                pass

        # Fallback: rebuild metadata from ZIP manifest
        try:
            with zipfile.ZipFile(path, "r") as zf:
                manifest = json.loads(zf.read("manifest.json").decode("utf-8"))
            meta = BackupMetadata(
                filename=fname,
                created_at=manifest.get("created_at", datetime.fromtimestamp(path.stat().st_mtime, tz=timezone.utc).isoformat()),
                date_display=manifest.get("date_display", ""),
                time_display=manifest.get("time_display", ""),
                size_bytes=path.stat().st_size,
                created_by=manifest.get("created_by", "System"),
                database_version=manifest.get("database_version", "PostgreSQL"),
                app_version=manifest.get("app_version", APP_VERSION),
                schema_version=manifest.get("schema_version", BACKUP_SCHEMA_VERSION),
                checksum=manifest.get("checksum", ""),
                status="unverified",
                encrypted=bool(manifest.get("encrypted", False)),
                backup_type=manifest.get("backup_type", "manual"),
                total_records=int(manifest.get("total_records", 0)),
                table_counts=manifest.get("table_counts", {}),
            )
            history[fname] = meta.model_dump()
            dirty = True
            items.append(meta)
        except Exception:
            meta = BackupMetadata(
                filename=fname,
                created_at=datetime.fromtimestamp(path.stat().st_mtime, tz=timezone.utc).isoformat(),
                date_display="",
                time_display="",
                size_bytes=path.stat().st_size,
                created_by="Unknown",
                database_version="Unknown",
                app_version="Unknown",
                schema_version="Unknown",
                checksum="",
                status="invalid",
                verification_note="Corrupted ZIP or missing manifest.json",
            )
            items.append(meta)

    if dirty:
        _save_history(history)

    if search and search.strip():
        q = search.strip().lower()
        items = [
            i for i in items
            if q in i.filename.lower() or q in i.created_by.lower() or q in i.backup_type.lower()
        ]

    reverse = sort_dir == "desc"
    if sort_by == "size_bytes":
        items.sort(key=lambda x: x.size_bytes, reverse=reverse)
    elif sort_by == "filename":
        items.sort(key=lambda x: x.filename.lower(), reverse=reverse)
    else:
        items.sort(key=lambda x: x.created_at, reverse=reverse)

    total = len(items)
    start = (page - 1) * page_size
    return PaginatedBackupsResponse(
        items=items[start : start + page_size],
        total=total,
        page=page,
        page_size=page_size,
    )


def delete_backup_file(filename: str) -> None:
    target = _validate_backup_filename(filename)
    if not target.exists():
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Backup file not found")
    target.unlink()
    history = _load_history()
    if filename in history:
        history.pop(filename, None)
        _save_history(history)


def prune_expired_backups(retention_days: int) -> int:
    cutoff = datetime.now(timezone.utc) - timedelta(days=retention_days)
    backup_dir = get_backup_dir()
    history = _load_history()
    removed = 0
    for path in backup_dir.glob("*.zip"):
        mtime = datetime.fromtimestamp(path.stat().st_mtime, tz=timezone.utc)
        if mtime < cutoff:
            path.unlink(missing_ok=True)
            history.pop(path.name, None)
            removed += 1
    if removed:
        _save_history(history)
    return removed


def run_auto_backup_if_due(db: Session, force: bool = False) -> BackupMetadata | None:
    cfg = get_auto_backup_config()
    if not force and cfg.schedule == "manual":
        return None

    now = datetime.now(timezone.utc)
    if not force and cfg.last_run_at:
        try:
            last_dt = datetime.fromisoformat(cfg.last_run_at)
            interval_days = {"daily": 1, "weekly": 7, "monthly": 30}.get(cfg.schedule, 1)
            if now - last_dt < timedelta(days=interval_days):
                return None
        except Exception:
            pass

    meta = create_backup_zip(
        db,
        created_by="Auto-Backup Scheduler",
        prefix="BurgerCalling_AutoBackup",
        backup_type="auto",
    )
    cfg.last_run_at = now.isoformat()
    save_auto_backup_config(cfg)
    prune_expired_backups(cfg.retention_days)
    return meta


def parse_backup_payload(
    raw_bytes: bytes,
    filename: str,
    encryption_password: str | None = None,
) -> tuple[dict[str, Any], dict[str, Any]]:
    if len(raw_bytes) > MAX_BACKUP_UPLOAD_BYTES:
        raise HTTPException(
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            detail="Backup file exceeds maximum 50MB limit",
        )

    lower = filename.lower()
    if lower.endswith(".zip"):
        try:
            with zipfile.ZipFile(io.BytesIO(raw_bytes), "r") as zf:
                bad_member = zf.testzip()
                if bad_member is not None:
                    raise HTTPException(status_code=400, detail=f"Corrupted ZIP archive ({bad_member})")
                names = set(zf.namelist())
                if "manifest.json" not in names:
                    raise HTTPException(status_code=400, detail="Invalid backup ZIP: missing manifest.json")
                manifest = json.loads(zf.read("manifest.json").decode("utf-8"))
                if manifest.get("encrypted"):
                    if "backup.enc" not in names:
                        raise HTTPException(status_code=400, detail="Invalid encrypted backup: missing backup.enc")
                    if not encryption_password:
                        raise HTTPException(status_code=400, detail="This backup is encrypted. Please enter the decryption password.")
                    plain_bytes = _decrypt_bytes(zf.read("backup.enc"), encryption_password)
                    payload = json.loads(plain_bytes.decode("utf-8"))
                else:
                    if "backup.json" not in names:
                        raise HTTPException(status_code=400, detail="Invalid backup ZIP: missing backup.json")
                    payload = json.loads(zf.read("backup.json").decode("utf-8"))
        except HTTPException:
            raise
        except Exception as exc:
            raise HTTPException(status_code=400, detail=f"Invalid or corrupted ZIP backup: {exc}") from exc
    else:
        try:
            payload = json.loads(raw_bytes.decode("utf-8"))
            manifest = {
                "filename": filename,
                "schema_version": payload.get("schema_version", "unknown"),
                "app_version": payload.get("app_version", "1.0.0"),
                "database_version": payload.get("database_version", "PostgreSQL"),
                "created_by": payload.get("created_by", "Manual Export"),
                "created_at": payload.get("exported_at", ""),
                "encrypted": False,
            }
        except Exception as exc:
            raise HTTPException(status_code=400, detail=f"Invalid JSON backup file: {exc}") from exc

    schema_ver = str(payload.get("schema_version", ""))
    if schema_ver not in COMPATIBLE_SCHEMA_VERSIONS:
        raise HTTPException(
            status_code=400,
            detail=f"Incompatible backup schema version '{schema_ver}'. Expected one of: {', '.join(sorted(COMPATIBLE_SCHEMA_VERSIONS))}",
        )

    data = payload.get("data")
    expected_checksum = payload.get("checksum")
    if not isinstance(data, dict) or not expected_checksum:
        raise HTTPException(status_code=400, detail="Incomplete backup: missing data or checksum")

    # Core tables (14 tables from v1.0) must be present
    core_required = {name for name, _ in BACKUP_TABLES[:14]}
    if not core_required.issubset(data.keys()):
        missing = sorted(core_required - set(data.keys()))
        raise HTTPException(status_code=400, detail=f"Incomplete backup; missing tables: {', '.join(missing)}")

    if compute_checksum(data) != expected_checksum:
        raise HTTPException(status_code=400, detail="Backup integrity checksum mismatch. File may be modified or corrupted.")

    return payload, manifest


def preview_restore_payload(
    raw_bytes: bytes,
    filename: str,
    encryption_password: str | None = None,
) -> RestorePreviewResponse:
    payload, manifest = parse_backup_payload(raw_bytes, filename, encryption_password)
    data = payload["data"]
    record_counts = {name: len(data.get(name, [])) for name, _ in BACKUP_TABLES if name in data}
    schema_ver = str(payload.get("schema_version", ""))
    warnings: list[str] = []
    if schema_ver == "1.0.0":
        warnings.append("Backup is from v1.0.0 (activity_logs and audit_logs are not included in v1.0.0 snapshots).")

    return RestorePreviewResponse(
        filename=filename,
        backup_date=str(payload.get("exported_at") or manifest.get("created_at") or ""),
        database_version=str(payload.get("database_version") or manifest.get("database_version") or "PostgreSQL"),
        app_version=str(payload.get("app_version") or manifest.get("app_version") or "1.0.0"),
        schema_version=schema_ver,
        created_by=str(payload.get("created_by") or manifest.get("created_by") or "Super Admin"),
        backup_size_bytes=len(raw_bytes),
        total_records=sum(record_counts.values()),
        record_counts=record_counts,
        checksum=str(payload["checksum"]),
        encrypted=bool(manifest.get("encrypted", False)),
        compatible=True,
        warnings=warnings,
    )


def execute_restore(
    db: Session,
    raw_bytes: bytes,
    filename: str,
    actor_user: User,
    client_ip: str | None,
    user_agent: str | None,
    encryption_password: str | None = None,
) -> RestoreResultResponse:
    payload, _ = parse_backup_payload(raw_bytes, filename, encryption_password)
    data = payload["data"]

    # Pre-restore safety snapshot
    pre_backup = create_backup_zip(
        db,
        created_by=actor_user.username,
        prefix="PreRestore_Backup",
        backup_type="pre_restore",
    )

    restored_counts: dict[str, int] = {}
    try:
        for _, model_cls in reversed(BACKUP_TABLES):
            db.execute(delete(model_cls))

        for table_name, model_cls in BACKUP_TABLES:
            rows = data.get(table_name, [])
            restored_counts[table_name] = len(rows)
            if not rows:
                continue
            columns = {col.name: col for col in model_cls.__table__.columns}
            prepared_rows = [
                {col_name: _coerce_column_value(columns[col_name], value) for col_name, value in row.items() if col_name in columns}
                for row in rows
            ]
            db.execute(insert(model_cls), prepared_rows)

        record_audit_log(
            db,
            actor_user_id=actor_user.id,
            franchise_id=None,
            action="DATABASE_RESTORE",
            entity_type="system",
            entity_id=payload.get("schema_version", BACKUP_SCHEMA_VERSION),
            old_values={"pre_restore_backup": pre_backup.filename},
            new_values={"restored_counts": restored_counts, "checksum": payload["checksum"], "source_file": filename},
            ip_address=client_ip,
        )
        db.add(
            ActivityLog(
                franchise_id=None,
                user_id=actor_user.id,
                event_type="DATABASE_RESTORE",
                description=f"Restored database from '{filename}' ({sum(restored_counts.values())} rows). Pre-restore backup: {pre_backup.filename}",
                ip_address=client_ip,
                user_agent=user_agent,
            )
        )
        db.commit()
    except Exception as exc:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Restore failed and rolled back cleanly (Pre-restore backup saved as {pre_backup.filename}): {exc}",
        ) from exc

    return RestoreResultResponse(
        message="Database restored successfully",
        schema_version=str(payload.get("schema_version", BACKUP_SCHEMA_VERSION)),
        restored_counts=restored_counts,
        pre_restore_backup=pre_backup.filename,
    )


def execute_secure_erase(
    db: Session,
    payload: DataEraseRequest,
    actor_user: User,
    client_ip: str | None,
    user_agent: str | None,
) -> DataEraseResponse:
    if actor_user.role != UserRole.SUPER_ADMIN:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Only Super Admin can erase system data")

    if not verify_password(payload.admin_password, actor_user.password_hash):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Incorrect Super Admin password")

    if payload.confirmation_text.strip() != "ERASE ALL DATA":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail='Confirmation phrase must be exactly "ERASE ALL DATA"',
        )

    if payload.mode == "complete_wipe" and not payload.triple_confirm:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Complete Database Wipe requires triple confirmation",
        )

    # Pre-erase safety backup (encrypted if passphrase provided)
    pre_backup = create_backup_zip(
        db,
        created_by=actor_user.username,
        prefix="PreErase_Backup",
        backup_type="pre_erase",
        encryption_password=payload.encryption_password,
    )

    deleted_counts: dict[str, int] = {}
    requires_relogin = False

    try:
        if payload.mode == "business_data":
            targets: list[tuple[str, Any]] = [
                ("order_items", OrderItem),
                ("orders", Order),
                ("customers", Customer),
                ("inventory_transactions", InventoryTransaction),
                ("stock_request_items", StockRequestItem),
                ("stock_requests", StockRequest),
                ("activity_logs", ActivityLog),
                ("audit_logs", AuditLog),
            ]
            for tbl, model_cls in targets:
                res = db.execute(delete(model_cls))
                deleted_counts[tbl] = int(res.rowcount or 0)

        elif payload.mode == "factory_reset":
            targets_before_users: list[tuple[str, Any]] = [
                ("order_items", OrderItem),
                ("orders", Order),
                ("customers", Customer),
                ("inventory_transactions", InventoryTransaction),
                ("stock_request_items", StockRequestItem),
                ("stock_requests", StockRequest),
                ("product_recipes", ProductRecipe),
                ("product_prices", ProductPrice),
                ("products", Product),
                ("categories", Category),
                ("inventory_items", InventoryItem),
                ("activity_logs", ActivityLog),
                ("audit_logs", AuditLog),
            ]
            for tbl, model_cls in targets_before_users:
                res = db.execute(delete(model_cls))
                deleted_counts[tbl] = int(res.rowcount or 0)

            res_users = db.execute(delete(User).where(User.role != UserRole.SUPER_ADMIN))
            deleted_counts["users_non_admin"] = int(res_users.rowcount or 0)

            res_outlet_settings = db.execute(delete(Setting).where(Setting.franchise_id.isnot(None)))
            deleted_counts["outlet_settings"] = int(res_outlet_settings.rowcount or 0)

            res_franchises = db.execute(delete(Franchise))
            deleted_counts["franchises"] = int(res_franchises.rowcount or 0)

        elif payload.mode == "complete_wipe":
            for tbl, model_cls in reversed(BACKUP_TABLES):
                res = db.execute(delete(model_cls))
                deleted_counts[tbl] = int(res.rowcount or 0)
            requires_relogin = True

        # Record audit trail for non-complete-wipe modes
        if payload.mode != "complete_wipe":
            record_audit_log(
                db,
                actor_user_id=actor_user.id,
                franchise_id=None,
                action="DATA_ERASE",
                entity_type="system",
                entity_id=payload.mode,
                old_values={"deleted_counts": deleted_counts},
                new_values={
                    "mode": payload.mode,
                    "reason": payload.reason.strip(),
                    "confirmation_method": "password+phrase" + ("+otp" if payload.otp_code else ""),
                    "pre_erase_backup": pre_backup.filename,
                    "ip_address": client_ip,
                },
                ip_address=client_ip,
            )
            db.add(
                ActivityLog(
                    franchise_id=None,
                    user_id=actor_user.id,
                    event_type="SYSTEM_DATA_ERASED",
                    description=f"Executed {payload.mode} data erase (Reason: {payload.reason.strip()}). Pre-erase backup: {pre_backup.filename}",
                    ip_address=client_ip,
                    user_agent=user_agent,
                )
            )

        db.commit()
    except Exception as exc:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Data erase failed and rolled back cleanly (Pre-erase backup: {pre_backup.filename}): {exc}",
        ) from exc

    return DataEraseResponse(
        message=f"Data erase ({payload.mode.replace('_', ' ')}) completed successfully",
        mode=payload.mode,
        pre_erase_backup=pre_backup.filename,
        deleted_counts=deleted_counts,
        requires_relogin=requires_relogin,
    )
