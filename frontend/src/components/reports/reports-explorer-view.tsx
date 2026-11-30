"use client";

import { Download, FileSpreadsheet, Printer, Search } from "lucide-react";
import { useMemo, useState } from "react";

import { PrintReportFooter, PrintReportHeader } from "@/components/print/print-report-chrome";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import {
  getReportCsvUrl,
  getReportXlsxUrl,
  useCashierPerformanceReport,
  useCategorySalesReport,
  useCouponsReport,
  useCustomersReport,
  useDailySalesReport,
  useHourlySalesReport,
  useInventoryReport,
  useMarketplaceSettlementReport,
  useMonthlySalesReport,
  useOrderSourceSalesReport,
  useOrdersTimelineReport,
  usePackingChargesReport,
  usePaymentBySourceReport,
  usePaymentSalesReport,
  useProductSalesReport,
  useSlowMovingProductsReport,
  useStockRequestReport,
} from "@/hooks/use-analytics";
import { useDebounce } from "@/hooks/use-debounce";
import { useFranchises } from "@/hooks/use-franchises";
import { printBusinessReport } from "@/lib/print";
import { formatINR } from "@/types/menu";
import { ORDER_SOURCE_LABELS } from "@/types/pos";

type ReportTab =
  | "daily-sales"
  | "monthly-sales"
  | "order-source-sales"
  | "payment-by-source"
  | "marketplace-settlement"
  | "packing-charges"
  | "hourly-sales"
  | "category-sales"
  | "product-sales"
  | "slow-moving-products"
  | "payment-sales"
  | "cashier-performance"
  | "customers"
  | "coupons"
  | "orders"
  | "inventory"
  | "stock-requests";

const TABS: { key: ReportTab; label: string }[] = [
  { key: "daily-sales", label: "Daily Sales" },
  { key: "monthly-sales", label: "Monthly Sales" },
  { key: "order-source-sales", label: "Order Sources" },
  { key: "payment-by-source", label: "Payment by Source" },
  { key: "marketplace-settlement", label: "Settlement" },
  { key: "packing-charges", label: "Packing Charges" },
  { key: "hourly-sales", label: "Peak Hours" },
  { key: "category-sales", label: "Categories" },
  { key: "product-sales", label: "Best Selling" },
  { key: "slow-moving-products", label: "Slow Moving" },
  { key: "payment-sales", label: "Payment Mix" },
  { key: "cashier-performance", label: "Cashiers" },
  { key: "customers", label: "Customers" },
  { key: "coupons", label: "Coupons" },
  { key: "orders", label: "Orders Timeline" },
  { key: "inventory", label: "Inventory" },
  { key: "stock-requests", label: "Stock Requests" },
];

export function ReportsExplorerView({ mode }: { mode: "superadmin" | "owner" }) {
  const isSuperAdmin = mode === "superadmin";
  const today = new Date().toISOString().slice(0, 10);
  const thirtyDaysAgo = new Date(Date.now() - 29 * 86_400_000).toISOString().slice(0, 10);

  const [activeTab, setActiveTab] = useState<ReportTab>("daily-sales");
  const [startDate, setStartDate] = useState(thirtyDaysAgo);
  const [endDate, setEndDate] = useState(today);
  const [franchiseId, setFranchiseId] = useState<string>("all");
  const [orderSourceFilter, setOrderSourceFilter] = useState<string>("all");
  const [packingGroupBy, setPackingGroupBy] = useState<"daily" | "monthly" | "source" | "cashier" | "outlet">("daily");
  const [searchText, setSearchText] = useState("");
  const debouncedSearch = useDebounce(searchText, 250);

  const franchisesQuery = useFranchises({ is_active: true, page_size: 100 });
  const filterParams = {
    start_date: startDate,
    end_date: endDate,
    franchise_id: isSuperAdmin && franchiseId !== "all" ? franchiseId : undefined,
    order_source: orderSourceFilter !== "all" ? orderSourceFilter : undefined,
    group_by: activeTab === "packing-charges" ? packingGroupBy : undefined,
    search: debouncedSearch || undefined,
  };

  const dailyQuery = useDailySalesReport(filterParams, activeTab === "daily-sales");
  const monthlyQuery = useMonthlySalesReport(filterParams, activeTab === "monthly-sales");
  const orderSourceQuery = useOrderSourceSalesReport(filterParams, activeTab === "order-source-sales");
  const payBySourceQuery = usePaymentBySourceReport(filterParams, activeTab === "payment-by-source");
  const settlementQuery = useMarketplaceSettlementReport(filterParams, activeTab === "marketplace-settlement");
  const packingQuery = usePackingChargesReport(filterParams, activeTab === "packing-charges");
  const hourlyQuery = useHourlySalesReport(filterParams, activeTab === "hourly-sales");
  const categoryQuery = useCategorySalesReport(filterParams, activeTab === "category-sales");
  const productQuery = useProductSalesReport(filterParams, activeTab === "product-sales");
  const slowQuery = useSlowMovingProductsReport(filterParams, activeTab === "slow-moving-products");
  const paymentQuery = usePaymentSalesReport(filterParams, activeTab === "payment-sales");
  const cashierQuery = useCashierPerformanceReport(filterParams, activeTab === "cashier-performance");
  const customersQuery = useCustomersReport(filterParams, activeTab === "customers");
  const couponsQuery = useCouponsReport(filterParams, activeTab === "coupons");
  const ordersQuery = useOrdersTimelineReport(filterParams, activeTab === "orders");
  const inventoryQuery = useInventoryReport(filterParams, activeTab === "inventory");
  const stockReqQuery = useStockRequestReport(filterParams, activeTab === "stock-requests");

  const maxDailyNet = useMemo(
    () => Math.max(1, ...(dailyQuery.data ?? []).map((r) => Number.parseFloat(r.net_sales) || 0)),
    [dailyQuery.data]
  );

  return (
    <div className="mx-auto max-w-7xl space-y-6 p-4 sm:p-6">
      <PrintReportHeader
        reportName={TABS.find((t) => t.key === activeTab)?.label ?? "Business Report"}
        filtersSummary={`Date Range: ${startDate} to ${endDate}${isSuperAdmin ? ` · Outlet: ${franchiseId === "all" ? "All Outlets" : franchiseId}` : ""}`}
      />
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-stone-900 dark:text-stone-100">
            Analytics &amp; Financial Reports
          </h1>
          <p className="text-sm text-stone-500">
            Complete V1.2 reporting suite: Channel Payments, Marketplace Settlements, Packing Charges, Coupons, Customers &amp; Cashiers.
          </p>
        </div>
        <div className="no-print flex flex-wrap gap-2">
          <Button type="button" variant="outline" onClick={() => printBusinessReport()}>
            <Printer className="mr-1.5 h-4 w-4" />
            Print / PDF
          </Button>
          <Button
            type="button"
            variant="outline"
            onClick={() => window.open(getReportXlsxUrl(activeTab, filterParams), "_blank", "noopener")}
          >
            <FileSpreadsheet className="mr-1.5 h-4 w-4 text-emerald-700" />
            Export Excel
          </Button>
          <Button
            type="button"
            onClick={() => window.open(getReportCsvUrl(activeTab, filterParams), "_blank", "noopener")}
            className="bg-orange-600 hover:bg-orange-700"
          >
            <Download className="mr-1.5 h-4 w-4" />
            Export CSV
          </Button>
        </div>
      </div>

      <div className="no-print flex flex-wrap items-center gap-3 rounded-xl border border-stone-200 bg-white p-3.5 dark:border-stone-800 dark:bg-stone-900">
        <div className="flex items-center gap-2">
          <span className="text-xs font-medium text-stone-500">From</span>
          <Input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} className="w-36" />
        </div>
        <div className="flex items-center gap-2">
          <span className="text-xs font-medium text-stone-500">To</span>
          <Input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} className="w-36" />
        </div>
        <Select value={orderSourceFilter} onValueChange={setOrderSourceFilter}>
          <SelectTrigger className="w-40"><SelectValue placeholder="All Sources" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Sources</SelectItem>
            <SelectItem value="dine_in">Dine In</SelectItem>
            <SelectItem value="takeaway">Take Away</SelectItem>
            <SelectItem value="swiggy">Swiggy</SelectItem>
            <SelectItem value="zomato">Zomato</SelectItem>
          </SelectContent>
        </Select>
        {isSuperAdmin && (
          <Select value={franchiseId} onValueChange={setFranchiseId}>
            <SelectTrigger className="w-full sm:w-52"><SelectValue placeholder="All Outlets" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Outlets</SelectItem>
              {(franchisesQuery.data?.items ?? []).map((f) => (
                <SelectItem key={f.id} value={f.id}>[{f.outlet_code}] {f.name}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
        <div className="relative min-w-[180px] flex-1">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-stone-400" />
          <Input
            value={searchText}
            onChange={(e) => setSearchText(e.target.value)}
            placeholder="Search bill #, customer..."
            className="pl-8"
          />
        </div>
      </div>

      <div className="no-print flex flex-wrap gap-1.5">
        {TABS.map((t) => (
          <Button
            key={t.key}
            type="button"
            size="sm"
            variant={activeTab === t.key ? "default" : "outline"}
            className={activeTab === t.key ? "bg-stone-900 hover:bg-stone-800" : ""}
            onClick={() => setActiveTab(t.key)}
          >
            {t.label}
          </Button>
        ))}
      </div>

      {activeTab === "daily-sales" && (
        <div className="space-y-4">
          {dailyQuery.data && dailyQuery.data.length > 0 && (
            <Card>
              <CardHeader><CardTitle className="text-base">Daily Net Sales Trend</CardTitle></CardHeader>
              <CardContent className="space-y-2">
                {dailyQuery.data.slice(0, 14).map((row) => {
                  const pct = Math.round(((Number.parseFloat(row.net_sales) || 0) / maxDailyNet) * 100);
                  return (
                    <div key={row.bill_date} className="flex items-center gap-3 text-xs">
                      <span className="w-24 font-mono text-stone-600">{row.bill_date}</span>
                      <div className="h-3 flex-1 overflow-hidden rounded-full bg-stone-100">
                        <div className="h-full rounded-full bg-orange-500" style={{ width: `${pct}%` }} />
                      </div>
                      <span className="w-28 text-right font-semibold">{formatINR(row.net_sales)}</span>
                    </div>
                  );
                })}
              </CardContent>
            </Card>
          )}
          <Card>
            <CardContent className="overflow-x-auto p-0">
              {dailyQuery.isLoading ? (
                <div className="space-y-2 p-4"><Skeleton className="h-10 w-full" /><Skeleton className="h-10 w-full" /></div>
              ) : (
                <Table>
                  <TableHeader><TableRow><TableHead>Date</TableHead><TableHead>Orders</TableHead><TableHead>Gross Sales</TableHead><TableHead>Discounts</TableHead><TableHead className="text-right">Net Sales</TableHead></TableRow></TableHeader>
                  <TableBody>
                    {(dailyQuery.data ?? []).map((r) => (
                      <TableRow key={r.bill_date}><TableCell className="font-mono">{r.bill_date}</TableCell><TableCell>{r.order_count}</TableCell><TableCell>{formatINR(r.gross_sales)}</TableCell><TableCell>{formatINR(r.discounts)}</TableCell><TableCell className="text-right font-bold">{formatINR(r.net_sales)}</TableCell></TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </CardContent>
          </Card>
        </div>
      )}

      {activeTab === "monthly-sales" && (
        <Card><CardContent className="overflow-x-auto p-0"><Table><TableHeader><TableRow><TableHead>Month</TableHead><TableHead>Orders</TableHead><TableHead>Revenue</TableHead><TableHead className="text-right">MoM Growth</TableHead></TableRow></TableHeader><TableBody>{(monthlyQuery.data ?? []).map((r) => <TableRow key={r.month}><TableCell className="font-mono">{r.month}</TableCell><TableCell>{r.order_count}</TableCell><TableCell className="font-semibold">{formatINR(r.revenue)}</TableCell><TableCell className="text-right">{r.growth_percent !== null ? `${r.growth_percent}%` : "—"}</TableCell></TableRow>)}</TableBody></Table></CardContent></Card>
      )}

      {activeTab === "order-source-sales" && (
        <Card>
          <CardContent className="space-y-4 p-6">
            {(orderSourceQuery.data ?? []).map((r) => (
              <div key={r.order_source} className="space-y-1.5">
                <div className="flex justify-between text-sm">
                  <span className="font-semibold uppercase">{ORDER_SOURCE_LABELS[r.order_source] ?? r.order_source} ({r.order_count} orders)</span>
                  <span className="font-bold">{formatINR(r.total_amount)} ({r.share_percent}%)</span>
                </div>
                <div className="h-3 overflow-hidden rounded-full bg-stone-100"><div className="h-full rounded-full bg-orange-600" style={{ width: `${r.share_percent}%` }} /></div>
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      {activeTab === "payment-by-source" && (
        <Card><CardContent className="overflow-x-auto p-0"><Table><TableHeader><TableRow><TableHead>Order Source</TableHead><TableHead>Payment Method</TableHead><TableHead>Orders</TableHead><TableHead className="text-right">Total Amount</TableHead></TableRow></TableHeader><TableBody>{(payBySourceQuery.data ?? []).map((r, i) => <TableRow key={`${r.order_source}-${r.payment_mode}-${i}`}><TableCell className="font-semibold uppercase">{ORDER_SOURCE_LABELS[r.order_source] ?? r.order_source}</TableCell><TableCell><Badge variant="outline" className="uppercase">{r.payment_mode}</Badge></TableCell><TableCell>{r.order_count}</TableCell><TableCell className="text-right font-bold">{formatINR(r.total_amount)}</TableCell></TableRow>)}</TableBody></Table></CardContent></Card>
      )}

      {activeTab === "marketplace-settlement" && (
        <Card><CardContent className="overflow-x-auto p-0"><Table><TableHeader><TableRow><TableHead>Channel</TableHead><TableHead>Orders</TableHead><TableHead>Gross Sales</TableHead><TableHead>Packing</TableHead><TableHead>Discounts</TableHead><TableHead>Coupons</TableHead><TableHead className="text-right">Net Sales</TableHead></TableRow></TableHeader><TableBody>{(settlementQuery.data ?? []).map((r) => <TableRow key={r.order_source}><TableCell className="font-semibold uppercase">{ORDER_SOURCE_LABELS[r.order_source] ?? r.order_source}</TableCell><TableCell>{r.total_orders}</TableCell><TableCell>{formatINR(r.gross_sales)}</TableCell><TableCell>{formatINR(r.packing_charges)}</TableCell><TableCell>{formatINR(r.discounts)}</TableCell><TableCell>{formatINR(r.coupon_discounts)}</TableCell><TableCell className="text-right font-bold text-emerald-700">{formatINR(r.net_sales)}</TableCell></TableRow>)}</TableBody></Table></CardContent></Card>
      )}

      {activeTab === "packing-charges" && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-stone-200 bg-white p-4 dark:border-stone-800 dark:bg-stone-900">
            <div>
              <p className="text-xs font-semibold uppercase text-stone-500">Total Packing Charges Collected</p>
              <p className="text-2xl font-extrabold text-orange-700">
                {formatINR((packingQuery.data ?? []).reduce((acc, r) => acc + (Number.parseFloat(r.packing_charges) || 0), 0))}
              </p>
            </div>
            <div className="no-print flex flex-wrap gap-1.5">
              {(
                [
                  { key: "daily", label: "Daily" },
                  { key: "monthly", label: "Monthly" },
                  { key: "source", label: "By Source" },
                  { key: "cashier", label: "By Cashier" },
                  { key: "outlet", label: "By Outlet" },
                ] as const
              ).map((g) => (
                <Button
                  key={g.key}
                  type="button"
                  size="sm"
                  variant={packingGroupBy === g.key ? "default" : "outline"}
                  onClick={() => setPackingGroupBy(g.key)}
                >
                  {g.label}
                </Button>
              ))}
            </div>
          </div>
          <Card><CardContent className="overflow-x-auto p-0"><Table><TableHeader><TableRow><TableHead>Period</TableHead><TableHead>Outlet</TableHead><TableHead>Order Source</TableHead><TableHead>Cashier</TableHead><TableHead>Orders</TableHead><TableHead className="text-right">Packing Collected</TableHead></TableRow></TableHeader><TableBody>{(packingQuery.data ?? []).map((r, i) => <TableRow key={`${r.period}-${r.outlet_code}-${r.order_source}-${r.cashier_name}-${i}`}><TableCell className="font-mono text-xs">{r.period}</TableCell><TableCell>{r.outlet_code}</TableCell><TableCell className="uppercase">{ORDER_SOURCE_LABELS[r.order_source] ?? r.order_source}</TableCell><TableCell>{r.cashier_name}</TableCell><TableCell>{r.order_count}</TableCell><TableCell className="text-right font-bold">{formatINR(r.packing_charges)}</TableCell></TableRow>)}</TableBody></Table></CardContent></Card>
        </div>
      )}

      {activeTab === "hourly-sales" && (
        <Card><CardContent className="overflow-x-auto p-0"><Table><TableHeader><TableRow><TableHead>Hour Slot</TableHead><TableHead>Orders</TableHead><TableHead className="text-right">Revenue</TableHead></TableRow></TableHeader><TableBody>{(hourlyQuery.data ?? []).map((r) => <TableRow key={r.hour_of_day}><TableCell className="font-mono">{r.hour_label}</TableCell><TableCell>{r.order_count}</TableCell><TableCell className="text-right font-bold">{formatINR(r.revenue)}</TableCell></TableRow>)}</TableBody></Table></CardContent></Card>
      )}

      {activeTab === "category-sales" && (
        <Card><CardContent className="overflow-x-auto p-0"><Table><TableHeader><TableRow><TableHead>Category</TableHead><TableHead>Qty Sold</TableHead><TableHead className="text-right">Revenue</TableHead></TableRow></TableHeader><TableBody>{(categoryQuery.data ?? []).map((r) => <TableRow key={r.category_id}><TableCell className="font-medium">{r.category_name}</TableCell><TableCell>{r.qty_sold}</TableCell><TableCell className="text-right font-bold">{formatINR(r.total_revenue)}</TableCell></TableRow>)}</TableBody></Table></CardContent></Card>
      )}

      {activeTab === "product-sales" && (
        <Card><CardContent className="overflow-x-auto p-0"><Table><TableHeader><TableRow><TableHead>Product</TableHead><TableHead>Category</TableHead><TableHead>Type</TableHead><TableHead>Qty Sold</TableHead><TableHead className="text-right">Total Revenue</TableHead></TableRow></TableHeader><TableBody>{(productQuery.data ?? []).map((r) => <TableRow key={r.product_id}><TableCell className="font-medium">{r.product_name}</TableCell><TableCell>{r.category_name}</TableCell><TableCell><Badge variant="outline" className="uppercase">{r.item_type}</Badge></TableCell><TableCell>{r.qty_sold}</TableCell><TableCell className="text-right font-bold">{formatINR(r.total_revenue)}</TableCell></TableRow>)}</TableBody></Table></CardContent></Card>
      )}

      {activeTab === "slow-moving-products" && (
        <Card><CardContent className="overflow-x-auto p-0"><Table><TableHeader><TableRow><TableHead>Product</TableHead><TableHead>Category</TableHead><TableHead>Menu Price</TableHead><TableHead>Qty Sold</TableHead><TableHead className="text-right">Revenue</TableHead></TableRow></TableHeader><TableBody>{(slowQuery.data ?? []).map((r) => <TableRow key={r.product_id}><TableCell className="font-medium">{r.product_name}</TableCell><TableCell>{r.category_name}</TableCell><TableCell>{formatINR(r.price)}</TableCell><TableCell><Badge variant={r.qty_sold === 0 ? "destructive" : "outline"}>{r.qty_sold}</Badge></TableCell><TableCell className="text-right font-semibold">{formatINR(r.total_revenue)}</TableCell></TableRow>)}</TableBody></Table></CardContent></Card>
      )}

      {activeTab === "payment-sales" && (
        <Card><CardContent className="space-y-4 p-6">{(paymentQuery.data ?? []).map((r) => (<div key={r.payment_mode} className="space-y-1.5"><div className="flex justify-between text-sm"><span className="font-semibold uppercase">{r.payment_mode} ({r.order_count} orders)</span><span className="font-bold">{formatINR(r.total_amount)} ({r.share_percent}%)</span></div><div className="h-3 overflow-hidden rounded-full bg-stone-100"><div className="h-full rounded-full bg-emerald-600" style={{ width: `${r.share_percent}%` }} /></div></div>))}</CardContent></Card>
      )}

      {activeTab === "cashier-performance" && (
        <Card><CardContent className="overflow-x-auto p-0"><Table><TableHeader><TableRow><TableHead>Cashier</TableHead><TableHead>Username</TableHead><TableHead>Bills Created</TableHead><TableHead>Avg Bill</TableHead><TableHead className="text-right">Total Revenue</TableHead></TableRow></TableHeader><TableBody>{(cashierQuery.data ?? []).map((r) => <TableRow key={r.cashier_id}><TableCell className="font-medium">{r.cashier_name}</TableCell><TableCell className="font-mono text-xs">{r.username}</TableCell><TableCell>{r.bills_created}</TableCell><TableCell>{formatINR(r.average_bill)}</TableCell><TableCell className="text-right font-bold">{formatINR(r.total_revenue)}</TableCell></TableRow>)}</TableBody></Table></CardContent></Card>
      )}

      {activeTab === "customers" && (
        <Card><CardContent className="overflow-x-auto p-0"><Table><TableHeader><TableRow><TableHead>Customer</TableHead><TableHead>Phone</TableHead><TableHead>Outlet</TableHead><TableHead>Segment</TableHead><TableHead>Orders</TableHead><TableHead className="text-right">Total Spent</TableHead></TableRow></TableHeader><TableBody>{(customersQuery.data ?? []).map((r) => <TableRow key={r.customer_id}><TableCell className="font-medium">{r.name ?? "Guest"}</TableCell><TableCell className="font-mono text-xs">{r.phone}</TableCell><TableCell>{r.outlet_code}</TableCell><TableCell><Badge variant="outline">{r.customer_type}</Badge></TableCell><TableCell>{r.total_orders}</TableCell><TableCell className="text-right font-bold">{formatINR(r.total_spent)}</TableCell></TableRow>)}</TableBody></Table></CardContent></Card>
      )}

      {activeTab === "coupons" && (
        <Card><CardContent className="overflow-x-auto p-0"><Table><TableHeader><TableRow><TableHead>Coupon Code</TableHead><TableHead>Type</TableHead><TableHead>Uses</TableHead><TableHead>Total Discount Given</TableHead><TableHead className="text-right">Revenue Impact</TableHead></TableRow></TableHeader><TableBody>{(couponsQuery.data ?? []).map((r) => <TableRow key={r.coupon_id}><TableCell className="font-mono font-bold text-orange-700">{r.code}</TableCell><TableCell className="uppercase">{r.coupon_type}</TableCell><TableCell>{r.used_count}</TableCell><TableCell className="text-emerald-700">{formatINR(r.total_discount_given)}</TableCell><TableCell className="text-right font-bold">{formatINR(r.revenue_generated)}</TableCell></TableRow>)}</TableBody></Table></CardContent></Card>
      )}

      {activeTab === "orders" && (
        <Card><CardContent className="overflow-x-auto p-0"><Table><TableHeader><TableRow><TableHead>Bill #</TableHead><TableHead>Outlet</TableHead><TableHead>Source</TableHead><TableHead>Payment</TableHead><TableHead>Status</TableHead><TableHead>Packing</TableHead><TableHead>Coupon</TableHead><TableHead className="text-right">Total</TableHead></TableRow></TableHeader><TableBody>{(ordersQuery.data ?? []).map((r) => <TableRow key={r.id}><TableCell className="font-mono text-xs">{r.bill_number}</TableCell><TableCell>{r.outlet_code}</TableCell><TableCell className="uppercase">{r.order_source}</TableCell><TableCell className="uppercase">{r.payment_mode}</TableCell><TableCell><Badge variant={r.status === "voided" ? "destructive" : "outline"} className="uppercase">{r.status}</Badge></TableCell><TableCell>{formatINR(r.packing_charge)}</TableCell><TableCell>{formatINR(r.coupon_discount)}</TableCell><TableCell className="text-right font-bold">{formatINR(r.grand_total)}</TableCell></TableRow>)}</TableBody></Table></CardContent></Card>
      )}

      {activeTab === "inventory" && (
        <Card><CardContent className="overflow-x-auto p-0"><Table><TableHeader><TableRow><TableHead>Outlet</TableHead><TableHead>Item</TableHead><TableHead>Current Stock</TableHead><TableHead>Inward</TableHead><TableHead>Outward</TableHead><TableHead>Status</TableHead></TableRow></TableHeader><TableBody>{(inventoryQuery.data ?? []).map((r) => <TableRow key={r.inventory_item_id}><TableCell>{r.outlet_code}</TableCell><TableCell className="font-medium">{r.item_name}</TableCell><TableCell className="font-mono">{r.current_stock} {r.unit}</TableCell><TableCell className="font-mono text-emerald-700">+{r.total_inward}</TableCell><TableCell className="font-mono text-red-600">-{r.total_outward}</TableCell><TableCell><Badge variant={r.is_low_stock ? "destructive" : "outline"}>{r.is_low_stock ? "Low Stock" : "Healthy"}</Badge></TableCell></TableRow>)}</TableBody></Table></CardContent></Card>
      )}

      {activeTab === "stock-requests" && (
        <Card><CardContent className="overflow-x-auto p-0"><Table><TableHeader><TableRow><TableHead>Request #</TableHead><TableHead>Outlet</TableHead><TableHead>Status</TableHead><TableHead>Requested Qty</TableHead><TableHead>Approved Qty</TableHead></TableRow></TableHeader><TableBody>{(stockReqQuery.data ?? []).map((r) => <TableRow key={r.request_number}><TableCell className="font-mono">{r.request_number}</TableCell><TableCell>{r.outlet_code} · {r.outlet_name}</TableCell><TableCell><Badge variant="outline" className="uppercase">{r.status}</Badge></TableCell><TableCell className="font-mono">{r.requested_qty_total}</TableCell><TableCell className="font-mono">{r.approved_qty_total}</TableCell></TableRow>)}</TableBody></Table></CardContent></Card>
      )}
      <PrintReportFooter />
    </div>
  );
}
