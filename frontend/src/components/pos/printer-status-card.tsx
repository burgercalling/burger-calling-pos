"use client";

import { AlertTriangle, CheckCircle2, Loader2, Printer, RotateCcw, Trash2, WifiOff, X } from "lucide-react";
import { useState } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import {
  cancelPrintJob,
  clearCompletedPrintJobs,
  retryPrintJob,
  usePrinterManager,
  type PrinterStatusType,
} from "@/lib/printer-manager";
import type { OrderReceiptPayload } from "@/types/pos";

const STATUS_META: Record<
  PrinterStatusType,
  { label: string; badgeClass: string; icon: typeof CheckCircle2 }
> = {
  ready: { label: "Ready", badgeClass: "bg-emerald-100 text-emerald-800 hover:bg-emerald-100", icon: CheckCircle2 },
  printing: { label: "Printing", badgeClass: "bg-blue-100 text-blue-800 hover:bg-blue-100", icon: Loader2 },
  offline: { label: "Offline", badgeClass: "bg-stone-200 text-stone-700 hover:bg-stone-200", icon: WifiOff },
  no_printer: { label: "No Printer", badgeClass: "bg-amber-100 text-amber-800 hover:bg-amber-100", icon: AlertTriangle },
  error: { label: "Error", badgeClass: "bg-red-100 text-red-800 hover:bg-red-100", icon: AlertTriangle },
};

export function PrinterStatusCard({
  printedBy,
  onSelectReceiptForPrint,
  compact = false,
}: {
  printedBy: string;
  onSelectReceiptForPrint?: (receipt: OrderReceiptPayload) => void;
  compact?: boolean;
}) {
  const pm = usePrinterManager();
  const [queueOpen, setQueueOpen] = useState(false);

  const meta = STATUS_META[pm.status];
  const StatusIcon = meta.icon;
  const pendingCount = pm.queue.filter((j) => j.status === "waiting" || j.status === "printing").length;
  const failedCount = pm.queue.filter((j) => j.status === "failed").length;

  return (
    <>
      <button
        type="button"
        onClick={() => setQueueOpen(true)}
        className={`flex items-center gap-2 rounded-lg border border-stone-200 bg-stone-50 px-2.5 py-1 text-left transition hover:bg-stone-100 dark:border-stone-700 dark:bg-stone-800 ${
          compact ? "" : "w-full justify-between p-2.5"
        }`}
        title="Open Printer Status & Queue"
      >
        <div className="flex items-center gap-2">
          <Printer className="h-4 w-4 text-stone-600 dark:text-stone-300" />
          <div className="hidden sm:block">
            <div className="flex items-center gap-1.5">
              <span className="text-xs font-semibold text-stone-800 dark:text-stone-100">
                {pm.settings.defaultReceiptPrinter || "Unconfigured"}
              </span>
              <Badge className={`px-1.5 py-0 text-[10px] ${meta.badgeClass}`}>
                <StatusIcon className={`mr-1 h-2.5 w-2.5 ${pm.status === "printing" ? "animate-spin" : ""}`} />
                {meta.label}
              </Badge>
            </div>
            {!compact && (
              <p className="text-[11px] text-stone-500">
                Paper: {pm.settings.paperWidth} · Last:{" "}
                {pm.lastPrint.lastPrintTime
                  ? new Date(pm.lastPrint.lastPrintTime).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" })
                  : "None"}
              </p>
            )}
          </div>
        </div>
        {(pendingCount > 0 || failedCount > 0) && (
          <Badge variant={failedCount > 0 ? "destructive" : "outline"} className="text-[10px]">
            {failedCount > 0 ? `${failedCount} Failed` : `${pendingCount} Queued`}
          </Badge>
        )}
      </button>

      <Sheet open={queueOpen} onOpenChange={setQueueOpen}>
        <SheetContent className="flex w-full flex-col p-4 sm:max-w-lg">
          <SheetHeader className="pb-2">
            <SheetTitle className="flex items-center gap-2">
              <Printer className="h-5 w-5 text-orange-600" />
              Printer Status &amp; Print Queue
            </SheetTitle>
          </SheetHeader>

          <div className="space-y-4 overflow-y-auto pr-1">
            {/* Live Status Card */}
            <div className="space-y-2 rounded-xl border border-stone-200 bg-stone-50 p-3.5 text-xs dark:border-stone-800 dark:bg-stone-900">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-stone-700 dark:text-stone-200">Status</span>
                <Badge className={meta.badgeClass}>{meta.label}</Badge>
              </div>
              <div className="grid grid-cols-2 gap-1.5 text-stone-600 dark:text-stone-400">
                <div><strong>Default Printer:</strong> {pm.settings.defaultReceiptPrinter || "None"}</div>
                <div><strong>Paper Width:</strong> {pm.settings.paperWidth}</div>
                <div><strong>Driver:</strong> {pm.settings.driverType.toUpperCase()}</div>
                <div><strong>Last Bill:</strong> {pm.lastPrint.lastPrintedBill ?? "—"}</div>
                <div>
                  <strong>Last Print:</strong>{" "}
                  {pm.lastPrint.lastPrintTime
                    ? new Date(pm.lastPrint.lastPrintTime).toLocaleString("en-IN", { dateStyle: "short", timeStyle: "short" })
                    : "—"}
                </div>
                <div><strong>Printed By:</strong> {pm.lastPrint.printedBy ?? "—"}</div>
              </div>
              {pm.status !== "ready" && (
                <p className="rounded bg-amber-50 px-2 py-1 font-medium text-amber-800">{pm.statusMessage}</p>
              )}
            </div>

            {/* Print Queue */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-bold uppercase tracking-wider text-stone-500">
                  Print Queue &amp; History ({pm.queue.length})
                </h3>
                {pm.queue.length > 0 && (
                  <Button type="button" size="sm" variant="ghost" className="h-7 text-xs" onClick={clearCompletedPrintJobs}>
                    <Trash2 className="mr-1 h-3 w-3" />
                    Clear Completed
                  </Button>
                )}
              </div>

              {pm.queue.length === 0 ? (
                <p className="py-8 text-center text-xs text-stone-400">No print jobs recorded in this session.</p>
              ) : (
                pm.queue.map((job) => (
                  <div key={job.id} className="flex items-center justify-between gap-2 rounded-lg border border-stone-200 p-2.5 text-xs dark:border-stone-800">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="font-mono font-bold">{job.billNumber}</span>
                        <Badge variant="outline" className="text-[10px] uppercase">
                          {job.jobType === "reprint" ? `Reprint #${job.reprintCount}` : job.jobType}
                        </Badge>
                        <Badge
                          className={
                            job.status === "completed"
                              ? "bg-emerald-100 text-emerald-800 hover:bg-emerald-100"
                              : job.status === "failed"
                              ? "bg-red-100 text-red-800 hover:bg-red-100"
                              : "bg-blue-100 text-blue-800 hover:bg-blue-100"
                          }
                        >
                          {job.status}
                        </Badge>
                      </div>
                      <p className="mt-0.5 text-[11px] text-stone-500">
                        {job.printerName} · {job.printedBy} ·{" "}
                        {new Date(job.createdAt).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" })}
                      </p>
                      {job.errorMessage && <p className="text-[11px] text-red-600">{job.errorMessage}</p>}
                    </div>
                    <div className="flex shrink-0 items-center gap-1">
                      {job.receiptPayload && (
                        <Button
                          type="button"
                          size="icon"
                          variant="ghost"
                          className="h-7 w-7"
                          title="Retry Print"
                          onClick={() => retryPrintJob(job.id, printedBy, onSelectReceiptForPrint)}
                        >
                          <RotateCcw className="h-3.5 w-3.5" />
                        </Button>
                      )}
                      <Button
                        type="button"
                        size="icon"
                        variant="ghost"
                        className="h-7 w-7 text-stone-400 hover:text-red-600"
                        title="Remove"
                        onClick={() => cancelPrintJob(job.id)}
                      >
                        <X className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </SheetContent>
      </Sheet>
    </>
  );
}
