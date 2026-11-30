from datetime import date, datetime
from decimal import Decimal
from uuid import UUID

from pydantic import BaseModel, Field


class RecentOrderRow(BaseModel):
    id: UUID
    bill_number: str
    outlet_code: str | None = None
    outlet_name: str | None = None
    order_type: str
    order_source: str = "dine_in"
    external_order_number: str | None = None
    payment_mode: str
    grand_total: Decimal
    created_at: datetime


class LowStockAlertRow(BaseModel):
    id: UUID
    franchise_id: UUID
    outlet_code: str
    outlet_name: str
    item_name: str
    unit: str
    current_stock: Decimal
    reorder_level: Decimal


class BestSellingProductRow(BaseModel):
    product_id: UUID
    product_name: str
    qty_sold: int
    total_revenue: Decimal


class RecentActivityRow(BaseModel):
    id: UUID
    event_type: str
    description: str
    created_at: datetime


class OrderSourceRevenueItem(BaseModel):
    order_source: str
    order_count: int
    revenue: Decimal
    packing_charges: Decimal = Decimal("0.00")


class OutletDashboardResponse(BaseModel):
    bill_date: date
    today_sales: Decimal
    today_orders: int
    avg_order_value: Decimal
    yesterday_sales: Decimal
    sales_delta_percent: Decimal
    pending_stock_requests_count: int = 0
    delivered_stock_requests_count: int = 0
    recent_orders: list[RecentOrderRow]
    low_stock_alerts: list[LowStockAlertRow]
    best_selling_products: list[BestSellingProductRow] = Field(default_factory=list)
    recent_activity: list[RecentActivityRow] = Field(default_factory=list)
    order_source_revenue: list[OrderSourceRevenueItem] = Field(default_factory=list)


class OutletLeaderboardRow(BaseModel):
    franchise_id: UUID
    outlet_code: str
    outlet_name: str
    city: str
    today_orders: int
    today_revenue: Decimal


class MasterDashboardResponse(BaseModel):
    bill_date: date
    network_today_sales: Decimal
    network_today_orders: int
    active_outlets_count: int
    pending_stock_requests_count: int
    delivered_stock_requests_count: int = 0
    low_stock_alerts_count: int
    outlet_leaderboard: list[OutletLeaderboardRow]
    network_low_stock_alerts: list[LowStockAlertRow]
    recent_orders: list[RecentOrderRow]
    best_selling_products: list[BestSellingProductRow] = Field(default_factory=list)
    recent_activity: list[RecentActivityRow] = Field(default_factory=list)
    order_source_revenue: list[OrderSourceRevenueItem] = Field(default_factory=list)


class DailySalesRow(BaseModel):
    bill_date: date
    order_count: int
    gross_sales: Decimal
    discounts: Decimal
    net_sales: Decimal


class MonthlySalesRow(BaseModel):
    month: str
    order_count: int
    revenue: Decimal
    growth_percent: Decimal | None


class ProductSalesRow(BaseModel):
    product_id: UUID
    product_name: str
    category_name: str
    item_type: str
    qty_sold: int
    total_revenue: Decimal


class SlowMovingProductRow(BaseModel):
    product_id: UUID
    product_name: str
    category_name: str
    price: Decimal
    qty_sold: int
    total_revenue: Decimal


class PaymentSalesRow(BaseModel):
    payment_mode: str
    order_count: int
    total_amount: Decimal
    share_percent: Decimal


class OrderSourceSalesRow(BaseModel):
    order_source: str
    order_count: int
    total_amount: Decimal
    share_percent: Decimal


class InventoryReportRow(BaseModel):
    inventory_item_id: UUID
    outlet_code: str
    outlet_name: str
    item_name: str
    unit: str
    current_stock: Decimal
    reorder_level: Decimal
    is_low_stock: bool
    total_inward: Decimal
    total_outward: Decimal


class StockRequestReportRow(BaseModel):
    request_number: str
    outlet_code: str
    outlet_name: str
    status: str
    requested_qty_total: Decimal
    approved_qty_total: Decimal
    created_at: datetime
    delivered_at: datetime | None


class PaymentBySourceRow(BaseModel):
    order_source: str
    payment_mode: str
    order_count: int
    total_amount: Decimal


class MarketplaceSettlementRow(BaseModel):
    order_source: str
    total_orders: int
    gross_sales: Decimal
    packing_charges: Decimal
    discounts: Decimal
    coupon_discounts: Decimal
    net_sales: Decimal


class PackingChargeReportRow(BaseModel):
    period: str
    outlet_code: str
    order_source: str
    cashier_name: str
    order_count: int
    packing_charges: Decimal


class HourlySalesRow(BaseModel):
    hour_of_day: int
    hour_label: str
    order_count: int
    revenue: Decimal


class CategorySalesRow(BaseModel):
    category_id: UUID
    category_name: str
    qty_sold: int
    total_revenue: Decimal


class CashierPerformanceRow(BaseModel):
    cashier_id: UUID
    cashier_name: str
    username: str
    bills_created: int
    total_revenue: Decimal
    average_bill: Decimal
    last_login_at: datetime | None = None


class CustomerReportRow(BaseModel):
    customer_id: UUID
    name: str | None
    phone: str
    outlet_code: str
    total_orders: int
    total_spent: Decimal
    customer_type: str
    last_visit_at: datetime


class CouponReportRow(BaseModel):
    coupon_id: UUID
    code: str
    coupon_type: str
    used_count: int
    total_discount_given: Decimal
    revenue_generated: Decimal


class OrderTimelineRow(BaseModel):
    id: UUID
    bill_number: str
    bill_date: date
    outlet_code: str
    order_source: str
    payment_mode: str
    status: str
    subtotal: Decimal
    packing_charge: Decimal
    discount_amount: Decimal
    coupon_discount: Decimal
    grand_total: Decimal
    created_at: datetime
