"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { ArrowRight, DatabaseBackup, ImagePlus, Loader2, Printer, Save, Trash2 } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";

import { AppShell } from "@/components/layout/app-shell";
import { resolveMediaUrl } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { useDeleteBusinessLogo, useGlobalSettings, useUpdateGlobalSettings, useUploadBusinessLogo } from "@/hooks/use-system";
import { ThermalPrintPortal } from "@/components/pos/thermal-print-portal";
import { executePrintJob, updatePrinterSettings, usePrinterManager, type PrinterDriverType } from "@/lib/printer-manager";
import type { OrderReceiptPayload, PrinterWidthMode } from "@/types/pos";

const settingsSchema = z.object({
  brand_name: z.string().trim().min(2).max(150),
  logo_url: z.string().nullable(),
  receipt_footer: z.string().trim().min(2).max(500),
  tax_enabled: z.boolean(),
  tax_label: z.string().trim().min(1).max(50),
  tax_rate: z.coerce.number().min(0).max(100),
  gstin: z.string().trim().max(20).optional().or(z.literal("")),
  currency_code: z.string().trim().min(3).max(10),
  currency_symbol: z.string().trim().min(1).max(10),
  date_format: z.string().trim().min(4).max(20),
  timezone: z.string().trim().min(2).max(64),
  printer_width_mode: z.enum(["auto", "80mm", "58mm"]),
  default_kot_enabled: z.boolean(),
  print_logo_on_receipt: z.boolean(),
  packing_charge_enabled: z.boolean(),
  default_packing_charge: z.coerce.number().min(0),
  packing_charge_taxable: z.boolean(),
  packing_dine_in: z.coerce.number().min(0),
  packing_takeaway: z.coerce.number().min(0),
  packing_swiggy: z.coerce.number().min(0),
  packing_zomato: z.coerce.number().min(0),
});

type SettingsFormValues = z.infer<typeof settingsSchema>;

export default function SuperAdminSettingsPage() {
  const { data: settings, isLoading } = useGlobalSettings();
  const pm = usePrinterManager();
  const [testReceipt, setTestReceipt] = useState<OrderReceiptPayload | null>(null);
  const [testPrintStatus, setTestPrintStatus] = useState<{ ok: boolean; msg: string } | null>(null);
  const updateMutation = useUpdateGlobalSettings();
  const uploadLogoMutation = useUploadBusinessLogo();
  const deleteLogoMutation = useDeleteBusinessLogo();
  const [logoError, setLogoError] = useState<string | null>(null);
  const { register, handleSubmit, setValue, watch, reset } = useForm<SettingsFormValues>({ resolver: zodResolver(settingsSchema) });

  useEffect(() => {
    if (settings) {
      reset({
        brand_name: settings.brand_name, logo_url: settings.logo_url, receipt_footer: settings.receipt_footer,
        tax_enabled: settings.tax_enabled, tax_label: settings.tax_label, tax_rate: Number.parseFloat(settings.tax_rate),
        gstin: settings.gstin ?? "", currency_code: settings.currency_code, currency_symbol: settings.currency_symbol,
        date_format: settings.date_format, timezone: settings.timezone,
        printer_width_mode: settings.printer_width_mode, default_kot_enabled: settings.default_kot_enabled,
        print_logo_on_receipt: settings.print_logo_on_receipt ?? true,
        packing_charge_enabled: settings.packing_charge_enabled ?? true,
        default_packing_charge: Number.parseFloat(settings.default_packing_charge ?? "0") || 0,
        packing_charge_taxable: settings.packing_charge_taxable ?? false,
        packing_dine_in: Number.parseFloat(settings.packing_defaults_json?.dine_in ?? "0") || 0,
        packing_takeaway: Number.parseFloat(settings.packing_defaults_json?.takeaway ?? "0") || 0,
        packing_swiggy: Number.parseFloat(settings.packing_defaults_json?.swiggy ?? "0") || 0,
        packing_zomato: Number.parseFloat(settings.packing_defaults_json?.zomato ?? "0") || 0,
      });
    }
  }, [settings, reset]);

  const taxEnabled = watch("tax_enabled");
  const brandName = watch("brand_name") ?? "Burger Calling";
  const logoUrl = watch("logo_url");
  const printLogoOnReceipt = watch("print_logo_on_receipt") ?? true;
  const footer = watch("receipt_footer") ?? "";
  const taxLabel = watch("tax_label") ?? "GST";
  const taxRate = watch("tax_rate") ?? 0;
  const gstin = watch("gstin") ?? "";
  const sym = watch("currency_symbol") ?? "₹";
  const sampleSubtotal = 250;
  const sampleTax = taxEnabled ? (sampleSubtotal * taxRate) / 100 : 0;
  const sampleTotal = sampleSubtotal + sampleTax;

  return (
    <>
    <AppShell>
      {isLoading ? (
        <div className="flex items-center justify-center py-24 text-stone-500"><Loader2 className="mr-2 h-5 w-5 animate-spin" />Loading global settings...</div>
      ) : (
        <div className="mx-auto max-w-6xl space-y-6 p-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div><h1 className="text-2xl font-bold tracking-tight text-stone-900">Global POS Settings</h1><p className="text-sm text-stone-500">Configure brand identity, thermal roll width, KOT defaults, and GST behavior.</p></div>
            <div className="flex flex-wrap gap-2">
              <Button asChild variant="outline" className="border-orange-300 text-orange-700 hover:bg-orange-50">
                <Link href="/superadmin/backup">
                  <DatabaseBackup className="mr-2 h-4 w-4" />
                  Backup &amp; Restore
                  <ArrowRight className="ml-2 h-4 w-4" />
                </Link>
              </Button>
              <Button asChild variant="outline" className="border-red-300 text-red-700 hover:bg-red-50">
                <Link href="/superadmin/backup?tab=erase">
                  Delete All Data
                </Link>
              </Button>
            </div>
          </div>
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
            <form onSubmit={handleSubmit((v) => updateMutation.mutate({
          brand_name: v.brand_name,
          logo_url: v.logo_url,
          receipt_footer: v.receipt_footer,
          tax_enabled: v.tax_enabled,
          tax_label: v.tax_label,
          tax_rate: v.tax_rate.toFixed(2),
          gstin: v.gstin || null,
          currency_code: v.currency_code,
          currency_symbol: v.currency_symbol,
          date_format: v.date_format,
          timezone: v.timezone,
          printer_width_mode: v.printer_width_mode,
          default_kot_enabled: v.default_kot_enabled,
          print_logo_on_receipt: v.print_logo_on_receipt,
          packing_charge_enabled: v.packing_charge_enabled,
          default_packing_charge: v.default_packing_charge.toFixed(2),
          packing_charge_taxable: v.packing_charge_taxable,
          packing_defaults_json: {
            dine_in: v.packing_dine_in.toFixed(2),
            takeaway: v.packing_takeaway.toFixed(2),
            swiggy: v.packing_swiggy.toFixed(2),
            zomato: v.packing_zomato.toFixed(2),
          },
        }))} className="space-y-6 lg:col-span-2">
              <Card>
                <CardHeader><CardTitle className="text-base">Brand &amp; Thermal Receipt</CardTitle></CardHeader>
                <CardContent className="space-y-4">
                  <div className="space-y-3 rounded-xl border border-stone-200 bg-stone-50/70 p-4 dark:border-stone-800 dark:bg-stone-900">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <Label className="text-sm font-semibold">Business Settings · Branding · Logo Management</Label>
                        <p className="text-xs text-stone-500">
                          PNG, JPG, JPEG, SVG, WEBP (max 5 MB · Recommended 512 × 512 px transparent PNG)
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-md bg-orange-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-orange-700">
                          {uploadLogoMutation.isPending ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <ImagePlus className="h-3.5 w-3.5" />
                          )}
                          {logoUrl ? "Replace Logo" : "Upload Logo"}
                          <input
                            type="file"
                            accept=".png,.jpg,.jpeg,.svg,.webp,image/png,image/jpeg,image/svg+xml,image/webp"
                            className="hidden"
                            onChange={(e) => {
                              const file = e.target.files?.[0];
                              e.target.value = "";
                              if (!file) return;
                              setLogoError(null);
                              if (file.size > 5 * 1024 * 1024) {
                                setLogoError("Logo file exceeds 5 MB maximum size.");
                                return;
                              }
                              uploadLogoMutation.mutate(file, {
                                onSuccess: (updated) => {
                                  setValue("logo_url", updated.logo_url);
                                },
                                onError: (err) => setLogoError(err.detail),
                              });
                            }}
                          />
                        </label>
                        {logoUrl && (
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            className="text-red-600 hover:bg-red-50"
                            disabled={deleteLogoMutation.isPending}
                            onClick={() => {
                              setLogoError(null);
                              deleteLogoMutation.mutate(undefined, {
                                onSuccess: () => setValue("logo_url", null),
                                onError: (err) => setLogoError(err.detail),
                              });
                            }}
                          >
                            <Trash2 className="mr-1 h-3.5 w-3.5" />
                            Delete Logo
                          </Button>
                        )}
                      </div>
                    </div>

                    {logoError && (
                      <p className="rounded border border-red-200 bg-red-50 px-3 py-1.5 text-xs font-medium text-red-700">
                        {logoError}
                      </p>
                    )}

                    <div className="flex flex-wrap items-center gap-4">
                      <div className="flex h-20 w-20 items-center justify-center overflow-hidden rounded-xl border border-stone-200 bg-white p-1.5">
                        {logoUrl ? (
                          <img
                            src={resolveMediaUrl(logoUrl) ?? ""}
                            alt="Business Logo Preview"
                            className="h-full w-full object-contain"
                          />
                        ) : (
                          <span className="text-[11px] text-stone-400">No Logo</span>
                        )}
                      </div>
                      <div className="space-y-0.5 text-xs text-stone-600">
                        <p><strong>File:</strong> {settings?.logo_filename || (logoUrl ? "Active Logo" : "None")}</p>
                        <p>
                          <strong>Uploaded:</strong>{" "}
                          {settings?.logo_uploaded_at
                            ? new Date(settings.logo_uploaded_at).toLocaleString("en-IN")
                            : "—"}
                        </p>
                        <p><strong>Updated By:</strong> {settings?.logo_updated_by || "—"}</p>
                      </div>
                    </div>
                  </div>
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div className="space-y-1.5"><Label>Brand Name</Label><Input {...register("brand_name")} /></div>
                    <div className="space-y-1.5">
                      <Label>Printer Width Mode</Label>
                      <Select value={watch("printer_width_mode")} onValueChange={(v) => setValue("printer_width_mode", v as PrinterWidthMode)}>
                        <SelectTrigger><SelectValue /></SelectTrigger>
                        <SelectContent><SelectItem value="auto">Auto-Detect (Fluid)</SelectItem><SelectItem value="80mm">80mm Thermal Roll</SelectItem><SelectItem value="58mm">58mm Thermal Roll</SelectItem></SelectContent>
                      </Select>
                    </div>
                  </div>
                  <div className="space-y-1.5"><Label>Receipt Footer</Label><Textarea rows={2} {...register("receipt_footer")} /></div>
                  <div className="flex items-center justify-between rounded-lg border border-stone-200 p-3">
                    <div><Label>Default KOT Printing</Label><p className="text-xs text-stone-500">Initialize cashier KOT toggle to ON by default</p></div>
                    <Switch checked={watch("default_kot_enabled")} onCheckedChange={(v) => setValue("default_kot_enabled", v)} />
                  </div>
                  <div className="flex items-center justify-between rounded-lg border border-stone-200 p-3">
                    <div>
                      <Label>Print Logo on Receipt</Label>
                      <p className="text-xs text-stone-500">Display business logo at the top of 58mm / 80mm / PDF receipts</p>
                    </div>
                    <Switch checked={printLogoOnReceipt} onCheckedChange={(v) => setValue("print_logo_on_receipt", v)} />
                  </div>
                </CardContent>
              </Card>
              <Card>
                <CardHeader><CardTitle className="text-base">Tax / GST Configuration</CardTitle></CardHeader>
                <CardContent className="space-y-4">
                  <div className="flex items-center justify-between rounded-lg border border-stone-200 p-3">
                    <div><Label>Enable GST / Tax on Bills</Label><p className="text-xs text-stone-500">Disabled by default in V1.0; hides GST lines when OFF</p></div>
                    <Switch checked={taxEnabled} onCheckedChange={(v) => setValue("tax_enabled", v)} />
                  </div>
                  {taxEnabled && (
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                      <div className="space-y-1.5"><Label>Tax Label</Label><Input {...register("tax_label")} /></div>
                      <div className="space-y-1.5"><Label>Tax Rate (%)</Label><Input type="number" step="0.01" {...register("tax_rate")} /></div>
                      <div className="space-y-1.5"><Label>GSTIN</Label><Input {...register("gstin")} /></div>
                    </div>
                  )}
                </CardContent>
              </Card>
              <Card>
                <CardHeader><CardTitle className="text-base">Charges · Packing Charges</CardTitle></CardHeader>
                <CardContent className="space-y-4">
                  <div className="flex items-center justify-between rounded-lg border border-stone-200 p-3">
                    <div><Label>Enable Packing Charges</Label><p className="text-xs text-stone-500">Allow optional packing charges in POS billing</p></div>
                    <Switch checked={watch("packing_charge_enabled")} onCheckedChange={(v) => setValue("packing_charge_enabled", v)} />
                  </div>
                  <div className="flex items-center justify-between rounded-lg border border-stone-200 p-3">
                    <div><Label>Taxable Packing Charge (Future Ready)</Label><p className="text-xs text-stone-500">Include packing charge in GST taxable base when tax is enabled</p></div>
                    <Switch checked={watch("packing_charge_taxable")} onCheckedChange={(v) => setValue("packing_charge_taxable", v)} />
                  </div>
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                    <div className="space-y-1"><Label className="text-xs">Dine In Default (₹)</Label><Input type="number" min="0" step="1" {...register("packing_dine_in")} /></div>
                    <div className="space-y-1"><Label className="text-xs">Take Away Default (₹)</Label><Input type="number" min="0" step="1" {...register("packing_takeaway")} /></div>
                    <div className="space-y-1"><Label className="text-xs">Swiggy Default (₹)</Label><Input type="number" min="0" step="1" {...register("packing_swiggy")} /></div>
                    <div className="space-y-1"><Label className="text-xs">Zomato Default (₹)</Label><Input type="number" min="0" step="1" {...register("packing_zomato")} /></div>
                  </div>
                </CardContent>
              </Card>
              <Card>
                <CardHeader><CardTitle className="flex items-center gap-2 text-base"><Printer className="h-4 w-4 text-orange-600" />Printer Settings &amp; Test Print</CardTitle></CardHeader>
                <CardContent className="space-y-4">
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <Label className="text-xs">Default Receipt Printer</Label>
                      <Input
                        value={pm.settings.defaultReceiptPrinter}
                        onChange={(e) => updatePrinterSettings({ defaultReceiptPrinter: e.target.value })}
                        placeholder="e.g. Epson TM-T82"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label className="text-xs">Default Report Printer</Label>
                      <Input
                        value={pm.settings.defaultReportPrinter}
                        onChange={(e) => updatePrinterSettings({ defaultReportPrinter: e.target.value })}
                        placeholder="e.g. System Default / PDF"
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <Label className="text-xs">Printer Connection / Driver (Future-Ready)</Label>
                      <Select
                        value={pm.settings.driverType}
                        onValueChange={(v) => updatePrinterSettings({ driverType: v as PrinterDriverType })}
                      >
                        <SelectTrigger><SelectValue /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value="browser">Browser Print Engine (Active)</SelectItem>
                          <SelectItem value="webusb">WebUSB Thermal (Future)</SelectItem>
                          <SelectItem value="network">Network / IP ESC-POS (Future)</SelectItem>
                          <SelectItem value="bluetooth">Bluetooth Thermal (Future)</SelectItem>
                          <SelectItem value="desktop_agent">Local Print Bridge Agent (Future)</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="space-y-1.5">
                      <Label className="text-xs">Terminal Paper Width</Label>
                      <Select
                        value={pm.settings.paperWidth}
                        onValueChange={(v) => {
                          updatePrinterSettings({ paperWidth: v as PrinterWidthMode });
                          setValue("printer_width_mode", v as PrinterWidthMode);
                        }}
                      >
                        <SelectTrigger><SelectValue /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value="80mm">80 mm Thermal</SelectItem>
                          <SelectItem value="58mm">58 mm Thermal</SelectItem>
                          <SelectItem value="auto">Auto-Detect</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                  </div>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                    <div className="flex items-center justify-between rounded-lg border border-stone-200 p-2.5">
                      <span className="text-xs font-medium">Auto Print Billing</span>
                      <Switch
                        checked={pm.settings.autoPrintAfterBilling}
                        onCheckedChange={(v) => updatePrinterSettings({ autoPrintAfterBilling: v })}
                      />
                    </div>
                    <div className="flex items-center justify-between rounded-lg border border-stone-200 p-2.5">
                      <span className="text-xs font-medium">Auto Print KOT</span>
                      <Switch
                        checked={pm.settings.autoPrintKot}
                        onCheckedChange={(v) => updatePrinterSettings({ autoPrintKot: v })}
                      />
                    </div>
                    <div className="flex items-center justify-between rounded-lg border border-stone-200 p-2.5">
                      <span className="text-xs font-medium">Print Preview Default</span>
                      <Switch
                        checked={pm.settings.printPreviewDefault}
                        onCheckedChange={(v) => updatePrinterSettings({ printPreviewDefault: v })}
                      />
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-stone-100 pt-3">
                    <div className="text-xs">
                      {testPrintStatus && (
                        <span className={testPrintStatus.ok ? "font-medium text-emerald-700" : "font-medium text-red-600"}>
                          {testPrintStatus.msg}
                        </span>
                      )}
                    </div>
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => {
                        const sample: OrderReceiptPayload = {
                          cashier_name: "Super Admin (Test)",
                          is_duplicate: false,
                          receipt_settings: {
                            brand_name: brandName,
                            logo_url: logoUrl ?? null,
                            print_logo_on_receipt: printLogoOnReceipt,
                            receipt_footer: footer || "Test Print Successful!",
                            tax_enabled: taxEnabled,
                            tax_label: taxLabel,
                            tax_rate: String(taxRate),
                            gstin: gstin || null,
                            currency_symbol: sym,
                            printer_width_mode: pm.settings.paperWidth,
                            outlet_name: "Test Terminal",
                            outlet_code: "TEST",
                            outlet_address: "Printer Calibration Check",
                            outlet_phone: "0000000000",
                          },
                          order: {
                            id: "test-print",
                            bill_number: "TEST-0001",
                            bill_date: new Date().toISOString().slice(0, 10),
                            daily_sequence: 1,
                            franchise_id: "test",
                            cashier_id: "test",
                            customer_id: null,
                            order_type: "dine_in",
                            order_source: "dine_in",
                            external_order_number: null,
                            customer_name_snapshot: "Test Customer",
                            table_number: "T-01",
                            payment_mode: "cash",
                            subtotal: "250.00",
                            packing_charge: "0.00",
                            delivery_charge: "0.00",
                            service_charge: "0.00",
                            coupon_id: null,
                            coupon_code: null,
                            coupon_discount: "0.00",
                            discount_amount: "0.00",
                            tax_amount: sampleTax.toFixed(2),
                            grand_total: sampleTotal.toFixed(2),
                            kot_printed: false,
                            reprint_count: 0,
                            status: "completed",
                            created_at: new Date().toISOString(),
                            customer: null,
                            items: [
                              {
                                id: "item-1",
                                product_id: "p1",
                                product_name_snapshot: "Crispy Veg Burger (Test)",
                                unit_price: "125.00",
                                quantity: 2,
                                line_total: "250.00",
                              },
                            ],
                          },
                        };
                        setTestReceipt(sample);
                        const res = executePrintJob({
                          billNumber: "TEST-0001",
                          jobType: "test",
                          printedBy: "Super Admin",
                          receiptPayload: sample,
                        });
                        setTestPrintStatus(
                          res.ok
                            ? { ok: true, msg: `Test print sent to ${pm.settings.defaultReceiptPrinter}` }
                            : { ok: false, msg: res.error ?? "Test print failed" }
                        );
                      }}
                    >
                      <Printer className="mr-2 h-4 w-4" />
                      Test Print
                    </Button>
                  </div>
                </CardContent>
              </Card>
              <div className="flex items-center justify-end gap-3">
                {updateMutation.isSuccess && <span className="text-sm font-medium text-emerald-700">Settings saved &amp; audited.</span>}
                <Button type="submit" disabled={updateMutation.isPending} className="bg-orange-600 hover:bg-orange-700">
                  {updateMutation.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
                  Save Global Settings
                </Button>
              </div>
            </form>
            <Card className="h-fit border-stone-300 bg-stone-50">
              <CardHeader><CardTitle className="text-sm uppercase tracking-wider text-stone-600">Live Thermal Receipt Preview</CardTitle></CardHeader>
              <CardContent>
                <div className="mx-auto max-w-[72mm] rounded border border-stone-300 bg-white p-4 font-mono text-xs text-black shadow-sm">
                  <div className="text-center">
                    {printLogoOnReceipt && logoUrl && (
                      <img
                        src={resolveMediaUrl(logoUrl) ?? ""}
                        alt={brandName}
                        className="mx-auto mb-1 max-h-10 max-w-[40mm] w-auto object-contain"
                      />
                    )}
                    <p className="text-sm font-bold uppercase">{brandName}</p><p className="text-[10px]">Sample Outlet (A)</p>{taxEnabled && gstin && <p className="text-[10px]">GSTIN: {gstin}</p>}</div>
                  <div className="my-2 border-t border-dashed border-black" />
                  <div className="flex justify-between"><span>2x Crispy Veg Burger</span><span>{sym}250.00</span></div>
                  <div className="my-2 border-t border-dashed border-black" />
                  <div className="flex justify-between"><span>Subtotal</span><span>{sym}250.00</span></div>
                  {taxEnabled && <div className="flex justify-between"><span>{taxLabel} ({taxRate}%)</span><span>{sym}{sampleTax.toFixed(2)}</span></div>}
                  <div className="mt-1 flex justify-between border-t border-dashed border-black pt-1 font-bold"><span>GRAND TOTAL</span><span>{sym}{sampleTotal.toFixed(2)}</span></div>
                  <div className="my-2 border-t border-dashed border-black" />
                  <p className="text-center text-[10px]">{footer}</p>
                </div>
              </CardContent>
            </Card>
          </div>
        </div>
      )}
    </AppShell>
    <ThermalPrintPortal receipt={testReceipt} includeKot={false} />
    </>
  );
}
