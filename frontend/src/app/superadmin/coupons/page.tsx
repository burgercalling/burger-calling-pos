"use client";

import { Plus, Tag, Trash2 } from "lucide-react";
import { useState } from "react";

import { AppShell } from "@/components/layout/app-shell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useCoupons, useCreateCoupon, useDeleteCoupon, useUpdateCoupon } from "@/hooks/use-pos";
import { formatINR } from "@/types/menu";
import type { CouponType } from "@/types/pos";

export default function SuperAdminCouponsPage() {
  const couponsQuery = useCoupons(false);
  const createMutation = useCreateCoupon();
  const updateMutation = useUpdateCoupon();
  const deleteMutation = useDeleteCoupon();

  const [open, setOpen] = useState(false);
  const [code, setCode] = useState("");
  const [description, setDescription] = useState("");
  const [couponType, setCouponType] = useState<CouponType>("percentage");
  const [discountValue, setDiscountValue] = useState("10");
  const [maxDiscount, setMaxDiscount] = useState("");
  const [minBill, setMinBill] = useState("0");
  const [usageLimit, setUsageLimit] = useState("");
  const [perCustomerLimit, setPerCustomerLimit] = useState("");
  const [sources, setSources] = useState<string[]>([]);
  const [err, setErr] = useState<string | null>(null);

  const toggleSource = (src: string) => {
    setSources((prev) => (prev.includes(src) ? prev.filter((s) => s !== src) : [...prev, src]));
  };

  const handleCreate = () => {
    setErr(null);
    createMutation.mutate(
      {
        code: code.trim().toUpperCase(),
        description: description.trim() || null,
        coupon_type: couponType,
        discount_value: discountValue || "0",
        max_discount: maxDiscount ? maxDiscount : null,
        min_bill_amount: minBill || "0",
        usage_limit: usageLimit ? Number.parseInt(usageLimit, 10) : null,
        per_customer_limit: perCustomerLimit ? Number.parseInt(perCustomerLimit, 10) : null,
        applicable_order_sources: sources,
        is_active: true,
      },
      {
        onSuccess: () => {
          setOpen(false);
          setCode("");
          setDescription("");
          setMaxDiscount("");
          setUsageLimit("");
          setPerCustomerLimit("");
          setSources([]);
        },
        onError: (e) => setErr(e.detail),
      }
    );
  };

  return (
    <AppShell>
      <div className="mx-auto max-w-6xl space-y-6 p-4 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-stone-900 dark:text-stone-100">
              Promo Codes &amp; Coupons
            </h1>
            <p className="text-sm text-stone-500">
              Create percentage, flat, free-item, Buy X Get Y, and combo promotions across outlets and channels.
            </p>
          </div>
          <Button type="button" onClick={() => setOpen(true)} className="bg-orange-600 hover:bg-orange-700">
            <Plus className="mr-2 h-4 w-4" />
            Create Coupon
          </Button>
        </div>

        <Card>
          <CardContent className="overflow-x-auto p-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Code</TableHead>
                  <TableHead>Type</TableHead>
                  <TableHead>Discount</TableHead>
                  <TableHead>Min Bill</TableHead>
                  <TableHead>Usage</TableHead>
                  <TableHead>Channels</TableHead>
                  <TableHead>Active</TableHead>
                  <TableHead className="text-right">Action</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {(couponsQuery.data ?? []).length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={8} className="py-10 text-center text-sm text-stone-500">
                      No promo codes created yet.
                    </TableCell>
                  </TableRow>
                ) : (
                  (couponsQuery.data ?? []).map((c) => (
                    <TableRow key={c.id}>
                      <TableCell>
                        <div className="flex items-center gap-1.5 font-mono font-bold text-orange-700">
                          <Tag className="h-3.5 w-3.5" />
                          {c.code}
                        </div>
                        {c.description && <p className="text-xs text-stone-500">{c.description}</p>}
                      </TableCell>
                      <TableCell><Badge variant="outline" className="uppercase">{c.coupon_type.replace("_", " ")}</Badge></TableCell>
                      <TableCell className="text-xs font-semibold">
                        {c.coupon_type === "percentage" ? `${c.discount_value}%` : formatINR(c.discount_value)}
                        {c.max_discount ? ` (max ${formatINR(c.max_discount)})` : ""}
                      </TableCell>
                      <TableCell className="text-xs">{formatINR(c.min_bill_amount)}</TableCell>
                      <TableCell className="font-mono text-xs">
                        {c.used_count} / {c.usage_limit ?? "∞"}
                      </TableCell>
                      <TableCell className="text-xs">
                        {c.applicable_order_sources.length === 0 ? "All" : c.applicable_order_sources.join(", ")}
                      </TableCell>
                      <TableCell>
                        <Switch
                          checked={c.is_active}
                          onCheckedChange={(checked) => updateMutation.mutate({ id: c.id, payload: { is_active: checked } })}
                        />
                      </TableCell>
                      <TableCell className="text-right">
                        <Button
                          type="button"
                          size="icon"
                          variant="ghost"
                          className="text-red-600 hover:bg-red-50"
                          onClick={() => deleteMutation.mutate(c.id)}
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </CardContent>
        </Card>

        <Dialog open={open} onOpenChange={setOpen}>
          <DialogContent className="sm:max-w-lg">
            <DialogHeader><DialogTitle>Create Promo Coupon</DialogTitle></DialogHeader>
            <div className="space-y-3">
              {err && <div className="rounded border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">{err}</div>}
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label className="text-xs">Coupon Code *</Label>
                  <Input value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder="WELCOME50" className="font-mono uppercase" />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Coupon Type</Label>
                  <Select value={couponType} onValueChange={(v) => setCouponType(v as CouponType)}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="percentage">Percentage (%)</SelectItem>
                      <SelectItem value="flat">Flat Amount (₹)</SelectItem>
                      <SelectItem value="free_item">Free Item</SelectItem>
                      <SelectItem value="buy_x_get_y">Buy X Get Y</SelectItem>
                      <SelectItem value="combo">Combo Offer</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Description</Label>
                <Input value={description} onChange={(e) => setDescription(e.target.value)} placeholder="50% OFF up to ₹100 on min bill ₹299" />
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div className="space-y-1">
                  <Label className="text-xs">{couponType === "percentage" ? "Discount %" : "Discount ₹"}</Label>
                  <Input type="number" min="0" value={discountValue} onChange={(e) => setDiscountValue(e.target.value)} />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Max Discount ₹</Label>
                  <Input type="number" min="0" value={maxDiscount} onChange={(e) => setMaxDiscount(e.target.value)} placeholder="Optional" />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Min Bill ₹</Label>
                  <Input type="number" min="0" value={minBill} onChange={(e) => setMinBill(e.target.value)} />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label className="text-xs">Total Usage Limit</Label>
                  <Input type="number" min="1" value={usageLimit} onChange={(e) => setUsageLimit(e.target.value)} placeholder="Unlimited" />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Per Customer Limit</Label>
                  <Input type="number" min="1" value={perCustomerLimit} onChange={(e) => setPerCustomerLimit(e.target.value)} placeholder="Unlimited" />
                </div>
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs">Applicable Order Sources (leave unchecked for All)</Label>
                <div className="flex flex-wrap gap-2">
                  {[
                    { key: "dine_in", label: "Dine In" },
                    { key: "takeaway", label: "Take Away" },
                    { key: "swiggy", label: "Swiggy" },
                    { key: "zomato", label: "Zomato" },
                  ].map((s) => (
                    <Button
                      key={s.key}
                      type="button"
                      size="sm"
                      variant={sources.includes(s.key) ? "default" : "outline"}
                      onClick={() => toggleSource(s.key)}
                    >
                      {s.label}
                    </Button>
                  ))}
                </div>
              </div>
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
              <Button type="button" onClick={handleCreate} disabled={!code.trim() || createMutation.isPending} className="bg-orange-600 hover:bg-orange-700">
                Save Coupon
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>
    </AppShell>
  );
}
