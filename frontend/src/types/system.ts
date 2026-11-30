import type { PrinterWidthMode } from "@/types/pos";

export interface PosSetting {
  id: string;
  franchise_id: string | null;
  brand_name: string;
  logo_url: string | null;
  logo_filename?: string | null;
  logo_uploaded_at?: string | null;
  logo_updated_by?: string | null;
  print_logo_on_receipt: boolean;
  receipt_footer: string;
  tax_enabled: boolean;
  tax_label: string;
  tax_rate: string;
  gstin: string | null;
  currency_code: string;
  currency_symbol: string;
  date_format: string;
  timezone: string;
  printer_width_mode: PrinterWidthMode;
  default_kot_enabled: boolean;
  packing_charge_enabled: boolean;
  default_packing_charge: string;
  packing_charge_taxable: boolean;
  packing_defaults_json: Record<string, string>;
  updated_at: string;
}

export interface AuditLogEntry {
  id: string;
  franchise_id: string | null;
  outlet_code: string | null;
  outlet_name: string | null;
  actor_user_id: string | null;
  actor_name: string | null;
  actor_username: string | null;
  actor_role: string | null;
  action: string;
  entity_type: string;
  entity_id: string | null;
  old_values: Record<string, unknown> | null;
  new_values: Record<string, unknown> | null;
  ip_address: string | null;
  created_at: string;
}

export interface ActivityLogEntry {
  id: string;
  franchise_id: string | null;
  outlet_code: string | null;
  outlet_name: string | null;
  user_id: string | null;
  user_name: string | null;
  user_username: string | null;
  event_type: string;
  description: string | null;
  ip_address: string | null;
  created_at: string;
}

export interface RestoreResult {
  message: string;
  schema_version: string;
  restored_counts: Record<string, number>;
  pre_restore_backup?: string | null;
}

export interface BackupMetadata {
  filename: string;
  created_at: string;
  date_display: string;
  time_display: string;
  size_bytes: number;
  created_by: string;
  database_version: string;
  app_version: string;
  schema_version: string;
  checksum: string;
  status: "valid" | "invalid" | "unverified";
  encrypted: boolean;
  backup_type: "manual" | "auto" | "pre_restore" | "pre_erase";
  total_records: number;
  table_counts: Record<string, number>;
  verification_note?: string | null;
}

export interface PaginatedBackupsResponse {
  items: BackupMetadata[];
  total: number;
  page: number;
  page_size: number;
}

export interface BackupVerifyResponse {
  filename: string;
  status: "valid" | "invalid";
  checksum_valid: boolean;
  zip_valid: boolean;
  message: string;
}

export type AutoBackupSchedule = "manual" | "daily" | "weekly" | "monthly";
export type RetentionDays = 7 | 15 | 30 | 60 | 90 | 365;

export interface AutoBackupConfig {
  schedule: AutoBackupSchedule;
  retention_days: RetentionDays;
  last_run_at: string | null;
  encrypt_by_default: boolean;
}

export interface RestorePreviewResponse {
  filename: string;
  backup_date: string;
  database_version: string;
  app_version: string;
  schema_version: string;
  created_by: string;
  backup_size_bytes: number;
  total_records: number;
  record_counts: Record<string, number>;
  checksum: string;
  encrypted: boolean;
  compatible: boolean;
  warnings: string[];
}

export type DataEraseMode = "business_data" | "factory_reset" | "complete_wipe";

export interface DataEraseRequest {
  mode: DataEraseMode;
  admin_password: string;
  confirmation_text: string;
  otp_code?: string | null;
  triple_confirm: boolean;
  reason: string;
  encryption_password?: string | null;
}

export interface DataEraseResponse {
  message: string;
  mode: DataEraseMode;
  pre_erase_backup: string;
  deleted_counts: Record<string, number>;
  requires_relogin: boolean;
}

export interface BrandingConfig {
  brand_name: string;
  logo_url: string | null;
  logo_filename?: string | null;
  logo_uploaded_at?: string | null;
  logo_updated_by?: string | null;
  print_logo_on_receipt: boolean;
}
