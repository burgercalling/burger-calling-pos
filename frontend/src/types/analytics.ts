export interface RecentOrderRow {
  id: string;
  bill_number: string;
  outlet_code: string | null;
  outlet_name: string | null;
  order_type: string;
  order_source: string;
  external_order_number: string | null;
  payment_mode: string;
  grand_total: string;
  created_at: string;
}

export interface LowStockAlertRow {
  id: string;
  franchise_id: string;
  outlet_code: string;
  outlet_name: string;
  item_name: string;
  unit: string;
  current_stock: string;
  reorder_level: string;
}

export interface BestSellingProductRow {
  product_id: string;
  product_name: string;
  qty_sold: number;
  total_revenue: string;
}

export interface RecentActivityRow {
  id: string;
  event_type: string;
  description: string;
  created_at: string;
}

export interface OrderSourceRevenueItem {
  order_source: string;
  order_count: number;
  revenue: string;
  packing_charges: string;
}

export interface OutletDashboardData {
  bill_date: string;
  today_sales: string;
  today_orders: number;
  avg_order_value: string;
  yesterday_sales: string;
  sales_delta_percent: string;
  recent_orders: RecentOrderRow[];
  low_stock_alerts: LowStockAlertRow[];
  best_selling_products: BestSellingProductRow[];
  recent_activity: RecentActivityRow[];
  order_source_revenue: OrderSourceRevenueItem[];
}

export interface OutletLeaderboardRow {
  franchise_id: string;
  outlet_code: string;
  outlet_name: string;
  city: string;
  today_orders: number;
  today_revenue: string;
}

export interface MasterDashboardData {
  bill_date: string;
  network_today_sales: string;
  network_today_orders: number;
  active_outlets_count: number;
  pending_stock_requests_count: number;
  low_stock_alerts_count: number;
  outlet_leaderboard: OutletLeaderboardRow[];
  network_low_stock_alerts: LowStockAlertRow[];
  recent_orders: RecentOrderRow[];
  best_selling_products: BestSellingProductRow[];
  recent_activity: RecentActivityRow[];
  order_source_revenue: OrderSourceRevenueItem[];
}

export interface DailySalesRow {
  bill_date: string;
  order_count: number;
  gross_sales: string;
  discounts: string;
  net_sales: string;
}

export interface MonthlySalesRow {
  month: string;
  order_count: number;
  revenue: string;
  growth_percent: string | null;
}

export interface ProductSalesRow {
  product_id: string;
  product_name: string;
  category_name: string;
  item_type: string;
  qty_sold: number;
  total_revenue: string;
}

export interface SlowMovingProductRow {
  product_id: string;
  product_name: string;
  category_name: string;
  price: string;
  qty_sold: number;
  total_revenue: string;
}

export interface PaymentSalesRow {
  payment_mode: string;
  order_count: number;
  total_amount: string;
  share_percent: string;
}

export interface OrderSourceSalesRow {
  order_source: string;
  order_count: number;
  total_amount: string;
  share_percent: string;
}

export interface InventoryReportRow {
  inventory_item_id: string;
  outlet_code: string;
  outlet_name: string;
  item_name: string;
  unit: string;
  current_stock: string;
  reorder_level: string;
  is_low_stock: boolean;
  total_inward: string;
  total_outward: string;
}

export interface StockRequestReportRow {
  request_number: string;
  outlet_code: string;
  outlet_name: string;
  status: string;
  requested_qty_total: string;
  approved_qty_total: string;
  created_at: string;
  delivered_at: string | null;
}

export interface PaymentBySourceRow {
  order_source: string;
  payment_mode: string;
  order_count: number;
  total_amount: string;
}

export interface MarketplaceSettlementRow {
  order_source: string;
  total_orders: number;
  gross_sales: string;
  packing_charges: string;
  discounts: string;
  coupon_discounts: string;
  net_sales: string;
}

export interface PackingChargeReportRow {
  period: string;
  outlet_code: string;
  order_source: string;
  cashier_name: string;
  order_count: number;
  packing_charges: string;
}

export interface HourlySalesRow {
  hour_of_day: number;
  hour_label: string;
  order_count: number;
  revenue: string;
}

export interface CategorySalesRow {
  category_id: string;
  category_name: string;
  qty_sold: number;
  total_revenue: string;
}

export interface CashierPerformanceRow {
  cashier_id: string;
  cashier_name: string;
  username: string;
  bills_created: number;
  total_revenue: string;
  average_bill: string;
  last_login_at: string | null;
}

export interface CustomerReportRow {
  customer_id: string;
  name: string | null;
  phone: string;
  outlet_code: string;
  total_orders: number;
  total_spent: string;
  customer_type: string;
  last_visit_at: string;
}

export interface CouponReportRow {
  coupon_id: string;
  code: string;
  coupon_type: string;
  used_count: number;
  total_discount_given: string;
  revenue_generated: string;
}

export interface OrderTimelineRow {
  id: string;
  bill_number: string;
  bill_date: string;
  outlet_code: string;
  order_source: string;
  payment_mode: string;
  status: string;
  subtotal: string;
  packing_charge: string;
  discount_amount: string;
  coupon_discount: string;
  grand_total: string;
  created_at: string;
}
