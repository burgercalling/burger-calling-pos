export type OrderType = "dine_in" | "takeaway" | "swiggy" | "zomato";
export type PaymentMode = "cash" | "upi" | "card" | "split";
export type PrinterWidthMode = "auto" | "80mm" | "58mm";

export const ORDER_SOURCE_LABELS: Record<string, string> = {
  dine_in: "Dine In",
  takeaway: "Take Away",
  swiggy: "Swiggy",
  zomato: "Zomato",
};

export interface Customer {
  id: string;
  franchise_id: string;
  name: string | null;
  phone: string;
  total_orders: number;
  total_spent: string;
  created_at: string;
  updated_at: string;
}

export interface OrderItem {
  id: string;
  product_id: string;
  product_name_snapshot: string;
  unit_price: string;
  quantity: number;
  line_total: string;
}

export interface Order {
  id: string;
  bill_number: string;
  bill_date: string;
  daily_sequence: number;
  franchise_id: string;
  cashier_id: string;
  customer_id: string | null;
  order_type: OrderType;
  order_source: string;
  external_order_number: string | null;
  customer_name_snapshot: string | null;
  table_number: string | null;
  payment_mode: PaymentMode;
  subtotal: string;
  packing_charge: string;
  delivery_charge: string;
  service_charge: string;
  coupon_id: string | null;
  coupon_code: string | null;
  coupon_discount: string;
  discount_amount: string;
  tax_amount: string;
  grand_total: string;
  kot_printed: boolean;
  reprint_count: number;
  status: "completed" | "voided";
  created_at: string;
  customer: Customer | null;
  items: OrderItem[];
}

export interface ReceiptSettings {
  brand_name: string;
  logo_url: string | null;
  receipt_footer: string;
  tax_enabled: boolean;
  tax_label: string;
  tax_rate: string;
  gstin: string | null;
  currency_symbol: string;
  printer_width_mode: PrinterWidthMode;
  outlet_name: string;
  outlet_code: string;
  outlet_address: string;
  outlet_phone: string;
  packing_charge_taxable?: boolean;
  print_logo_on_receipt?: boolean;
}

export interface OrderReceiptPayload {
  order: Order;
  cashier_name: string;
  is_duplicate: boolean;
  receipt_settings: ReceiptSettings;
}

export interface TodayOrdersSummary {
  bill_date: string;
  total_orders: number;
  total_revenue: string;
  cash_total: string;
  upi_total: string;
  card_total: string;
  split_total: string;
  orders: Order[];
}

export interface ChargesConfig {
  packing_charge_enabled: boolean;
  default_packing_charge: string;
  packing_charge_taxable: boolean;
  packing_defaults_json: Record<string, string>;
}

export type CouponType = "percentage" | "flat" | "free_item" | "buy_x_get_y" | "combo";

export interface Coupon {
  id: string;
  code: string;
  description: string | null;
  coupon_type: CouponType;
  discount_value: string;
  max_discount: string | null;
  min_bill_amount: string;
  free_product_id: string | null;
  buy_qty: number | null;
  get_qty: number | null;
  start_date: string | null;
  end_date: string | null;
  usage_limit: number | null;
  per_customer_limit: number | null;
  used_count: number;
  applicable_categories: string[];
  applicable_products: string[];
  applicable_order_sources: string[];
  applicable_outlets: string[];
  applicable_customer_groups: string[];
  priority: number;
  stackable: boolean;
  auto_apply: boolean;
  is_active: boolean;
  created_at: string;
}

export interface CouponValidateResponse {
  valid: boolean;
  coupon_id: string | null;
  code: string;
  coupon_type: string | null;
  discount_amount: string;
  free_product_id: string | null;
  free_product_name: string | null;
  message: string;
}
