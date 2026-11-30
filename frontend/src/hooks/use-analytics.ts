"use client";

import { useQuery } from "@tanstack/react-query";

import { ApiError, apiFetch } from "@/lib/api";
import type {
  CashierPerformanceRow,
  CategorySalesRow,
  CouponReportRow,
  CustomerReportRow,
  DailySalesRow,
  HourlySalesRow,
  InventoryReportRow,
  MarketplaceSettlementRow,
  MasterDashboardData,
  MonthlySalesRow,
  OrderSourceSalesRow,
  OrderTimelineRow,
  OutletDashboardData,
  PackingChargeReportRow,
  PaymentBySourceRow,
  PaymentSalesRow,
  ProductSalesRow,
  SlowMovingProductRow,
  StockRequestReportRow,
} from "@/types/analytics";

export function useOutletDashboard(franchiseId?: string) {
  const qs = franchiseId ? `?franchise_id=${franchiseId}` : "";
  return useQuery<OutletDashboardData, ApiError>({
    queryKey: ["dashboard", "outlet", franchiseId ?? "self"],
    queryFn: () => apiFetch<OutletDashboardData>(`/dashboard/outlet${qs}`),
    refetchInterval: 30_000,
  });
}

export function useMasterDashboard() {
  return useQuery<MasterDashboardData, ApiError>({
    queryKey: ["dashboard", "master"],
    queryFn: () => apiFetch<MasterDashboardData>("/dashboard/master"),
    refetchInterval: 30_000,
  });
}

export interface ReportFilterParams {
  start_date: string;
  end_date: string;
  franchise_id?: string;
  order_source?: string;
  group_by?: "daily" | "monthly" | "source" | "cashier" | "outlet";
  search?: string;
}

function buildReportQuery(params: ReportFilterParams, format: "json" | "csv" | "xlsx" = "json") {
  const qs = new URLSearchParams({ start_date: params.start_date, end_date: params.end_date, format });
  if (params.franchise_id) qs.set("franchise_id", params.franchise_id);
  if (params.order_source && params.order_source !== "all") qs.set("order_source", params.order_source);
  if (params.group_by) qs.set("group_by", params.group_by);
  if (params.search && params.search.trim()) qs.set("search", params.search.trim());
  return qs.toString();
}

export function getReportCsvUrl(reportPath: string, params: ReportFilterParams): string {
  const base = process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://localhost:8000/api/v1";
  return `${base}/reports/${reportPath}?${buildReportQuery(params, "csv")}`;
}

export function getReportXlsxUrl(reportPath: string, params: ReportFilterParams): string {
  const base = process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://localhost:8000/api/v1";
  return `${base}/reports/${reportPath}?${buildReportQuery(params, "xlsx")}`;
}

export function useDailySalesReport(params: ReportFilterParams, enabled = true) {
  return useQuery<DailySalesRow[], ApiError>({
    queryKey: ["reports", "daily-sales", params],
    queryFn: () => apiFetch<DailySalesRow[]>(`/reports/daily-sales?${buildReportQuery(params)}`),
    enabled,
  });
}

export function useMonthlySalesReport(params: ReportFilterParams, enabled = true) {
  return useQuery<MonthlySalesRow[], ApiError>({
    queryKey: ["reports", "monthly-sales", params],
    queryFn: () => apiFetch<MonthlySalesRow[]>(`/reports/monthly-sales?${buildReportQuery(params)}`),
    enabled,
  });
}

export function useProductSalesReport(params: ReportFilterParams, enabled = true) {
  return useQuery<ProductSalesRow[], ApiError>({
    queryKey: ["reports", "product-sales", params],
    queryFn: () => apiFetch<ProductSalesRow[]>(`/reports/product-sales?${buildReportQuery(params)}`),
    enabled,
  });
}

export function useSlowMovingProductsReport(params: ReportFilterParams, enabled = true) {
  return useQuery<SlowMovingProductRow[], ApiError>({
    queryKey: ["reports", "slow-moving-products", params],
    queryFn: () => apiFetch<SlowMovingProductRow[]>(`/reports/slow-moving-products?${buildReportQuery(params)}`),
    enabled,
  });
}

export function usePaymentSalesReport(params: ReportFilterParams, enabled = true) {
  return useQuery<PaymentSalesRow[], ApiError>({
    queryKey: ["reports", "payment-sales", params],
    queryFn: () => apiFetch<PaymentSalesRow[]>(`/reports/payment-sales?${buildReportQuery(params)}`),
    enabled,
  });
}

export function useOrderSourceSalesReport(params: ReportFilterParams, enabled = true) {
  return useQuery<OrderSourceSalesRow[], ApiError>({
    queryKey: ["reports", "order-source-sales", params],
    queryFn: () => apiFetch<OrderSourceSalesRow[]>(`/reports/order-source-sales?${buildReportQuery(params)}`),
    enabled,
  });
}

export function useInventoryReport(params: ReportFilterParams, enabled = true) {
  return useQuery<InventoryReportRow[], ApiError>({
    queryKey: ["reports", "inventory", params],
    queryFn: () => apiFetch<InventoryReportRow[]>(`/reports/inventory?${buildReportQuery(params)}`),
    enabled,
  });
}

export function useStockRequestReport(params: ReportFilterParams, enabled = true) {
  return useQuery<StockRequestReportRow[], ApiError>({
    queryKey: ["reports", "stock-requests", params],
    queryFn: () => apiFetch<StockRequestReportRow[]>(`/reports/stock-requests?${buildReportQuery(params)}`),
    enabled,
  });
}

export function usePaymentBySourceReport(params: ReportFilterParams, enabled = true) {
  return useQuery<PaymentBySourceRow[], ApiError>({
    queryKey: ["reports", "payment-by-source", params],
    queryFn: () => apiFetch<PaymentBySourceRow[]>(`/reports/payment-by-source?${buildReportQuery(params)}`),
    enabled,
  });
}

export function useMarketplaceSettlementReport(params: ReportFilterParams, enabled = true) {
  return useQuery<MarketplaceSettlementRow[], ApiError>({
    queryKey: ["reports", "marketplace-settlement", params],
    queryFn: () => apiFetch<MarketplaceSettlementRow[]>(`/reports/marketplace-settlement?${buildReportQuery(params)}`),
    enabled,
  });
}

export function usePackingChargesReport(params: ReportFilterParams, enabled = true) {
  return useQuery<PackingChargeReportRow[], ApiError>({
    queryKey: ["reports", "packing-charges", params],
    queryFn: () => apiFetch<PackingChargeReportRow[]>(`/reports/packing-charges?${buildReportQuery(params)}`),
    enabled,
  });
}

export function useHourlySalesReport(params: ReportFilterParams, enabled = true) {
  return useQuery<HourlySalesRow[], ApiError>({
    queryKey: ["reports", "hourly-sales", params],
    queryFn: () => apiFetch<HourlySalesRow[]>(`/reports/hourly-sales?${buildReportQuery(params)}`),
    enabled,
  });
}

export function useCategorySalesReport(params: ReportFilterParams, enabled = true) {
  return useQuery<CategorySalesRow[], ApiError>({
    queryKey: ["reports", "category-sales", params],
    queryFn: () => apiFetch<CategorySalesRow[]>(`/reports/category-sales?${buildReportQuery(params)}`),
    enabled,
  });
}

export function useCashierPerformanceReport(params: ReportFilterParams, enabled = true) {
  return useQuery<CashierPerformanceRow[], ApiError>({
    queryKey: ["reports", "cashier-performance", params],
    queryFn: () => apiFetch<CashierPerformanceRow[]>(`/reports/cashier-performance?${buildReportQuery(params)}`),
    enabled,
  });
}

export function useCustomersReport(params: ReportFilterParams, enabled = true) {
  return useQuery<CustomerReportRow[], ApiError>({
    queryKey: ["reports", "customers", params],
    queryFn: () => apiFetch<CustomerReportRow[]>(`/reports/customers?${buildReportQuery(params)}`),
    enabled,
  });
}

export function useCouponsReport(params: ReportFilterParams, enabled = true) {
  return useQuery<CouponReportRow[], ApiError>({
    queryKey: ["reports", "coupons", params],
    queryFn: () => apiFetch<CouponReportRow[]>(`/reports/coupons?${buildReportQuery(params)}`),
    enabled,
  });
}

export function useOrdersTimelineReport(params: ReportFilterParams, enabled = true) {
  return useQuery<OrderTimelineRow[], ApiError>({
    queryKey: ["reports", "orders", params],
    queryFn: () => apiFetch<OrderTimelineRow[]>(`/reports/orders?${buildReportQuery(params)}`),
    enabled,
  });
}
