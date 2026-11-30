"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { ApiError, apiFetch, apiUpload } from "@/lib/api";
import type {
  ActivityLogEntry,
  AuditLogEntry,
  AutoBackupConfig,
  BackupMetadata,
  BackupVerifyResponse,
  BrandingConfig,
  DataEraseRequest,
  DataEraseResponse,
  PaginatedBackupsResponse,
  PosSetting,
  RestorePreviewResponse,
  RestoreResult,
} from "@/types/system";

export function useBranding() {
  return useQuery<BrandingConfig, ApiError>({
    queryKey: ["settings", "branding"],
    queryFn: () => apiFetch<BrandingConfig>("/settings/branding"),
    staleTime: 5 * 60_000,
  });
}

export function useUploadBusinessLogo() {
  const qc = useQueryClient();
  return useMutation<PosSetting, ApiError, File>({
    mutationFn: (file) => {
      const fd = new FormData();
      fd.append("file", file);
      return apiUpload<PosSetting>("/settings/logo", fd, "POST");
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["settings", "global"] });
      qc.invalidateQueries({ queryKey: ["settings", "branding"] });
    },
  });
}

export function useDeleteBusinessLogo() {
  const qc = useQueryClient();
  return useMutation<PosSetting, ApiError, void>({
    mutationFn: () => apiFetch<PosSetting>("/settings/logo", { method: "DELETE" }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["settings", "global"] });
      qc.invalidateQueries({ queryKey: ["settings", "branding"] });
    },
  });
}

export function useGlobalSettings() {
  return useQuery<PosSetting, ApiError>({
    queryKey: ["settings", "global"],
    queryFn: () => apiFetch<PosSetting>("/settings/global"),
  });
}

export function useUpdateGlobalSettings() {
  const qc = useQueryClient();
  return useMutation<PosSetting, ApiError, Partial<PosSetting>>({
    mutationFn: (payload) => apiFetch<PosSetting>("/settings/global", { method: "PATCH", body: payload }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["settings", "global"] });
      qc.invalidateQueries({ queryKey: ["settings", "branding"] });
    },
  });
}

export function useAuditLogs(params: { search?: string; action?: string; page?: number }) {
  const qs = new URLSearchParams();
  if (params.search) qs.set("search", params.search);
  if (params.action) qs.set("action", params.action);
  qs.set("page", String(params.page ?? 1));
  qs.set("page_size", "25");

  return useQuery<{ items: AuditLogEntry[]; total: number; page: number; page_size: number }, ApiError>({
    queryKey: ["logs", "audit", params],
    queryFn: () => apiFetch(`/logs/audit?${qs.toString()}`),
  });
}

export function useActivityLogs(params: { search?: string; event_type?: string; page?: number }) {
  const qs = new URLSearchParams();
  if (params.search) qs.set("search", params.search);
  if (params.event_type) qs.set("event_type", params.event_type);
  qs.set("page", String(params.page ?? 1));
  qs.set("page_size", "30");

  return useQuery<{ items: ActivityLogEntry[]; total: number; page: number; page_size: number }, ApiError>({
    queryKey: ["logs", "activity", params],
    queryFn: () => apiFetch(`/logs/activity?${qs.toString()}`),
    refetchInterval: 15_000,
  });
}

export function useBackupsList(params: {
  search?: string;
  sort_by?: "created_at" | "size_bytes" | "filename";
  sort_dir?: "asc" | "desc";
  page?: number;
  page_size?: number;
}) {
  const qs = new URLSearchParams();
  if (params.search) qs.set("search", params.search);
  qs.set("sort_by", params.sort_by ?? "created_at");
  qs.set("sort_dir", params.sort_dir ?? "desc");
  qs.set("page", String(params.page ?? 1));
  qs.set("page_size", String(params.page_size ?? 10));

  return useQuery<PaginatedBackupsResponse, ApiError>({
    queryKey: ["system", "backups", params],
    queryFn: () => apiFetch<PaginatedBackupsResponse>(`/system/backups?${qs.toString()}`),
  });
}

export function useCreateBackup() {
  const qc = useQueryClient();
  return useMutation<BackupMetadata, ApiError, { encryption_password?: string | null }>({
    mutationFn: (payload) => apiFetch<BackupMetadata>("/system/backups", { method: "POST", body: payload }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["system", "backups"] }),
  });
}

export function useVerifyBackup() {
  const qc = useQueryClient();
  return useMutation<BackupVerifyResponse, ApiError, { filename: string; encryption_password?: string }>({
    mutationFn: ({ filename, encryption_password }) => {
      const qs = encryption_password ? `?encryption_password=${encodeURIComponent(encryption_password)}` : "";
      return apiFetch<BackupVerifyResponse>(`/system/backups/${encodeURIComponent(filename)}/verify${qs}`, {
        method: "POST",
      });
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["system", "backups"] }),
  });
}

export function useDeleteBackup() {
  const qc = useQueryClient();
  return useMutation<{ message: string }, ApiError, string>({
    mutationFn: (filename) =>
      apiFetch<{ message: string }>(`/system/backups/${encodeURIComponent(filename)}`, { method: "DELETE" }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["system", "backups"] }),
  });
}

export function useAutoBackupConfig() {
  return useQuery<AutoBackupConfig, ApiError>({
    queryKey: ["system", "auto-backup"],
    queryFn: () => apiFetch<AutoBackupConfig>("/system/auto-backup"),
  });
}

export function useUpdateAutoBackupConfig() {
  const qc = useQueryClient();
  return useMutation<AutoBackupConfig, ApiError, Omit<AutoBackupConfig, "last_run_at">>({
    mutationFn: (payload) => apiFetch<AutoBackupConfig>("/system/auto-backup", { method: "PUT", body: payload }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["system", "auto-backup"] });
      qc.invalidateQueries({ queryKey: ["system", "backups"] });
    },
  });
}

export function useRestorePreview() {
  return useMutation<
    RestorePreviewResponse,
    ApiError,
    { file?: File; backup_filename?: string; encryption_password?: string }
  >({
    mutationFn: ({ file, backup_filename, encryption_password }) => {
      const fd = new FormData();
      if (file) fd.append("file", file);
      if (backup_filename) fd.append("backup_filename", backup_filename);
      if (encryption_password) fd.append("encryption_password", encryption_password);
      return apiUpload<RestorePreviewResponse>("/system/restore/preview", fd);
    },
  });
}

export function useRestoreExecute() {
  const qc = useQueryClient();
  return useMutation<
    RestoreResult,
    ApiError,
    { file?: File; backup_filename?: string; encryption_password?: string }
  >({
    mutationFn: ({ file, backup_filename, encryption_password }) => {
      const fd = new FormData();
      if (file) fd.append("file", file);
      if (backup_filename) fd.append("backup_filename", backup_filename);
      if (encryption_password) fd.append("encryption_password", encryption_password);
      return apiUpload<RestoreResult>("/system/restore/execute", fd);
    },
    onSuccess: () => qc.invalidateQueries(),
  });
}

export function useRestoreDatabase() {
  const qc = useQueryClient();
  return useMutation<RestoreResult, ApiError, File>({
    mutationFn: (file) => {
      const formData = new FormData();
      formData.append("file", file);
      return apiUpload<RestoreResult>("/system/restore", formData);
    },
    onSuccess: () => qc.invalidateQueries(),
  });
}

export function useSecureDataErase() {
  const qc = useQueryClient();
  return useMutation<DataEraseResponse, ApiError, DataEraseRequest>({
    mutationFn: (payload) => apiFetch<DataEraseResponse>("/system/erase", { method: "POST", body: payload }),
    onSuccess: () => qc.invalidateQueries(),
  });
}
