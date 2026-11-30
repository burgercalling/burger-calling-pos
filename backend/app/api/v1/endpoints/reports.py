import csv
import io
from datetime import date, datetime, time, timedelta, timezone
from decimal import Decimal, ROUND_HALF_UP
from typing import Any, Literal
from uuid import UUID
from zoneinfo import ZoneInfo

import openpyxl
from openpyxl.styles import Font, PatternFill
from fastapi import APIRouter, Depends, HTTPException, Query, status
from fastapi.responses import StreamingResponse
from sqlalchemy import case, func, select
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.db.session import get_db
from app.models.category import Category
from app.models.coupon import Coupon, CouponUsage
from app.models.customer import Customer
from app.models.franchise import Franchise
from app.models.inventory import InventoryItem, InventoryTransaction
from app.models.order import Order, OrderItem, OrderStatus
from app.models.product import Product
from app.models.stock_request import StockRequest, StockRequestItem
from app.models.user import User, UserRole
from app.schemas.analytics import (
    CashierPerformanceRow,
    CategorySalesRow,
    CouponReportRow,
    CustomerReportRow,
    HourlySalesRow,
    MarketplaceSettlementRow,
    OrderTimelineRow,
    PackingChargeReportRow,
    PaymentBySourceRow,
    DailySalesRow,
    InventoryReportRow,
    MonthlySalesRow,
    OrderSourceSalesRow,
    PaymentSalesRow,
    ProductSalesRow,
    SlowMovingProductRow,
    StockRequestReportRow,
)

router = APIRouter(prefix="/reports", tags=["Reports"])
IST = ZoneInfo("Asia/Kolkata")


def _require_report_scope(requested_franchise_id: UUID | None, current_user: User) -> UUID | None:
    if current_user.role == UserRole.SUPER_ADMIN:
        return requested_franchise_id
    if current_user.role == UserRole.FRANCHISE_OWNER:
        perms = current_user.permissions or []
        if "reports:outlet_analytics" not in perms and "reports:today_sales" not in perms:
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Missing permission to view outlet reports")
        return current_user.franchise_id
    raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Cashiers cannot access analytical reports")


def _resolve_dates(start_date: date | None, end_date: date | None) -> tuple[date, date]:
    today = datetime.now(IST).date()
    resolved_end = end_date or today
    resolved_start = start_date or (resolved_end - timedelta(days=29))
    if resolved_start > resolved_end:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="start_date cannot be after end_date")
    return resolved_start, resolved_end


def _csv_response(filename: str, headers: list[str], rows: list[list[Any]]) -> StreamingResponse:
    buffer = io.StringIO()
    writer = csv.writer(buffer)
    writer.writerow(headers)
    writer.writerows(rows)
    buffer.seek(0)
    return StreamingResponse(
        iter([buffer.getvalue()]),
        media_type="text/csv",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


def _xlsx_response(filename: str, sheet_title: str, headers: list[str], rows: list[list[Any]]) -> StreamingResponse:
    wb = openpyxl.Workbook()
    ws = wb.active
    ws.title = sheet_title[:31]

    header_fill = PatternFill(start_color="B91C1C", end_color="B91C1C", fill_type="solid")
    header_font = Font(bold=True, color="FFFFFF")

    ws.append(headers)
    for col_idx in range(1, len(headers) + 1):
        cell = ws.cell(row=1, column=col_idx)
        cell.fill = header_fill
        cell.font = header_font

    for row in rows:
        ws.append(row)

    for col in ws.columns:
        max_len = max((len(str(c.value or "")) for c in col), default=10)
        ws.column_dimensions[col[0].column_letter].width = min(max_len + 4, 40)

    out = io.BytesIO()
    wb.save(out)
    out.seek(0)
    return StreamingResponse(
        out,
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


@router.get("/daily-sales")
def daily_sales_report(
    start_date: date | None = Query(default=None),
    end_date: date | None = Query(default=None),
    franchise_id: UUID | None = Query(default=None),
    format: Literal["json", "csv", "xlsx"] = Query(default="json"),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    scoped_franchise = _require_report_scope(franchise_id, current_user)
    s_date, e_date = _resolve_dates(start_date, end_date)
    filters = [Order.status == OrderStatus.COMPLETED, Order.bill_date >= s_date, Order.bill_date <= e_date]
    if scoped_franchise is not None:
        filters.append(Order.franchise_id == scoped_franchise)

    rows = db.execute(
        select(
            Order.bill_date,
            func.count(Order.id).label("order_count"),
            func.coalesce(func.sum(Order.subtotal), Decimal("0.00")).label("gross_sales"),
            func.coalesce(func.sum(Order.discount_amount), Decimal("0.00")).label("discounts"),
            func.coalesce(func.sum(Order.grand_total), Decimal("0.00")).label("net_sales"),
        ).where(*filters).group_by(Order.bill_date).order_by(Order.bill_date.desc())
    ).all()

    data = [
        DailySalesRow(
            bill_date=r.bill_date, order_count=int(r.order_count),
            gross_sales=Decimal(r.gross_sales), discounts=Decimal(r.discounts), net_sales=Decimal(r.net_sales),
        )
        for r in rows
    ]
    headers = ["Date", "Orders", "Gross Sales (INR)", "Discounts (INR)", "Net Sales (INR)"]
    table_rows = [[d.bill_date.isoformat(), d.order_count, float(d.gross_sales), float(d.discounts), float(d.net_sales)] for d in data]
    if format == "csv":
        return _csv_response(f"daily-sales-{s_date}-to-{e_date}.csv", headers, table_rows)
    if format == "xlsx":
        return _xlsx_response(f"daily-sales-{s_date}-to-{e_date}.xlsx", "Daily Sales", headers, table_rows)
    return data


@router.get("/monthly-sales")
def monthly_sales_report(
    start_date: date | None = Query(default=None),
    end_date: date | None = Query(default=None),
    franchise_id: UUID | None = Query(default=None),
    format: Literal["json", "csv", "xlsx"] = Query(default="json"),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    scoped_franchise = _require_report_scope(franchise_id, current_user)
    today = datetime.now(IST).date()
    s_date = start_date or (today - timedelta(days=365))
    e_date = end_date or today
    month_expr = func.to_char(Order.bill_date, "YYYY-MM")
    filters = [Order.status == OrderStatus.COMPLETED, Order.bill_date >= s_date, Order.bill_date <= e_date]
    if scoped_franchise is not None:
        filters.append(Order.franchise_id == scoped_franchise)

    rows = db.execute(
        select(
            month_expr.label("month"),
            func.count(Order.id).label("order_count"),
            func.coalesce(func.sum(Order.grand_total), Decimal("0.00")).label("revenue"),
        ).where(*filters).group_by(month_expr).order_by(month_expr.asc())
    ).all()

    data: list[MonthlySalesRow] = []
    prev_revenue: Decimal | None = None
    for r in rows:
        rev = Decimal(r.revenue)
        growth = (
            (((rev - prev_revenue) / prev_revenue) * Decimal("100.00")).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
            if prev_revenue is not None and prev_revenue > Decimal("0.00")
            else None
        )
        data.append(MonthlySalesRow(month=r.month, order_count=int(r.order_count), revenue=rev, growth_percent=growth))
        prev_revenue = rev
    data.reverse()

    headers = ["Month", "Orders", "Revenue (INR)", "MoM Growth (%)"]
    table_rows = [[d.month, d.order_count, float(d.revenue), float(d.growth_percent) if d.growth_percent is not None else ""] for d in data]
    if format == "csv":
        return _csv_response(f"monthly-sales-{s_date}-to-{e_date}.csv", headers, table_rows)
    if format == "xlsx":
        return _xlsx_response(f"monthly-sales-{s_date}-to-{e_date}.xlsx", "Monthly Sales", headers, table_rows)
    return data


@router.get("/product-sales")
def product_sales_report(
    start_date: date | None = Query(default=None),
    end_date: date | None = Query(default=None),
    franchise_id: UUID | None = Query(default=None),
    format: Literal["json", "csv", "xlsx"] = Query(default="json"),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    scoped_franchise = _require_report_scope(franchise_id, current_user)
    s_date, e_date = _resolve_dates(start_date, end_date)
    filters = [Order.status == OrderStatus.COMPLETED, Order.bill_date >= s_date, Order.bill_date <= e_date]
    if scoped_franchise is not None:
        filters.append(Order.franchise_id == scoped_franchise)

    rows = db.execute(
        select(
            Product.id, Product.name, Category.name.label("category_name"), Product.item_type,
            func.coalesce(func.sum(OrderItem.quantity), 0).label("qty_sold"),
            func.coalesce(func.sum(OrderItem.line_total), Decimal("0.00")).label("total_revenue"),
        )
        .join(OrderItem, OrderItem.product_id == Product.id)
        .join(Order, Order.id == OrderItem.order_id)
        .join(Category, Category.id == Product.category_id)
        .where(*filters)
        .group_by(Product.id, Product.name, Category.name, Product.item_type)
        .order_by(func.sum(OrderItem.line_total).desc())
    ).all()

    data = [
        ProductSalesRow(
            product_id=r.id, product_name=r.name, category_name=r.category_name,
            item_type=r.item_type.value, qty_sold=int(r.qty_sold), total_revenue=Decimal(r.total_revenue),
        )
        for r in rows
    ]
    headers = ["Product", "Category", "Item Type", "Qty Sold", "Revenue (INR)"]
    table_rows = [[d.product_name, d.category_name, d.item_type, d.qty_sold, float(d.total_revenue)] for d in data]
    if format == "csv":
        return _csv_response(f"product-sales-{s_date}-to-{e_date}.csv", headers, table_rows)
    if format == "xlsx":
        return _xlsx_response(f"product-sales-{s_date}-to-{e_date}.xlsx", "Product Sales", headers, table_rows)
    return data


@router.get("/slow-moving-products")
def slow_moving_products_report(
    start_date: date | None = Query(default=None),
    end_date: date | None = Query(default=None),
    franchise_id: UUID | None = Query(default=None),
    format: Literal["json", "csv", "xlsx"] = Query(default="json"),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    scoped_franchise = _require_report_scope(franchise_id, current_user)
    s_date, e_date = _resolve_dates(start_date, end_date)

    order_join_cond = (Order.id == OrderItem.order_id) & (Order.status == OrderStatus.COMPLETED) & (Order.bill_date >= s_date) & (Order.bill_date <= e_date)
    if scoped_franchise is not None:
        order_join_cond = order_join_cond & (Order.franchise_id == scoped_franchise)

    qty_expr = func.coalesce(
        func.sum(case((Order.id.isnot(None), OrderItem.quantity), else_=0)),
        0,
    )
    rev_expr = func.coalesce(
        func.sum(case((Order.id.isnot(None), OrderItem.line_total), else_=Decimal("0.00"))),
        Decimal("0.00"),
    )

    rows = db.execute(
        select(
            Product.id, Product.name, Category.name.label("category_name"), Product.price,
            qty_expr.label("qty_sold"), rev_expr.label("total_revenue"),
        )
        .join(Category, Category.id == Product.category_id)
        .outerjoin(OrderItem, OrderItem.product_id == Product.id)
        .outerjoin(Order, order_join_cond)
        .where(Product.deleted_at.is_(None), Product.is_active.is_(True))
        .group_by(Product.id, Product.name, Category.name, Product.price)
        .order_by(qty_expr.asc(), Product.name.asc())
        .limit(25)
    ).all()

    data = [
        SlowMovingProductRow(
            product_id=r.id, product_name=r.name, category_name=r.category_name,
            price=Decimal(r.price), qty_sold=int(r.qty_sold), total_revenue=Decimal(r.total_revenue),
        )
        for r in rows
    ]
    headers = ["Product", "Category", "Menu Price (INR)", "Qty Sold", "Revenue (INR)"]
    table_rows = [[d.product_name, d.category_name, float(d.price), d.qty_sold, float(d.total_revenue)] for d in data]
    if format == "csv":
        return _csv_response(f"slow-moving-{s_date}-to-{e_date}.csv", headers, table_rows)
    if format == "xlsx":
        return _xlsx_response(f"slow-moving-{s_date}-to-{e_date}.xlsx", "Slow Moving", headers, table_rows)
    return data


@router.get("/payment-sales")
def payment_sales_report(
    start_date: date | None = Query(default=None),
    end_date: date | None = Query(default=None),
    franchise_id: UUID | None = Query(default=None),
    format: Literal["json", "csv", "xlsx"] = Query(default="json"),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    scoped_franchise = _require_report_scope(franchise_id, current_user)
    s_date, e_date = _resolve_dates(start_date, end_date)
    filters = [Order.status == OrderStatus.COMPLETED, Order.bill_date >= s_date, Order.bill_date <= e_date]
    if scoped_franchise is not None:
        filters.append(Order.franchise_id == scoped_franchise)

    rows = db.execute(
        select(
            Order.payment_mode, func.count(Order.id).label("order_count"),
            func.coalesce(func.sum(Order.grand_total), Decimal("0.00")).label("total_amount"),
        ).where(*filters).group_by(Order.payment_mode).order_by(func.sum(Order.grand_total).desc())
    ).all()

    grand = sum((Decimal(r.total_amount) for r in rows), Decimal("0.00"))
    data = [
        PaymentSalesRow(
            payment_mode=r.payment_mode.value, order_count=int(r.order_count),
            total_amount=Decimal(r.total_amount),
            share_percent=(
                (Decimal(r.total_amount) / grand * Decimal("100.00")).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
                if grand > Decimal("0.00") else Decimal("0.00")
            ),
        )
        for r in rows
    ]
    headers = ["Payment Mode", "Orders", "Total Amount (INR)", "Share (%)"]
    table_rows = [[d.payment_mode.upper(), d.order_count, float(d.total_amount), float(d.share_percent)] for d in data]
    if format == "csv":
        return _csv_response(f"payment-sales-{s_date}-to-{e_date}.csv", headers, table_rows)
    if format == "xlsx":
        return _xlsx_response(f"payment-sales-{s_date}-to-{e_date}.xlsx", "Payment Analysis", headers, table_rows)
    return data


@router.get("/order-source-sales")
def order_source_sales_report(
    start_date: date | None = Query(default=None),
    end_date: date | None = Query(default=None),
    franchise_id: UUID | None = Query(default=None),
    format: Literal["json", "csv", "xlsx"] = Query(default="json"),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    scoped_franchise = _require_report_scope(franchise_id, current_user)
    s_date, e_date = _resolve_dates(start_date, end_date)
    filters = [Order.status == OrderStatus.COMPLETED, Order.bill_date >= s_date, Order.bill_date <= e_date]
    if scoped_franchise is not None:
        filters.append(Order.franchise_id == scoped_franchise)

    rows = db.execute(
        select(
            Order.order_source, func.count(Order.id).label("order_count"),
            func.coalesce(func.sum(Order.grand_total), Decimal("0.00")).label("total_amount"),
        ).where(*filters).group_by(Order.order_source).order_by(func.sum(Order.grand_total).desc())
    ).all()

    grand = sum((Decimal(r.total_amount) for r in rows), Decimal("0.00"))
    data = [
        OrderSourceSalesRow(
            order_source=r.order_source, order_count=int(r.order_count),
            total_amount=Decimal(r.total_amount),
            share_percent=(
                (Decimal(r.total_amount) / grand * Decimal("100.00")).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
                if grand > Decimal("0.00") else Decimal("0.00")
            ),
        )
        for r in rows
    ]
    headers = ["Order Source", "Orders", "Total Amount (INR)", "Share (%)"]
    table_rows = [[d.order_source.upper(), d.order_count, float(d.total_amount), float(d.share_percent)] for d in data]
    if format == "csv":
        return _csv_response(f"order-source-sales-{s_date}-to-{e_date}.csv", headers, table_rows)
    if format == "xlsx":
        return _xlsx_response(f"order-source-sales-{s_date}-to-{e_date}.xlsx", "Order Sources", headers, table_rows)
    return data


@router.get("/inventory")
def inventory_report(
    start_date: date | None = Query(default=None),
    end_date: date | None = Query(default=None),
    franchise_id: UUID | None = Query(default=None),
    format: Literal["json", "csv", "xlsx"] = Query(default="json"),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    scoped_franchise = _require_report_scope(franchise_id, current_user)
    s_date, e_date = _resolve_dates(start_date, end_date)
    start_dt = datetime.combine(s_date, time.min, tzinfo=timezone.utc)
    end_dt = datetime.combine(e_date, time.max, tzinfo=timezone.utc)

    item_filters = [InventoryItem.is_active.is_(True), InventoryItem.deleted_at.is_(None)]
    if scoped_franchise is not None:
        item_filters.append(InventoryItem.franchise_id == scoped_franchise)

    inward_expr = func.coalesce(
        func.sum(case((InventoryTransaction.quantity_delta > 0, InventoryTransaction.quantity_delta), else_=Decimal("0.00"))),
        Decimal("0.00"),
    )
    outward_expr = func.coalesce(
        func.sum(case((InventoryTransaction.quantity_delta < 0, func.abs(InventoryTransaction.quantity_delta)), else_=Decimal("0.00"))),
        Decimal("0.00"),
    )

    rows = db.execute(
        select(
            InventoryItem.id, Franchise.outlet_code, Franchise.name.label("outlet_name"),
            InventoryItem.item_name, InventoryItem.unit, InventoryItem.current_stock,
            InventoryItem.reorder_level, inward_expr.label("total_inward"), outward_expr.label("total_outward"),
        )
        .join(Franchise, Franchise.id == InventoryItem.franchise_id)
        .outerjoin(
            InventoryTransaction,
            (InventoryTransaction.inventory_item_id == InventoryItem.id)
            & (InventoryTransaction.created_at >= start_dt)
            & (InventoryTransaction.created_at <= end_dt),
        )
        .where(*item_filters)
        .group_by(
            InventoryItem.id, Franchise.outlet_code, Franchise.name,
            InventoryItem.item_name, InventoryItem.unit, InventoryItem.current_stock, InventoryItem.reorder_level,
        )
        .order_by(Franchise.outlet_code.asc(), InventoryItem.item_name.asc())
    ).all()

    data = [
        InventoryReportRow(
            inventory_item_id=r.id, outlet_code=r.outlet_code, outlet_name=r.outlet_name,
            item_name=r.item_name, unit=r.unit.value, current_stock=Decimal(r.current_stock),
            reorder_level=Decimal(r.reorder_level), is_low_stock=Decimal(r.current_stock) <= Decimal(r.reorder_level),
            total_inward=Decimal(r.total_inward), total_outward=Decimal(r.total_outward),
        )
        for r in rows
    ]
    headers = ["Outlet Code", "Outlet Name", "Supply Item", "Unit", "Current Stock", "Reorder Level", "Low Stock", "Total Inward", "Total Outward"]
    table_rows = [[d.outlet_code, d.outlet_name, d.item_name, d.unit, float(d.current_stock), float(d.reorder_level), "YES" if d.is_low_stock else "NO", float(d.total_inward), float(d.total_outward)] for d in data]
    if format == "csv":
        return _csv_response(f"inventory-report-{s_date}-to-{e_date}.csv", headers, table_rows)
    if format == "xlsx":
        return _xlsx_response(f"inventory-report-{s_date}-to-{e_date}.xlsx", "Inventory Analysis", headers, table_rows)
    return data


@router.get("/stock-requests")
def stock_request_report(
    start_date: date | None = Query(default=None),
    end_date: date | None = Query(default=None),
    franchise_id: UUID | None = Query(default=None),
    format: Literal["json", "csv", "xlsx"] = Query(default="json"),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    scoped_franchise = _require_report_scope(franchise_id, current_user)
    s_date, e_date = _resolve_dates(start_date, end_date)
    start_dt = datetime.combine(s_date, time.min, tzinfo=timezone.utc)
    end_dt = datetime.combine(e_date, time.max, tzinfo=timezone.utc)

    filters = [StockRequest.created_at >= start_dt, StockRequest.created_at <= end_dt]
    if scoped_franchise is not None:
        filters.append(StockRequest.franchise_id == scoped_franchise)

    rows = db.execute(
        select(
            StockRequest.request_number, Franchise.outlet_code, Franchise.name.label("outlet_name"),
            StockRequest.status,
            func.coalesce(func.sum(StockRequestItem.requested_qty), Decimal("0.00")).label("req_total"),
            func.coalesce(func.sum(StockRequestItem.approved_qty), Decimal("0.00")).label("appr_total"),
            StockRequest.created_at, StockRequest.delivered_at,
        )
        .join(Franchise, Franchise.id == StockRequest.franchise_id)
        .join(StockRequestItem, StockRequestItem.stock_request_id == StockRequest.id)
        .where(*filters)
        .group_by(
            StockRequest.id, StockRequest.request_number, Franchise.outlet_code,
            Franchise.name, StockRequest.status, StockRequest.created_at, StockRequest.delivered_at,
        )
        .order_by(StockRequest.created_at.desc())
    ).all()

    data = [
        StockRequestReportRow(
            request_number=r.request_number, outlet_code=r.outlet_code, outlet_name=r.outlet_name,
            status=r.status.value, requested_qty_total=Decimal(r.req_total),
            approved_qty_total=Decimal(r.appr_total), created_at=r.created_at, delivered_at=r.delivered_at,
        )
        for r in rows
    ]
    headers = ["Request Number", "Outlet Code", "Outlet Name", "Status", "Requested Qty Total", "Approved Qty Total", "Created At", "Delivered At"]
    table_rows = [[d.request_number, d.outlet_code, d.outlet_name, d.status, float(d.requested_qty_total), float(d.approved_qty_total), d.created_at.isoformat(), d.delivered_at.isoformat() if d.delivered_at else ""] for d in data]
    if format == "csv":
        return _csv_response(f"stock-requests-{s_date}-to-{e_date}.csv", headers, table_rows)
    if format == "xlsx":
        return _xlsx_response(f"stock-requests-{s_date}-to-{e_date}.xlsx", "Stock Requests", headers, table_rows)
    return data


@router.get("/payment-by-source")
def payment_by_source_report(
    start_date: date | None = Query(default=None),
    end_date: date | None = Query(default=None),
    franchise_id: UUID | None = Query(default=None),
    order_source: str | None = Query(default=None),
    format: Literal["json", "csv", "xlsx"] = Query(default="json"),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    scoped_franchise = _require_report_scope(franchise_id, current_user)
    s_date, e_date = _resolve_dates(start_date, end_date)
    filters = [Order.status == OrderStatus.COMPLETED, Order.bill_date >= s_date, Order.bill_date <= e_date]
    if scoped_franchise is not None:
        filters.append(Order.franchise_id == scoped_franchise)
    if order_source and order_source.strip():
        filters.append(Order.order_source == order_source.strip().lower())

    rows = db.execute(
        select(
            Order.order_source,
            Order.payment_mode,
            func.count(Order.id).label("order_count"),
            func.coalesce(func.sum(Order.grand_total), Decimal("0.00")).label("total_amount"),
        ).where(*filters).group_by(Order.order_source, Order.payment_mode).order_by(Order.order_source.asc(), func.sum(Order.grand_total).desc())
    ).all()

    data = [
        PaymentBySourceRow(
            order_source=r.order_source,
            payment_mode=r.payment_mode.value,
            order_count=int(r.order_count),
            total_amount=Decimal(r.total_amount),
        )
        for r in rows
    ]
    headers = ["Order Source", "Payment Mode", "Orders", "Total Amount (INR)"]
    table_rows = [[d.order_source.upper(), d.payment_mode.upper(), d.order_count, float(d.total_amount)] for d in data]
    if format == "csv":
        return _csv_response(f"payment-by-source-{s_date}-to-{e_date}.csv", headers, table_rows)
    if format == "xlsx":
        return _xlsx_response(f"payment-by-source-{s_date}-to-{e_date}.xlsx", "Payment By Source", headers, table_rows)
    return data


@router.get("/marketplace-settlement")
def marketplace_settlement_report(
    start_date: date | None = Query(default=None),
    end_date: date | None = Query(default=None),
    franchise_id: UUID | None = Query(default=None),
    format: Literal["json", "csv", "xlsx"] = Query(default="json"),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    scoped_franchise = _require_report_scope(franchise_id, current_user)
    s_date, e_date = _resolve_dates(start_date, end_date)
    filters = [
        Order.status == OrderStatus.COMPLETED,
        Order.bill_date >= s_date,
        Order.bill_date <= e_date,
        Order.order_source.in_(["swiggy", "zomato", "dine_in", "takeaway"]),
    ]
    if scoped_franchise is not None:
        filters.append(Order.franchise_id == scoped_franchise)

    rows = db.execute(
        select(
            Order.order_source,
            func.count(Order.id).label("total_orders"),
            func.coalesce(func.sum(Order.subtotal), Decimal("0.00")).label("gross_sales"),
            func.coalesce(func.sum(Order.packing_charge), Decimal("0.00")).label("packing_charges"),
            func.coalesce(func.sum(Order.discount_amount), Decimal("0.00")).label("discounts"),
            func.coalesce(func.sum(Order.coupon_discount), Decimal("0.00")).label("coupon_discounts"),
            func.coalesce(func.sum(Order.grand_total), Decimal("0.00")).label("net_sales"),
        ).where(*filters).group_by(Order.order_source).order_by(func.sum(Order.grand_total).desc())
    ).all()

    data = [
        MarketplaceSettlementRow(
            order_source=r.order_source,
            total_orders=int(r.total_orders),
            gross_sales=Decimal(r.gross_sales),
            packing_charges=Decimal(r.packing_charges),
            discounts=Decimal(r.discounts),
            coupon_discounts=Decimal(r.coupon_discounts),
            net_sales=Decimal(r.net_sales),
        )
        for r in rows
    ]
    headers = ["Order Source", "Total Orders", "Gross Sales (INR)", "Packing Charges (INR)", "Discounts (INR)", "Coupon Discounts (INR)", "Net Sales (INR)"]
    table_rows = [[d.order_source.upper(), d.total_orders, float(d.gross_sales), float(d.packing_charges), float(d.discounts), float(d.coupon_discounts), float(d.net_sales)] for d in data]
    if format == "csv":
        return _csv_response(f"marketplace-settlement-{s_date}-to-{e_date}.csv", headers, table_rows)
    if format == "xlsx":
        return _xlsx_response(f"marketplace-settlement-{s_date}-to-{e_date}.xlsx", "Settlement", headers, table_rows)
    return data


@router.get("/packing-charges")
def packing_charges_report(
    start_date: date | None = Query(default=None),
    end_date: date | None = Query(default=None),
    franchise_id: UUID | None = Query(default=None),
    order_source: str | None = Query(default=None),
    group_by: Literal["daily", "monthly", "source", "cashier", "outlet"] = Query(default="daily"),
    format: Literal["json", "csv", "xlsx"] = Query(default="json"),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    scoped_franchise = _require_report_scope(franchise_id, current_user)
    s_date, e_date = _resolve_dates(start_date, end_date)
    filters = [Order.status == OrderStatus.COMPLETED, Order.bill_date >= s_date, Order.bill_date <= e_date, Order.packing_charge > Decimal("0.00")]
    if scoped_franchise is not None:
        filters.append(Order.franchise_id == scoped_franchise)
    if order_source and order_source.strip():
        filters.append(Order.order_source == order_source.strip().lower())

    period_col = func.to_char(Order.bill_date, "YYYY-MM") if group_by == "monthly" else func.to_char(Order.bill_date, "YYYY-MM-DD")
    if group_by in ("source", "cashier", "outlet"):
        period_expr = func.literal(f"{s_date} to {e_date}")
    else:
        period_expr = period_col

    outlet_expr = func.literal("ALL") if group_by in ("source", "cashier") else Franchise.outlet_code
    source_expr = func.literal("ALL") if group_by in ("cashier", "outlet") else Order.order_source
    cashier_expr = User.full_name if group_by == "cashier" else func.literal("ALL")

    group_cols = [c for c in (
        period_expr if group_by in ("daily", "monthly") else None,
        Franchise.outlet_code if group_by in ("daily", "monthly", "outlet") else None,
        Order.order_source if group_by in ("daily", "monthly", "source") else None,
        User.full_name if group_by == "cashier" else None,
    ) if c is not None]

    rows = db.execute(
        select(
            period_expr.label("period"),
            outlet_expr.label("outlet_code"),
            source_expr.label("order_source"),
            cashier_expr.label("cashier_name"),
            func.count(Order.id).label("order_count"),
            func.coalesce(func.sum(Order.packing_charge), Decimal("0.00")).label("packing_charges"),
        )
        .join(Franchise, Franchise.id == Order.franchise_id)
        .join(User, User.id == Order.cashier_id)
        .where(*filters)
        .group_by(*group_cols)
        .order_by(func.coalesce(func.sum(Order.packing_charge), Decimal("0.00")).desc())
    ).all()

    data = [
        PackingChargeReportRow(
            period=str(r.period),
            outlet_code=str(r.outlet_code),
            order_source=str(r.order_source),
            cashier_name=str(r.cashier_name),
            order_count=int(r.order_count),
            packing_charges=Decimal(r.packing_charges),
        )
        for r in rows
    ]
    headers = ["Period", "Outlet", "Order Source", "Cashier", "Orders", "Packing Charges (INR)"]
    table_rows = [[d.period, d.outlet_code, d.order_source.upper(), d.cashier_name, d.order_count, float(d.packing_charges)] for d in data]
    if format == "csv":
        return _csv_response(f"packing-charges-{group_by}-{s_date}-to-{e_date}.csv", headers, table_rows)
    if format == "xlsx":
        return _xlsx_response(f"packing-charges-{group_by}-{s_date}-to-{e_date}.xlsx", "Packing Charges", headers, table_rows)
    return data


@router.get("/hourly-sales")
def hourly_sales_report(
    start_date: date | None = Query(default=None),
    end_date: date | None = Query(default=None),
    franchise_id: UUID | None = Query(default=None),
    format: Literal["json", "csv", "xlsx"] = Query(default="json"),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    scoped_franchise = _require_report_scope(franchise_id, current_user)
    s_date, e_date = _resolve_dates(start_date, end_date)
    filters = [Order.status == OrderStatus.COMPLETED, Order.bill_date >= s_date, Order.bill_date <= e_date]
    if scoped_franchise is not None:
        filters.append(Order.franchise_id == scoped_franchise)

    hour_expr = func.extract("hour", func.timezone("Asia/Kolkata", Order.created_at))
    rows = db.execute(
        select(
            hour_expr.label("hr"),
            func.count(Order.id).label("order_count"),
            func.coalesce(func.sum(Order.grand_total), Decimal("0.00")).label("revenue"),
        ).where(*filters).group_by(hour_expr).order_by(hour_expr.asc())
    ).all()

    data = [
        HourlySalesRow(
            hour_of_day=int(r.hr),
            hour_label=f"{int(r.hr):02d}:00 - {int(r.hr):02d}:59",
            order_count=int(r.order_count),
            revenue=Decimal(r.revenue),
        )
        for r in rows
    ]
    headers = ["Hour", "Orders", "Revenue (INR)"]
    table_rows = [[d.hour_label, d.order_count, float(d.revenue)] for d in data]
    if format == "csv":
        return _csv_response(f"hourly-sales-{s_date}-to-{e_date}.csv", headers, table_rows)
    if format == "xlsx":
        return _xlsx_response(f"hourly-sales-{s_date}-to-{e_date}.xlsx", "Peak Hours", headers, table_rows)
    return data


@router.get("/category-sales")
def category_sales_report(
    start_date: date | None = Query(default=None),
    end_date: date | None = Query(default=None),
    franchise_id: UUID | None = Query(default=None),
    format: Literal["json", "csv", "xlsx"] = Query(default="json"),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    scoped_franchise = _require_report_scope(franchise_id, current_user)
    s_date, e_date = _resolve_dates(start_date, end_date)
    filters = [Order.status == OrderStatus.COMPLETED, Order.bill_date >= s_date, Order.bill_date <= e_date]
    if scoped_franchise is not None:
        filters.append(Order.franchise_id == scoped_franchise)

    rows = db.execute(
        select(
            Category.id,
            Category.name,
            func.coalesce(func.sum(OrderItem.quantity), 0).label("qty_sold"),
            func.coalesce(func.sum(OrderItem.line_total), Decimal("0.00")).label("total_revenue"),
        )
        .join(Product, Product.category_id == Category.id)
        .join(OrderItem, OrderItem.product_id == Product.id)
        .join(Order, Order.id == OrderItem.order_id)
        .where(*filters)
        .group_by(Category.id, Category.name)
        .order_by(func.sum(OrderItem.line_total).desc())
    ).all()

    data = [
        CategorySalesRow(category_id=r.id, category_name=r.name, qty_sold=int(r.qty_sold), total_revenue=Decimal(r.total_revenue))
        for r in rows
    ]
    headers = ["Category", "Qty Sold", "Revenue (INR)"]
    table_rows = [[d.category_name, d.qty_sold, float(d.total_revenue)] for d in data]
    if format == "csv":
        return _csv_response(f"category-sales-{s_date}-to-{e_date}.csv", headers, table_rows)
    if format == "xlsx":
        return _xlsx_response(f"category-sales-{s_date}-to-{e_date}.xlsx", "Category Sales", headers, table_rows)
    return data


@router.get("/cashier-performance")
def cashier_performance_report(
    start_date: date | None = Query(default=None),
    end_date: date | None = Query(default=None),
    franchise_id: UUID | None = Query(default=None),
    format: Literal["json", "csv", "xlsx"] = Query(default="json"),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    scoped_franchise = _require_report_scope(franchise_id, current_user)
    s_date, e_date = _resolve_dates(start_date, end_date)
    filters = [Order.status == OrderStatus.COMPLETED, Order.bill_date >= s_date, Order.bill_date <= e_date]
    if scoped_franchise is not None:
        filters.append(Order.franchise_id == scoped_franchise)

    rows = db.execute(
        select(
            User.id,
            User.full_name,
            User.username,
            User.last_login_at,
            func.count(Order.id).label("bills_created"),
            func.coalesce(func.sum(Order.grand_total), Decimal("0.00")).label("total_revenue"),
        )
        .join(Order, Order.cashier_id == User.id)
        .where(*filters)
        .group_by(User.id, User.full_name, User.username, User.last_login_at)
        .order_by(func.sum(Order.grand_total).desc())
    ).all()

    data = [
        CashierPerformanceRow(
            cashier_id=r.id,
            cashier_name=r.full_name,
            username=r.username,
            bills_created=int(r.bills_created),
            total_revenue=Decimal(r.total_revenue),
            average_bill=(Decimal(r.total_revenue) / int(r.bills_created)).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP) if r.bills_created else Decimal("0.00"),
            last_login_at=r.last_login_at,
        )
        for r in rows
    ]
    headers = ["Cashier Name", "Username", "Bills Created", "Total Revenue (INR)", "Average Bill (INR)", "Last Login"]
    table_rows = [[d.cashier_name, d.username, d.bills_created, float(d.total_revenue), float(d.average_bill), d.last_login_at.isoformat() if d.last_login_at else ""] for d in data]
    if format == "csv":
        return _csv_response(f"cashier-performance-{s_date}-to-{e_date}.csv", headers, table_rows)
    if format == "xlsx":
        return _xlsx_response(f"cashier-performance-{s_date}-to-{e_date}.xlsx", "Cashier Report", headers, table_rows)
    return data


@router.get("/customers")
def customers_report(
    franchise_id: UUID | None = Query(default=None),
    search: str | None = Query(default=None),
    format: Literal["json", "csv", "xlsx"] = Query(default="json"),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    scoped_franchise = _require_report_scope(franchise_id, current_user)
    filters = []
    if scoped_franchise is not None:
        filters.append(Customer.franchise_id == scoped_franchise)
    if search and search.strip():
        term = f"%{search.strip()}%"
        filters.append((Customer.phone.ilike(term)) | (Customer.name.ilike(term)))

    rows = db.execute(
        select(
            Customer.id,
            Customer.name,
            Customer.phone,
            Franchise.outlet_code,
            Customer.total_orders,
            Customer.total_spent,
            Customer.updated_at,
        )
        .join(Franchise, Franchise.id == Customer.franchise_id)
        .where(*filters)
        .order_by(Customer.total_spent.desc())
        .limit(200)
    ).all()

    data = [
        CustomerReportRow(
            customer_id=r.id,
            name=r.name,
            phone=r.phone,
            outlet_code=r.outlet_code,
            total_orders=int(r.total_orders),
            total_spent=Decimal(r.total_spent),
            customer_type="Repeat" if int(r.total_orders) > 1 else "New",
            last_visit_at=r.updated_at,
        )
        for r in rows
    ]
    headers = ["Name", "Phone", "Outlet", "Total Orders", "Total Spent (INR)", "Segment", "Last Visit"]
    table_rows = [[d.name or "Guest", d.phone, d.outlet_code, d.total_orders, float(d.total_spent), d.customer_type, d.last_visit_at.isoformat()] for d in data]
    if format == "csv":
        return _csv_response("customers-report.csv", headers, table_rows)
    if format == "xlsx":
        return _xlsx_response("customers-report.xlsx", "Customers", headers, table_rows)
    return data


@router.get("/coupons")
def coupons_report(
    start_date: date | None = Query(default=None),
    end_date: date | None = Query(default=None),
    franchise_id: UUID | None = Query(default=None),
    format: Literal["json", "csv", "xlsx"] = Query(default="json"),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    scoped_franchise = _require_report_scope(franchise_id, current_user)
    s_date, e_date = _resolve_dates(start_date, end_date)
    filters = [
        Order.status == OrderStatus.COMPLETED,
        Order.bill_date >= s_date,
        Order.bill_date <= e_date,
        Order.coupon_id.isnot(None),
    ]
    if scoped_franchise is not None:
        filters.append(Order.franchise_id == scoped_franchise)

    rows = db.execute(
        select(
            Coupon.id,
            Coupon.code,
            Coupon.coupon_type,
            func.count(Order.id).label("used_count"),
            func.coalesce(func.sum(Order.coupon_discount), Decimal("0.00")).label("total_discount"),
            func.coalesce(func.sum(Order.grand_total), Decimal("0.00")).label("revenue_generated"),
        )
        .join(Order, Order.coupon_id == Coupon.id)
        .where(*filters)
        .group_by(Coupon.id, Coupon.code, Coupon.coupon_type)
        .order_by(func.count(Order.id).desc())
    ).all()

    data = [
        CouponReportRow(
            coupon_id=r.id,
            code=r.code,
            coupon_type=r.coupon_type,
            used_count=int(r.used_count),
            total_discount_given=Decimal(r.total_discount),
            revenue_generated=Decimal(r.revenue_generated),
        )
        for r in rows
    ]
    headers = ["Coupon Code", "Type", "Uses", "Total Discount (INR)", "Revenue Generated (INR)"]
    table_rows = [[d.code, d.coupon_type, d.used_count, float(d.total_discount_given), float(d.revenue_generated)] for d in data]
    if format == "csv":
        return _csv_response(f"coupons-report-{s_date}-to-{e_date}.csv", headers, table_rows)
    if format == "xlsx":
        return _xlsx_response(f"coupons-report-{s_date}-to-{e_date}.xlsx", "Coupon Performance", headers, table_rows)
    return data


@router.get("/orders")
def orders_timeline_report(
    start_date: date | None = Query(default=None),
    end_date: date | None = Query(default=None),
    franchise_id: UUID | None = Query(default=None),
    order_source: str | None = Query(default=None),
    order_status: OrderStatus | None = Query(default=None),
    search: str | None = Query(default=None),
    format: Literal["json", "csv", "xlsx"] = Query(default="json"),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    scoped_franchise = _require_report_scope(franchise_id, current_user)
    s_date, e_date = _resolve_dates(start_date, end_date)
    filters = [Order.bill_date >= s_date, Order.bill_date <= e_date]
    if scoped_franchise is not None:
        filters.append(Order.franchise_id == scoped_franchise)
    if order_source and order_source.strip():
        filters.append(Order.order_source == order_source.strip().lower())
    if order_status is not None:
        filters.append(Order.status == order_status)
    if search and search.strip():
        term = f"%{search.strip()}%"
        filters.append((Order.bill_number.ilike(term)) | (Order.external_order_number.ilike(term)))

    rows = db.execute(
        select(
            Order.id,
            Order.bill_number,
            Order.bill_date,
            Franchise.outlet_code,
            Order.order_source,
            Order.payment_mode,
            Order.status,
            Order.subtotal,
            Order.packing_charge,
            Order.discount_amount,
            Order.coupon_discount,
            Order.grand_total,
            Order.created_at,
        )
        .join(Franchise, Franchise.id == Order.franchise_id)
        .where(*filters)
        .order_by(Order.created_at.desc())
        .limit(250)
    ).all()

    data = [
        OrderTimelineRow(
            id=r.id,
            bill_number=r.bill_number,
            bill_date=r.bill_date,
            outlet_code=r.outlet_code,
            order_source=r.order_source,
            payment_mode=r.payment_mode.value,
            status=r.status.value,
            subtotal=Decimal(r.subtotal),
            packing_charge=Decimal(r.packing_charge),
            discount_amount=Decimal(r.discount_amount),
            coupon_discount=Decimal(r.coupon_discount),
            grand_total=Decimal(r.grand_total),
            created_at=r.created_at,
        )
        for r in rows
    ]
    headers = ["Bill #", "Date", "Outlet", "Source", "Payment", "Status", "Subtotal", "Packing", "Discount", "Coupon", "Grand Total"]
    table_rows = [[d.bill_number, d.bill_date.isoformat(), d.outlet_code, d.order_source.upper(), d.payment_mode.upper(), d.status.upper(), float(d.subtotal), float(d.packing_charge), float(d.discount_amount), float(d.coupon_discount), float(d.grand_total)] for d in data]
    if format == "csv":
        return _csv_response(f"orders-report-{s_date}-to-{e_date}.csv", headers, table_rows)
    if format == "xlsx":
        return _xlsx_response(f"orders-report-{s_date}-to-{e_date}.xlsx", "Orders Timeline", headers, table_rows)
    return data
