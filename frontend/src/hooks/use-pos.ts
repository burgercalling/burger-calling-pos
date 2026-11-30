"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { ApiError, apiFetch } from "@/lib/api";
import type {
  ChargesConfig,
  Coupon,
  CouponValidateResponse,
  Customer,
  Order,
  OrderReceiptPayload,
  OrderType,
  PaymentMode,
  TodayOrdersSummary,
} from "@/types/pos";

export interface CreateOrderInput {
  order_type: OrderType;
  order_source: string;
  external_order_number?: string;
  table_number?: string;
  payment_mode: PaymentMode;
  items: { product_id: string; quantity: number }[];
  discount_type: "none" | "flat" | "percent";
  discount_value: number;
  packing_charge?: number;
  delivery_charge?: number;
  service_charge?: number;
  coupon_code?: string;
  customer_phone?: string;
  customer_name?: string;
  print_kot: boolean;
}

export function useChargesConfig() {
  return useQuery<ChargesConfig, ApiError>({
    queryKey: ["pos", "charges-config"],
    queryFn: () => apiFetch<ChargesConfig>("/pos/charges-config"),
    staleTime: 60_000,
  });
}

export function useCreateOrder() {
  const qc = useQueryClient();
  return useMutation<OrderReceiptPayload, ApiError, CreateOrderInput>({
    mutationFn: (payload) => apiFetch<OrderReceiptPayload>("/pos/orders", { method: "POST", body: payload }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["pos", "today"] });
      qc.invalidateQueries({ queryKey: ["customers"] });
      qc.invalidateQueries({ queryKey: ["inventory-items"] });
      qc.invalidateQueries({ queryKey: ["inventory-transactions"] });
      qc.invalidateQueries({ queryKey: ["dashboard"] });
      qc.invalidateQueries({ queryKey: ["reports"] });
      qc.invalidateQueries({ queryKey: ["coupons"] });
    },
  });
}

export function useTodayOrders(enabled = true) {
  return useQuery<TodayOrdersSummary, ApiError>({
    queryKey: ["pos", "today"],
    queryFn: () => apiFetch<TodayOrdersSummary>("/pos/orders/today"),
    enabled,
  });
}

export function useReprintOrder() {
  const qc = useQueryClient();
  return useMutation<OrderReceiptPayload, ApiError, string>({
    mutationFn: (orderId) => apiFetch<OrderReceiptPayload>(`/pos/orders/${orderId}/reprint`, { method: "POST" }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["pos", "today"] }),
  });
}

export function useVoidOrder() {
  const qc = useQueryClient();
  return useMutation<Order, ApiError, string>({
    mutationFn: (orderId) => apiFetch<Order>(`/pos/orders/${orderId}/void`, { method: "POST" }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["pos", "today"] });
      qc.invalidateQueries({ queryKey: ["inventory-items"] });
      qc.invalidateQueries({ queryKey: ["inventory-transactions"] });
      qc.invalidateQueries({ queryKey: ["dashboard"] });
      qc.invalidateQueries({ queryKey: ["reports"] });
      qc.invalidateQueries({ queryKey: ["coupons"] });
    },
  });
}

export function useCustomerLookup(search: string) {
  const trimmed = search.trim();
  return useQuery<Customer[], ApiError>({
    queryKey: ["customers", "lookup", trimmed],
    queryFn: () => apiFetch<Customer[]>(`/customers?search=${encodeURIComponent(trimmed)}&limit=5`),
    enabled: trimmed.length >= 3,
  });
}

export function useCoupons(activeOnly = false) {
  return useQuery<Coupon[], ApiError>({
    queryKey: ["coupons", activeOnly],
    queryFn: () => apiFetch<Coupon[]>(`/coupons?active_only=${activeOnly ? "true" : "false"}`),
  });
}

export function useCreateCoupon() {
  const qc = useQueryClient();
  return useMutation<Coupon, ApiError, Partial<Coupon> & { code: string }>({
    mutationFn: (payload) => apiFetch<Coupon>("/coupons", { method: "POST", body: payload }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["coupons"] }),
  });
}

export function useUpdateCoupon() {
  const qc = useQueryClient();
  return useMutation<Coupon, ApiError, { id: string; payload: Partial<Coupon> }>({
    mutationFn: ({ id, payload }) => apiFetch<Coupon>(`/coupons/${id}`, { method: "PATCH", body: payload }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["coupons"] }),
  });
}

export function useDeleteCoupon() {
  const qc = useQueryClient();
  return useMutation<Coupon, ApiError, string>({
    mutationFn: (id) => apiFetch<Coupon>(`/coupons/${id}`, { method: "DELETE" }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["coupons"] }),
  });
}

export function useValidateCoupon() {
  return useMutation<
    CouponValidateResponse,
    ApiError,
    { code: string; order_source: string; customer_phone?: string; items: { product_id: string; quantity: number }[] }
  >({
    mutationFn: (payload) => apiFetch<CouponValidateResponse>("/coupons/validate", { method: "POST", body: payload }),
  });
}
