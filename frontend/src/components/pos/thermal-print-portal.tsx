"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";

import { ThermalReceipt } from "@/components/pos/thermal-receipt";
import type { OrderReceiptPayload } from "@/types/pos";

export function ThermalPrintPortal({
  receipt,
  includeKot,
}: {
  receipt: OrderReceiptPayload | null;
  includeKot: boolean;
}) {
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  if (!mounted || !receipt) return null;

  return createPortal(
    <div className="thermal-print-portal">
      <ThermalReceipt receipt={receipt} includeKot={includeKot} />
    </div>,
    document.body
  );
}
