"use client";

import {
  AlertTriangle,
  Archive,
  CheckCircle2,
  Clock,
  DatabaseBackup,
  Download,
  KeyRound,
  Loader2,
  Lock,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  UploadCloud,
  XCircle,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";

import { AppShell } from "@/components/layout/app-shell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { useDebounce } from "@/hooks/use-debounce";
import {
  useAutoBackupConfig,
  useBackupsList,
  useCreateBackup,
  useDeleteBackup,
  useRestoreExecute,
  useRestorePreview,
  useSecureDataErase,
  useUpdateAutoBackupConfig,
  useVerifyBackup,
} from "@/hooks/use-system";
import type {
  AutoBackupSchedule,
  BackupMetadata,
  DataEraseMode,
  DataEraseResponse,
  RestorePreviewResponse,
  RetentionDays,
} from "@/types/system";

const API_BASE_URL = (process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://localhost:8000/api/v1").replace(/\/+$/, "");

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

const RESTORE_STEPS = ["Uploading", "Validating", "Extracting", "Restoring", "Verifying", "Completed"];
const ERASE_STEPS = ["Preparing", "Backing Up", "Deleting", "Cleaning", "Verifying", "Completed"];

export default function SuperAdminBackupPage() {
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<"backup" | "restore" | "erase">("backup");

  useEffect(() => {
    const t = new URLSearchParams(window.location.search).get("tab");
    if (t === "restore" || t === "erase" || t === "backup") {
      setActiveTab(t);
    }
  }, []);
  const [downloadError, setDownloadError] = useState<string | null>(null);

  // Backup & History State
  const [backupPassword, setBackupPassword] = useState("");
  const [lastBackup, setLastBackup] = useState<BackupMetadata | null>(null);
  const [search, setSearch] = useState("");
  const debouncedSearch = useDebounce(search, 250);
  const [sortBy, setSortBy] = useState<"created_at" | "size_bytes" | "filename">("created_at");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("desc");
  const [page, setPage] = useState(1);

  const backupsQuery = useBackupsList({ search: debouncedSearch || undefined, sort_by: sortBy, sort_dir: sortDir, page, page_size: 10 });
  const createBackupMutation = useCreateBackup();
  const verifyBackupMutation = useVerifyBackup();
  const deleteBackupMutation = useDeleteBackup();

  // Auto Backup State
  const autoCfgQuery = useAutoBackupConfig();
  const updateAutoCfgMutation = useUpdateAutoBackupConfig();
  const [autoSchedule, setAutoSchedule] = useState<AutoBackupSchedule>("manual");
  const [retentionDays, setRetentionDays] = useState<RetentionDays>(30);
  const [encryptDefault, setEncryptDefault] = useState(false);

  useEffect(() => {
    if (autoCfgQuery.data) {
      setAutoSchedule(autoCfgQuery.data.schedule);
      setRetentionDays(autoCfgQuery.data.retention_days);
      setEncryptDefault(autoCfgQuery.data.encrypt_by_default);
    }
  }, [autoCfgQuery.data]);

  // Restore State
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [restoreFile, setRestoreFile] = useState<File | null>(null);
  const [restoreFromHistory, setRestoreFromHistory] = useState<string | null>(null);
  const [restorePassword, setRestorePassword] = useState("");
  const [restorePreview, setRestorePreview] = useState<RestorePreviewResponse | null>(null);
  const [restoreConfirmOpen, setRestoreConfirmOpen] = useState(false);
  const [restoreConfirmText, setRestoreConfirmText] = useState("");
  const [restoreStepIdx, setRestoreStepIdx] = useState<number>(-1);

  const previewRestoreMutation = useRestorePreview();
  const executeRestoreMutation = useRestoreExecute();

  // Secure Data Erase State
  const [eraseMode, setEraseMode] = useState<DataEraseMode | null>(null);
  const [eraseStep, setEraseStep] = useState<1 | 2 | 3 | 4 | 5>(1);
  const [eraseReason, setEraseReason] = useState("");
  const [erasePassword, setErasePassword] = useState("");
  const [eraseConfirmPhrase, setEraseConfirmPhrase] = useState("");
  const [eraseOtp, setEraseOtp] = useState("");
  const [eraseTripleConfirm, setEraseTripleConfirm] = useState(false);
  const [eraseEncryptPwd, setEraseEncryptPwd] = useState("");
  const [eraseProgressIdx, setEraseProgressIdx] = useState<number>(-1);
  const [eraseResult, setEraseResult] = useState<DataEraseResponse | null>(null);

  const eraseMutation = useSecureDataErase();

  const triggerBlobDownload = async (url: string, fallbackName: string) => {
    setDownloadError(null);
    try {
      const res = await fetch(url, { credentials: "include" });
      if (!res.ok) {
        let msg = `Download failed (${res.status})`;
        try {
          const errData = (await res.json()) as { detail?: string };
          if (errData?.detail) msg = errData.detail;
        } catch {
          // ignore JSON parse error
        }
        setDownloadError(msg);
        return;
      }
      const blob = await res.blob();
      const objUrl = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = objUrl;
      a.download = fallbackName;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(objUrl);
    } catch (err) {
      setDownloadError(err instanceof Error ? err.message : "Download failed");
    }
  };

  const handleDownloadBackup = (filename: string) => {
    void triggerBlobDownload(`${API_BASE_URL}/system/backups/${encodeURIComponent(filename)}/download`, filename);
  };

  const handleStartPreview = (opts: { file?: File; backup_filename?: string; encryption_password?: string }) => {
    setRestorePreview(null);
    previewRestoreMutation.mutate(opts, {
      onSuccess: (data) => setRestorePreview(data),
    });
  };

  const handleExecuteRestore = () => {
    setRestoreStepIdx(0);
    const timers: ReturnType<typeof setTimeout>[] = [];
    [1, 2, 3, 4].forEach((step, idx) => {
      timers.push(setTimeout(() => setRestoreStepIdx(step), (idx + 1) * 350));
    });

    executeRestoreMutation.mutate(
      {
        file: restoreFile ?? undefined,
        backup_filename: restoreFromHistory ?? undefined,
        encryption_password: restorePassword || undefined,
      },
      {
        onSuccess: () => {
          timers.forEach(clearTimeout);
          setRestoreStepIdx(5);
          setRestoreConfirmOpen(false);
          setRestoreConfirmText("");
        },
        onError: () => {
          timers.forEach(clearTimeout);
          setRestoreStepIdx(-1);
        },
      }
    );
  };

  const resetEraseModal = () => {
    setEraseMode(null);
    setEraseStep(1);
    setEraseReason("");
    setErasePassword("");
    setEraseConfirmPhrase("");
    setEraseOtp("");
    setEraseTripleConfirm(false);
    setEraseEncryptPwd("");
    setEraseProgressIdx(-1);
  };

  const handleExecuteErase = () => {
    if (!eraseMode) return;
    setEraseProgressIdx(0);
    const timers: ReturnType<typeof setTimeout>[] = [];
    [1, 2, 3, 4].forEach((step, idx) => {
      timers.push(setTimeout(() => setEraseProgressIdx(step), (idx + 1) * 350));
    });

    eraseMutation.mutate(
      {
        mode: eraseMode,
        admin_password: erasePassword,
        confirmation_text: eraseConfirmPhrase,
        otp_code: eraseOtp || null,
        triple_confirm: eraseTripleConfirm,
        reason: eraseReason,
        encryption_password: eraseEncryptPwd || null,
      },
      {
        onSuccess: (res) => {
          timers.forEach(clearTimeout);
          setEraseProgressIdx(5);
          setEraseResult(res);
          resetEraseModal();
          if (res.requires_relogin) {
            setTimeout(() => router.push("/login"), 2000);
          }
        },
        onError: () => {
          timers.forEach(clearTimeout);
          setEraseProgressIdx(-1);
        },
      }
    );
  };

  return (
    <AppShell>
      <div className="mx-auto max-w-6xl space-y-6 p-4 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-orange-600">
              Settings · System Management · Backup &amp; Restore
            </p>
            <h1 className="text-2xl font-bold tracking-tight text-stone-900 dark:text-stone-100">
              Enterprise Data Management
            </h1>
            <p className="text-sm text-stone-500">
              Compressed PostgreSQL backups, SHA-256 verification, atomic restore, and multi-step secure data erase.
            </p>
          </div>
          <Button
            type="button"
            variant="outline"
            onClick={() => void triggerBlobDownload(`${API_BASE_URL}/system/backup`, "burger-calling-pos-backup.json")}
          >
            <Download className="mr-2 h-4 w-4" />
            Export Raw JSON
          </Button>
        </div>

        {downloadError && (
          <div className="rounded-md border border-red-200 bg-red-50 px-4 py-2.5 text-xs font-medium text-red-700">
            {downloadError}
          </div>
        )}

        {/* Navigation Tabs */}
        <div className="flex flex-wrap gap-2 border-b border-stone-200 pb-3 dark:border-stone-800">
          <Button
            type="button"
            variant={activeTab === "backup" ? "default" : "outline"}
            className={activeTab === "backup" ? "bg-orange-600 hover:bg-orange-700" : ""}
            onClick={() => setActiveTab("backup")}
          >
            <Archive className="mr-2 h-4 w-4" />
            Database Backup &amp; History
          </Button>
          <Button
            type="button"
            variant={activeTab === "restore" ? "default" : "outline"}
            className={activeTab === "restore" ? "bg-amber-600 hover:bg-amber-700" : ""}
            onClick={() => setActiveTab("restore")}
          >
            <UploadCloud className="mr-2 h-4 w-4" />
            Database Restore
          </Button>
          <Button
            type="button"
            variant={activeTab === "erase" ? "destructive" : "outline"}
            className={activeTab !== "erase" ? "border-red-200 text-red-700 hover:bg-red-50" : ""}
            onClick={() => setActiveTab("erase")}
          >
            <ShieldAlert className="mr-2 h-4 w-4" />
            Secure Data Erase
          </Button>
        </div>

        {/* SECTION 1: DATABASE BACKUP & HISTORY */}
        {activeTab === "backup" && (
          <div className="space-y-6">
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2 text-lg">
                    <DatabaseBackup className="h-5 w-5 text-orange-600" />
                    Manual Database Backup
                  </CardTitle>
                  <CardDescription>
                    Creates a verified ZIP archive containing all 16 POS tables, audit logs, and manifest checksum.
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="space-y-1.5">
                    <Label htmlFor="enc-pass" className="flex items-center gap-1.5 text-xs">
                      <Lock className="h-3.5 w-3.5 text-stone-500" />
                      Optional AES-256 Encryption Password
                    </Label>
                    <Input
                      id="enc-pass"
                      type="password"
                      value={backupPassword}
                      onChange={(e) => setBackupPassword(e.target.value)}
                      placeholder="Leave blank for standard ZIP, or enter passphrase"
                    />
                  </div>
                  <Button
                    type="button"
                    disabled={createBackupMutation.isPending}
                    onClick={() =>
                      createBackupMutation.mutate(
                        { encryption_password: backupPassword || null },
                        {
                          onSuccess: (meta) => {
                            setLastBackup(meta);
                            setBackupPassword("");
                          },
                        }
                      )
                    }
                    className="w-full bg-orange-600 hover:bg-orange-700"
                  >
                    {createBackupMutation.isPending ? (
                      <>
                        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                        Creating &amp; Verifying Backup...
                      </>
                    ) : (
                      <>
                        <Archive className="mr-2 h-4 w-4" />
                        Create Backup Now
                      </>
                    )}
                  </Button>

                  {createBackupMutation.isError && (
                    <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                      {createBackupMutation.error.detail}
                    </div>
                  )}

                  {lastBackup && (
                    <div className="space-y-2 rounded-xl border border-emerald-200 bg-emerald-50/70 p-4 text-xs text-emerald-950">
                      <div className="flex items-center justify-between">
                        <span className="flex items-center gap-1.5 font-bold text-emerald-800">
                          <CheckCircle2 className="h-4 w-4" />
                          Backup Successful
                        </span>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          className="h-7 bg-white text-xs"
                          onClick={() => handleDownloadBackup(lastBackup.filename)}
                        >
                          <Download className="mr-1 h-3 w-3" />
                          Download
                        </Button>
                      </div>
                      <div className="grid grid-cols-2 gap-1.5 pt-1">
                        <div><strong>File:</strong> {lastBackup.filename}</div>
                        <div><strong>Size:</strong> {formatBytes(lastBackup.size_bytes)}</div>
                        <div><strong>Date / Time:</strong> {lastBackup.date_display} {lastBackup.time_display}</div>
                        <div><strong>Created By:</strong> {lastBackup.created_by}</div>
                        <div><strong>DB Version:</strong> {lastBackup.database_version}</div>
                        <div><strong>App Version:</strong> v{lastBackup.app_version}</div>
                      </div>
                      <div className="truncate font-mono text-[10px] text-emerald-800">
                        SHA-256: {lastBackup.checksum}
                      </div>
                    </div>
                  )}
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2 text-lg">
                    <Clock className="h-5 w-5 text-blue-600" />
                    Auto Backup &amp; Retention Policy
                  </CardTitle>
                  <CardDescription>
                    Schedule automatic snapshots and automatically purge expired archives.
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <Label>Schedule Frequency</Label>
                      <Select value={autoSchedule} onValueChange={(v) => setAutoSchedule(v as AutoBackupSchedule)}>
                        <SelectTrigger><SelectValue /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value="manual">Manual Only</SelectItem>
                          <SelectItem value="daily">Daily</SelectItem>
                          <SelectItem value="weekly">Weekly</SelectItem>
                          <SelectItem value="monthly">Monthly</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="space-y-1.5">
                      <Label>Retention Period</Label>
                      <Select
                        value={String(retentionDays)}
                        onValueChange={(v) => setRetentionDays(Number(v) as RetentionDays)}
                      >
                        <SelectTrigger><SelectValue /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value="7">7 Days</SelectItem>
                          <SelectItem value="15">15 Days</SelectItem>
                          <SelectItem value="30">30 Days</SelectItem>
                          <SelectItem value="60">60 Days</SelectItem>
                          <SelectItem value="90">90 Days</SelectItem>
                          <SelectItem value="365">365 Days</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                  </div>
                  <div className="flex items-center justify-between rounded-lg border border-stone-200 p-3 dark:border-stone-800">
                    <div>
                      <p className="text-sm font-medium">Last Auto-Backup Run</p>
                      <p className="text-xs text-stone-500">
                        {autoCfgQuery.data?.last_run_at
                          ? new Date(autoCfgQuery.data.last_run_at).toLocaleString("en-IN")
                          : "Not yet executed"}
                      </p>
                    </div>
                    <Switch checked={encryptDefault} onCheckedChange={setEncryptDefault} aria-label="Encrypt default" />
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    className="w-full"
                    disabled={updateAutoCfgMutation.isPending}
                    onClick={() =>
                      updateAutoCfgMutation.mutate({
                        schedule: autoSchedule,
                        retention_days: retentionDays,
                        encrypt_by_default: encryptDefault,
                      })
                    }
                  >
                    {updateAutoCfgMutation.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                    Save Auto-Backup Policy
                  </Button>
                  {updateAutoCfgMutation.isSuccess && (
                    <p className="text-xs font-medium text-emerald-700">Auto-backup policy saved and retention enforced.</p>
                  )}
                </CardContent>
              </Card>
            </div>

            {/* Backup History Table */}
            <Card>
              <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <CardTitle className="text-base">Backup History ({backupsQuery.data?.total ?? 0})</CardTitle>
                  <CardDescription>Stored securely outside public web directories.</CardDescription>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative">
                    <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-stone-400" />
                    <Input
                      value={search}
                      onChange={(e) => { setSearch(e.target.value); setPage(1); }}
                      placeholder="Search filename or user..."
                      className="h-9 w-48 pl-8 text-xs"
                    />
                  </div>
                  <Select value={`${sortBy}:${sortDir}`} onValueChange={(v) => {
                    const [sb, sd] = v.split(":") as ["created_at" | "size_bytes" | "filename", "asc" | "desc"];
                    setSortBy(sb);
                    setSortDir(sd);
                  }}>
                    <SelectTrigger className="h-9 w-40 text-xs"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="created_at:desc">Newest First</SelectItem>
                      <SelectItem value="created_at:asc">Oldest First</SelectItem>
                      <SelectItem value="size_bytes:desc">Largest First</SelectItem>
                      <SelectItem value="filename:asc">Filename (A-Z)</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </CardHeader>
              <CardContent className="overflow-x-auto p-0">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Filename</TableHead>
                      <TableHead>Date &amp; Time</TableHead>
                      <TableHead>Size</TableHead>
                      <TableHead>Created By</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead className="text-right">Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {backupsQuery.isLoading ? (
                      <TableRow><TableCell colSpan={6} className="py-8 text-center text-sm text-stone-500">Loading backups...</TableCell></TableRow>
                    ) : (backupsQuery.data?.items ?? []).length === 0 ? (
                      <TableRow><TableCell colSpan={6} className="py-8 text-center text-sm text-stone-500">No backups found yet.</TableCell></TableRow>
                    ) : (
                      (backupsQuery.data?.items ?? []).map((b) => (
                        <TableRow key={b.filename}>
                          <TableCell className="font-mono text-xs">
                            <div className="flex items-center gap-1.5">
                              {b.encrypted && <span title="AES-256 Encrypted"><Lock className="h-3.5 w-3.5 text-amber-600" /></span>}
                              <span>{b.filename}</span>
                            </div>
                            <p className="text-[10px] text-stone-500">{b.total_records} records · v{b.app_version}</p>
                          </TableCell>
                          <TableCell className="text-xs">
                            <div>{b.date_display || "-"}</div>
                            <div className="text-[11px] text-stone-500">{b.time_display}</div>
                          </TableCell>
                          <TableCell className="text-xs font-medium">{formatBytes(b.size_bytes)}</TableCell>
                          <TableCell className="text-xs">{b.created_by}</TableCell>
                          <TableCell>
                            {b.status === "valid" ? (
                              <Badge className="bg-emerald-100 text-emerald-800 hover:bg-emerald-100">
                                <ShieldCheck className="mr-1 h-3 w-3" />Valid
                              </Badge>
                            ) : b.status === "invalid" ? (
                              <Badge className="bg-red-100 text-red-800 hover:bg-red-100">
                                <XCircle className="mr-1 h-3 w-3" />Invalid
                              </Badge>
                            ) : (
                              <Badge variant="outline">Unverified</Badge>
                            )}
                          </TableCell>
                          <TableCell className="text-right">
                            <div className="flex justify-end gap-1">
                              <Button
                                type="button"
                                size="sm"
                                variant="ghost"
                                title="Verify Integrity"
                                disabled={verifyBackupMutation.isPending}
                                onClick={() => verifyBackupMutation.mutate({ filename: b.filename })}
                              >
                                <RefreshCw className="h-3.5 w-3.5" />
                              </Button>
                              <Button
                                type="button"
                                size="sm"
                                variant="ghost"
                                title="Download ZIP"
                                onClick={() => handleDownloadBackup(b.filename)}
                              >
                                <Download className="h-3.5 w-3.5" />
                              </Button>
                              <Button
                                type="button"
                                size="sm"
                                variant="ghost"
                                title="Restore from this Backup"
                                onClick={() => {
                                  setRestoreFile(null);
                                  setRestoreFromHistory(b.filename);
                                  setActiveTab("restore");
                                  handleStartPreview({ backup_filename: b.filename });
                                }}
                              >
                                <UploadCloud className="h-3.5 w-3.5 text-amber-600" />
                              </Button>
                              <Button
                                type="button"
                                size="sm"
                                variant="ghost"
                                className="text-red-600 hover:bg-red-50"
                                title="Delete Backup"
                                disabled={deleteBackupMutation.isPending}
                                onClick={() => deleteBackupMutation.mutate(b.filename)}
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </Button>
                            </div>
                          </TableCell>
                        </TableRow>
                      ))
                    )}
                  </TableBody>
                </Table>
              </CardContent>
            </Card>
          </div>
        )}

        {/* SECTION 2: DATABASE RESTORE */}
        {activeTab === "restore" && (
          <div className="space-y-6">
            <Card className="border-amber-200">
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-lg text-amber-900">
                  <AlertTriangle className="h-5 w-5 text-amber-600" />
                  Restore Database from Backup (.zip or .json)
                </CardTitle>
                <CardDescription>
                  Automatically validates checksum and schema version, creates a PreRestore rollback backup, and restores atomically.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".zip,.json,application/zip,application/json"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) {
                      setRestoreFile(f);
                      setRestoreFromHistory(null);
                      handleStartPreview({ file: f, encryption_password: restorePassword || undefined });
                    }
                    e.target.value = "";
                  }}
                />
                <div className="flex flex-wrap items-end gap-3">
                  <div className="min-w-[220px] flex-1 space-y-1.5">
                    <Label className="text-xs">Decryption Password (only if backup is encrypted)</Label>
                    <Input
                      type="password"
                      value={restorePassword}
                      onChange={(e) => setRestorePassword(e.target.value)}
                      placeholder="Optional decryption passphrase"
                    />
                  </div>
                  <Button type="button" variant="outline" onClick={() => fileInputRef.current?.click()}>
                    <UploadCloud className="mr-2 h-4 w-4" />
                    Upload Backup File
                  </Button>
                  {(restoreFile || restoreFromHistory) && (
                    <Button
                      type="button"
                      variant="secondary"
                      onClick={() =>
                        handleStartPreview({
                          file: restoreFile ?? undefined,
                          backup_filename: restoreFromHistory ?? undefined,
                          encryption_password: restorePassword || undefined,
                        })
                      }
                    >
                      Re-Validate
                    </Button>
                  )}
                </div>

                {previewRestoreMutation.isPending && (
                  <div className="flex items-center gap-2 text-sm text-stone-600">
                    <Loader2 className="h-4 w-4 animate-spin" /> Validating backup archive &amp; checksum...
                  </div>
                )}

                {previewRestoreMutation.isError && (
                  <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                    {previewRestoreMutation.error.detail}
                  </div>
                )}

                {restorePreview && (
                  <div className="space-y-4 rounded-xl border border-stone-200 bg-stone-50 p-4 dark:border-stone-800 dark:bg-stone-900">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h3 className="font-semibold text-stone-900 dark:text-stone-100">Restore Preview: {restorePreview.filename}</h3>
                        <p className="text-xs text-stone-500">
                          Created {new Date(restorePreview.backup_date).toLocaleString("en-IN")} by {restorePreview.created_by}
                        </p>
                      </div>
                      <Badge className="bg-emerald-100 text-emerald-800 hover:bg-emerald-100">Checksum Verified</Badge>
                    </div>
                    <div className="grid grid-cols-2 gap-3 text-xs sm:grid-cols-4">
                      <div><strong>DB Version:</strong> {restorePreview.database_version}</div>
                      <div><strong>App Version:</strong> v{restorePreview.app_version}</div>
                      <div><strong>Total Records:</strong> {restorePreview.total_records}</div>
                      <div><strong>Size:</strong> {formatBytes(restorePreview.backup_size_bytes)}</div>
                    </div>
                    <div className="grid grid-cols-2 gap-2 rounded-lg border border-stone-200 bg-white p-3 text-xs sm:grid-cols-4 dark:border-stone-800 dark:bg-stone-950">
                      {Object.entries(restorePreview.record_counts).map(([tbl, cnt]) => (
                        <div key={tbl} className="flex justify-between gap-2">
                          <span className="text-stone-500">{tbl}:</span>
                          <span className="font-mono font-semibold">{cnt}</span>
                        </div>
                      ))}
                    </div>
                    <Button
                      type="button"
                      variant="destructive"
                      onClick={() => { setRestoreConfirmText(""); setRestoreConfirmOpen(true); }}
                    >
                      Proceed to Restore Database
                    </Button>
                  </div>
                )}

                {restoreStepIdx >= 0 && (
                  <div className="rounded-lg border border-blue-200 bg-blue-50 p-3">
                    <p className="mb-2 text-xs font-semibold text-blue-900">Restore Progress</p>
                    <div className="flex flex-wrap gap-2">
                      {RESTORE_STEPS.map((s, idx) => (
                        <Badge
                          key={s}
                          className={
                            idx <= restoreStepIdx
                              ? "bg-blue-700 text-white hover:bg-blue-700"
                              : "bg-white text-stone-500 hover:bg-white"
                          }
                        >
                          {idx + 1}. {s}
                        </Badge>
                      ))}
                    </div>
                  </div>
                )}

                {executeRestoreMutation.isSuccess && (
                  <div className="rounded-md border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs text-emerald-900">
                    <strong>{executeRestoreMutation.data.message}</strong>
                    {executeRestoreMutation.data.pre_restore_backup && (
                      <p className="mt-1">
                        Pre-restore rollback snapshot saved as:{" "}
                        <span className="font-mono font-semibold">{executeRestoreMutation.data.pre_restore_backup}</span>
                      </p>
                    )}
                  </div>
                )}
                {executeRestoreMutation.isError && (
                  <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                    {executeRestoreMutation.error.detail}
                  </div>
                )}
              </CardContent>
            </Card>
          </div>
        )}

        {/* SECTION 3: SECURE DATA ERASE */}
        {activeTab === "erase" && (
          <div className="space-y-6">
            <div className="rounded-xl border border-red-300 bg-red-50 p-4 text-sm text-red-900">
              <div className="flex items-center gap-2 font-bold">
                <ShieldAlert className="h-5 w-5 text-red-600" />
                Danger Zone – Secure Data Erase
              </div>
              <p className="mt-1 text-xs">
                Every erase action automatically creates an encrypted pre-erase backup first, requires Super Admin password
                verification, and logs the operation.
              </p>
            </div>

            {eraseResult && (
              <div className="space-y-2 rounded-xl border border-emerald-300 bg-emerald-50 p-4 text-xs text-emerald-950">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-bold text-emerald-800">{eraseResult.message}</span>
                  <div className="flex gap-2">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="bg-white"
                      onClick={() => handleDownloadBackup(eraseResult.pre_erase_backup)}
                    >
                      <Download className="mr-1.5 h-3.5 w-3.5" />
                      Download Pre-Erase Backup
                    </Button>
                    {eraseResult.requires_relogin && (
                      <Button type="button" size="sm" onClick={() => router.push("/login")}>
                        Go to Login
                      </Button>
                    )}
                  </div>
                </div>
                <p>Pre-erase backup: <span className="font-mono font-semibold">{eraseResult.pre_erase_backup}</span></p>
              </div>
            )}

            <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
              <Card className="border-amber-200">
                <CardHeader>
                  <CardTitle className="text-base">Option 1: Clear Business Data</CardTitle>
                  <CardDescription>
                    Deletes Orders, Customers, Inventory Transactions, Stock Requests, and Logs. Keeps Users, Products, Categories, and Settings.
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <Button
                    type="button"
                    variant="outline"
                    className="w-full border-amber-400 text-amber-800 hover:bg-amber-50"
                    onClick={() => { setEraseResult(null); setEraseMode("business_data"); setEraseStep(1); }}
                  >
                    Clear Business Data
                  </Button>
                </CardContent>
              </Card>

              <Card className="border-orange-300">
                <CardHeader>
                  <CardTitle className="text-base">Option 2: Factory Reset</CardTitle>
                  <CardDescription>
                    Deletes all outlets, cashiers, menu items, inventory, orders, and logs. Keeps only Super Admin account and global settings.
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <Button
                    type="button"
                    variant="outline"
                    className="w-full border-orange-500 text-orange-800 hover:bg-orange-50"
                    onClick={() => { setEraseResult(null); setEraseMode("factory_reset"); setEraseStep(1); }}
                  >
                    Factory Reset
                  </Button>
                </CardContent>
              </Card>

              <Card className="border-red-400 bg-red-50/30">
                <CardHeader>
                  <CardTitle className="text-base text-red-800">Option 3: Complete Database Wipe</CardTitle>
                  <CardDescription>
                    Deletes absolutely everything across all 16 tables for a fresh installation. Requires triple confirmation.
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <Button
                    type="button"
                    variant="destructive"
                    className="w-full"
                    onClick={() => { setEraseResult(null); setEraseMode("complete_wipe"); setEraseStep(1); }}
                  >
                    Complete Database Wipe
                  </Button>
                </CardContent>
              </Card>
            </div>
          </div>
        )}

        {/* Restore Confirmation Modal */}
        <Dialog open={restoreConfirmOpen} onOpenChange={setRestoreConfirmOpen}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Confirm Database Restore</DialogTitle>
              <DialogDescription>
                A PreRestore backup will be created automatically before restoring <strong>{restorePreview?.filename}</strong>. Type <strong>RESTORE</strong> to confirm.
              </DialogDescription>
            </DialogHeader>
            <Input value={restoreConfirmText} onChange={(e) => setRestoreConfirmText(e.target.value)} placeholder="Type RESTORE" />
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setRestoreConfirmOpen(false)}>Cancel</Button>
              <Button
                type="button"
                variant="destructive"
                disabled={restoreConfirmText !== "RESTORE" || executeRestoreMutation.isPending}
                onClick={handleExecuteRestore}
              >
                {executeRestoreMutation.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                Execute Restore
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        {/* Multi-Step Secure Data Erase Modal */}
        <Dialog open={Boolean(eraseMode)} onOpenChange={(open) => { if (!open && !eraseMutation.isPending) resetEraseModal(); }}>
          <DialogContent className="sm:max-w-lg">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2 text-red-700">
                <ShieldAlert className="h-5 w-5" />
                Secure Data Erase – Step {eraseStep} of 5
              </DialogTitle>
              <DialogDescription>
                Mode: <strong className="uppercase">{eraseMode?.replace("_", " ")}</strong>
              </DialogDescription>
            </DialogHeader>

            {eraseStep === 1 && (
              <div className="space-y-3">
                <div className="rounded-md border border-red-200 bg-red-50 p-3 text-xs font-medium text-red-800">
                  This action permanently deletes system data. An automatic pre-erase backup will be created first.
                </div>
                <div className="space-y-1.5">
                  <Label>Reason for Data Erase (Required for Audit Log)</Label>
                  <Textarea
                    rows={2}
                    value={eraseReason}
                    onChange={(e) => setEraseReason(e.target.value)}
                    placeholder="e.g. Pre-launch clean reset after UAT testing"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>Pre-Erase Backup Encryption Password (Optional)</Label>
                  <Input
                    type="password"
                    value={eraseEncryptPwd}
                    onChange={(e) => setEraseEncryptPwd(e.target.value)}
                    placeholder="Optional AES-256 passphrase for safety backup"
                  />
                </div>
              </div>
            )}

            {eraseStep === 2 && (
              <div className="space-y-2">
                <Label className="flex items-center gap-1.5">
                  <KeyRound className="h-4 w-4 text-stone-500" />
                  Enter Super Admin Password
                </Label>
                <Input
                  type="password"
                  value={erasePassword}
                  onChange={(e) => setErasePassword(e.target.value)}
                  placeholder="Your Super Admin password"
                />
              </div>
            )}

            {eraseStep === 3 && (
              <div className="space-y-2">
                <Label>Type <strong>ERASE ALL DATA</strong> to confirm</Label>
                <Input
                  value={eraseConfirmPhrase}
                  onChange={(e) => setEraseConfirmPhrase(e.target.value)}
                  placeholder="ERASE ALL DATA"
                />
              </div>
            )}

            {eraseStep === 4 && (
              <div className="space-y-3">
                <div className="space-y-1.5">
                  <Label>Security OTP (Optional / Future-Ready 2FA)</Label>
                  <Input
                    value={eraseOtp}
                    onChange={(e) => setEraseOtp(e.target.value)}
                    placeholder="Optional 6-digit OTP"
                  />
                </div>
                {eraseMode === "complete_wipe" && (
                  <label className="flex items-start gap-2 rounded-md border border-red-200 bg-red-50 p-3 text-xs text-red-900">
                    <input
                      type="checkbox"
                      checked={eraseTripleConfirm}
                      onChange={(e) => setEraseTripleConfirm(e.target.checked)}
                      className="mt-0.5"
                    />
                    <span>
                      <strong>Triple Confirmation:</strong> I understand Complete Database Wipe deletes all users including Super Admin and resets the database to a fresh installation.
                    </span>
                  </label>
                )}
              </div>
            )}

            {eraseStep === 5 && (
              <div className="space-y-3">
                <div className="rounded-md border border-red-300 bg-red-50 p-3 text-xs text-red-900">
                  Final Confirmation: Click <strong>Execute Data Erase</strong> to create the safety backup and permanently delete the selected data.
                </div>
                {eraseProgressIdx >= 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {ERASE_STEPS.map((s, idx) => (
                      <Badge key={s} className={idx <= eraseProgressIdx ? "bg-red-700 text-white" : "bg-stone-100 text-stone-500"}>
                        {idx + 1}. {s}
                      </Badge>
                    ))}
                  </div>
                )}
                {eraseMutation.isError && (
                  <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                    {eraseMutation.error.detail}
                  </div>
                )}
              </div>
            )}

            <DialogFooter className="gap-2">
              {eraseStep > 1 && !eraseMutation.isPending && (
                <Button type="button" variant="outline" onClick={() => setEraseStep((s) => (s - 1) as 1 | 2 | 3 | 4 | 5)}>
                  Back
                </Button>
              )}
              {eraseStep < 5 ? (
                <Button
                  type="button"
                  disabled={
                    (eraseStep === 1 && eraseReason.trim().length < 3) ||
                    (eraseStep === 2 && !erasePassword) ||
                    (eraseStep === 3 && eraseConfirmPhrase !== "ERASE ALL DATA") ||
                    (eraseStep === 4 && eraseMode === "complete_wipe" && !eraseTripleConfirm)
                  }
                  onClick={() => setEraseStep((s) => (s + 1) as 1 | 2 | 3 | 4 | 5)}
                >
                  Continue
                </Button>
              ) : (
                <Button
                  type="button"
                  variant="destructive"
                  disabled={eraseMutation.isPending}
                  onClick={handleExecuteErase}
                >
                  {eraseMutation.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                  Execute Data Erase
                </Button>
              )}
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>
    </AppShell>
  );
}
