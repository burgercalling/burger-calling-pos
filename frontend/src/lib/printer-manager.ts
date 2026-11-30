"use client";

import { useSyncExternalStore } from "react";

import { printThermalReceipt } from "@/lib/print";
import type { OrderReceiptPayload, PrinterWidthMode } from "@/types/pos";

export type PrinterStatusType =
  | "ready"
  | "printing"
  | "offline"
  | "no_printer"
  | "error";

export type PrinterDriverType =
  | "browser"
  | "webusb"
  | "network"
  | "bluetooth"
  | "desktop_agent"
  | "escpos";

export type PrintJobStatus = "waiting" | "printing" | "completed" | "failed";

export interface PrinterSettingsConfig {
  defaultReceiptPrinter: string;
  defaultReportPrinter: string;
  paperWidth: PrinterWidthMode;
  autoPrintAfterBilling: boolean;
  autoPrintKot: boolean;
  printPreviewDefault: boolean;
  driverType: PrinterDriverType;
}

export interface LastPrintInfo {
  lastPrintTime: string | null;
  lastPrintedBill: string | null;
  printerUsed: string | null;
  printStatus: "success" | "failed" | "cancelled" | null;
  printedBy: string | null;
}

export interface PrintJob {
  id: string;
  billNumber: string;
  jobType: "original" | "reprint" | "test";
  reprintCount: number;
  printerName: string;
  printedBy: string;
  status: PrintJobStatus;
  errorMessage: string | null;
  createdAt: string;
  completedAt: string | null;
  receiptPayload?: OrderReceiptPayload | null;
}

export interface ReprintTrackingEntry {
  billNumber: string;
  originalPrintTime: string;
  reprintCount: number;
  lastReprintTime: string | null;
  lastReprintedBy: string | null;
}

export interface PrinterManagerState {
  status: PrinterStatusType;
  statusMessage: string;
  settings: PrinterSettingsConfig;
  lastPrint: LastPrintInfo;
  queue: PrintJob[];
  reprintHistory: Record<string, ReprintTrackingEntry>;
}

const STORAGE_KEY = "bc_pos_printer_manager_v1";

const DEFAULT_SETTINGS: PrinterSettingsConfig = {
  defaultReceiptPrinter: "Browser Default Thermal",
  defaultReportPrinter: "System Default / PDF",
  paperWidth: "80mm",
  autoPrintAfterBilling: true,
  autoPrintKot: false,
  printPreviewDefault: false,
  driverType: "browser",
};

const DEFAULT_STATE: PrinterManagerState = {
  status: "ready",
  statusMessage: "Browser print engine ready",
  settings: DEFAULT_SETTINGS,
  lastPrint: {
    lastPrintTime: null,
    lastPrintedBill: null,
    printerUsed: null,
    printStatus: null,
    printedBy: null,
  },
  queue: [],
  reprintHistory: {},
};

let state: PrinterManagerState = loadInitialState();
const listeners = new Set<() => void>();

function loadInitialState(): PrinterManagerState {
  if (typeof window === "undefined") return DEFAULT_STATE;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_STATE;
    const parsed = JSON.parse(raw) as Partial<PrinterManagerState>;
    const settings = { ...DEFAULT_SETTINGS, ...(parsed.settings ?? {}) };
    const hasPrinter = Boolean(settings.defaultReceiptPrinter?.trim());
    return {
      status: hasPrinter ? "ready" : "no_printer",
      statusMessage: hasPrinter ? "Ready" : "No printer configured.",
      settings,
      lastPrint: { ...DEFAULT_STATE.lastPrint, ...(parsed.lastPrint ?? {}) },
      queue: Array.isArray(parsed.queue) ? parsed.queue.slice(0, 40) : [],
      reprintHistory: parsed.reprintHistory ?? {},
    };
  } catch {
    return DEFAULT_STATE;
  }
}

function persistAndNotify() {
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // ignore storage quota errors
    }
  }
  listeners.forEach((l) => l());
}

export function getPrinterState(): PrinterManagerState {
  return state;
}

export function subscribePrinterState(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function usePrinterManager(): PrinterManagerState {
  return useSyncExternalStore(subscribePrinterState, getPrinterState, getPrinterState);
}

export function updatePrinterSettings(partial: Partial<PrinterSettingsConfig>) {
  const nextSettings = { ...state.settings, ...partial };
  const hasPrinter = Boolean(nextSettings.defaultReceiptPrinter.trim());
  const nextStatus: PrinterStatusType =
    !hasPrinter
      ? "no_printer"
      : nextSettings.driverType !== "browser"
      ? "offline"
      : typeof window !== "undefined" && typeof window.print !== "function"
      ? "offline"
      : "ready";

  const nextMsg =
    nextStatus === "no_printer"
      ? "No printer configured."
      : nextStatus === "offline"
      ? "Printer unavailable. Direct driver bridge not connected."
      : "Ready";

  state = {
    ...state,
    status: nextStatus,
    statusMessage: nextMsg,
    settings: nextSettings,
  };
  persistAndNotify();
}

export function executePrintJob(opts: {
  billNumber: string;
  jobType: "original" | "reprint" | "test";
  reprintCount?: number;
  printedBy: string;
  receiptPayload?: OrderReceiptPayload | null;
  onBeforePrint?: () => void;
}): { ok: boolean; error?: string; jobId: string } {
  const jobId = `pj_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const printerName = state.settings.defaultReceiptPrinter.trim();
  const nowIso = new Date().toISOString();

  if (!printerName) {
    const failedJob: PrintJob = {
      id: jobId,
      billNumber: opts.billNumber,
      jobType: opts.jobType,
      reprintCount: opts.reprintCount ?? 0,
      printerName: "Unconfigured",
      printedBy: opts.printedBy,
      status: "failed",
      errorMessage: "No printer configured.",
      createdAt: nowIso,
      completedAt: null,
      receiptPayload: opts.receiptPayload,
    };
    state = {
      ...state,
      status: "no_printer",
      statusMessage: "No printer configured.",
      queue: [failedJob, ...state.queue].slice(0, 40),
    };
    persistAndNotify();
    return { ok: false, error: "No printer configured.", jobId };
  }

  if (typeof window === "undefined" || typeof window.print !== "function") {
    const failedJob: PrintJob = {
      id: jobId,
      billNumber: opts.billNumber,
      jobType: opts.jobType,
      reprintCount: opts.reprintCount ?? 0,
      printerName,
      printedBy: opts.printedBy,
      status: "failed",
      errorMessage: "Printer unavailable.",
      createdAt: nowIso,
      completedAt: null,
      receiptPayload: opts.receiptPayload,
    };
    state = {
      ...state,
      status: "offline",
      statusMessage: "Printer unavailable.",
      queue: [failedJob, ...state.queue].slice(0, 40),
    };
    persistAndNotify();
    return { ok: false, error: "Printer unavailable.", jobId };
  }

  const activeJob: PrintJob = {
    id: jobId,
    billNumber: opts.billNumber,
    jobType: opts.jobType,
    reprintCount: opts.reprintCount ?? 0,
    printerName,
    printedBy: opts.printedBy,
    status: "printing",
    errorMessage: null,
    createdAt: nowIso,
    completedAt: null,
    receiptPayload: opts.receiptPayload,
  };

  state = {
    ...state,
    status: "printing",
    statusMessage: `Printing ${opts.billNumber}...`,
    queue: [activeJob, ...state.queue].slice(0, 40),
  };
  persistAndNotify();

  try {
    opts.onBeforePrint?.();
    printThermalReceipt();

    const completedAt = new Date().toISOString();
    const nextHistory = { ...state.reprintHistory };
    if (opts.jobType === "original") {
      nextHistory[opts.billNumber] = {
        billNumber: opts.billNumber,
        originalPrintTime: completedAt,
        reprintCount: 0,
        lastReprintTime: null,
        lastReprintedBy: null,
      };
    } else if (opts.jobType === "reprint") {
      const existing = nextHistory[opts.billNumber];
      nextHistory[opts.billNumber] = {
        billNumber: opts.billNumber,
        originalPrintTime: existing?.originalPrintTime ?? completedAt,
        reprintCount: opts.reprintCount ?? (existing ? existing.reprintCount + 1 : 1),
        lastReprintTime: completedAt,
        lastReprintedBy: opts.printedBy,
      };
    }

    state = {
      ...state,
      status: "ready",
      statusMessage: "Ready",
      lastPrint: {
        lastPrintTime: completedAt,
        lastPrintedBill: opts.billNumber,
        printerUsed: printerName,
        printStatus: "success",
        printedBy: opts.printedBy,
      },
      queue: state.queue.map((j) =>
        j.id === jobId ? { ...j, status: "completed", completedAt } : j
      ),
      reprintHistory: nextHistory,
    };
    persistAndNotify();
    return { ok: true, jobId };
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Printing failed. Retry printing.";
    state = {
      ...state,
      status: "error",
      statusMessage: msg,
      lastPrint: {
        lastPrintTime: new Date().toISOString(),
        lastPrintedBill: opts.billNumber,
        printerUsed: printerName,
        printStatus: "failed",
        printedBy: opts.printedBy,
      },
      queue: state.queue.map((j) =>
        j.id === jobId ? { ...j, status: "failed", errorMessage: msg } : j
      ),
    };
    persistAndNotify();
    return { ok: false, error: msg, jobId };
  }
}

export function retryPrintJob(jobId: string, printedBy: string, onBeforePrint?: (receipt: OrderReceiptPayload) => void) {
  const target = state.queue.find((j) => j.id === jobId);
  if (!target) return;
  return executePrintJob({
    billNumber: target.billNumber,
    jobType: target.jobType,
    reprintCount: target.reprintCount,
    printedBy,
    receiptPayload: target.receiptPayload,
    onBeforePrint: () => {
      if (target.receiptPayload) onBeforePrint?.(target.receiptPayload);
    },
  });
}

export function cancelPrintJob(jobId: string) {
  state = {
    ...state,
    queue: state.queue.filter((j) => j.id !== jobId),
  };
  persistAndNotify();
}

export function clearCompletedPrintJobs() {
  state = {
    ...state,
    queue: state.queue.filter((j) => j.status === "waiting" || j.status === "printing"),
  };
  persistAndNotify();
}
