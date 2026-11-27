"""Fulfilment reliability profile + consent-based sharing."""
from __future__ import annotations

import secrets
from collections import Counter

from sqlalchemy.orm import Session

from ..models import DeliveryRecord, Order


def profile(db: Session, group_id: int) -> dict:
    records = (db.query(DeliveryRecord)
               .join(Order, DeliveryRecord.order_id == Order.id)
               .filter(Order.group_id == group_id)
               .order_by(DeliveryRecord.delivery_date.desc())
               .all())
    orders = {o.id: o for o in db.query(Order).filter(Order.group_id == group_id).all()}
    total_orders = len(records)
    on_time = len([r for r in records if r.on_time])
    delivered = sum(r.delivered_qty or 0 for r in records)
    accepted = sum(r.accepted_qty or 0 for r in records)
    rejected = sum(r.rejected_qty or 0 for r in records)
    rework = sum(r.rework_count or 0 for r in records)
    confirmed = len([r for r in records if r.buyer_confirmed])

    rows = []
    for r in records:
        order = orders.get(r.order_id)
        rows.append({
            "order_id": r.order_id,
            "code": order.code if order else f"#{r.order_id}",
            "title": order.title if order else "",
            "category": order.product_category if order else "",
            "buyer": order.buyer_name if order else "",
            "delivered_qty": r.delivered_qty,
            "accepted_qty": r.accepted_qty,
            "rejected_qty": r.rejected_qty,
            "delivery_date": r.delivery_date.isoformat() if r.delivery_date else None,
            "deadline": r.deadline.isoformat() if r.deadline else None,
            "on_time": r.on_time,
            "quality_outcome": r.quality_outcome,
            "rework_count": r.rework_count,
            "buyer_confirmed": r.buyer_confirmed,
            "notes": r.notes,
        })
    by_category = Counter(rows and [r["category"] for r in rows] or [])
    streaks = 0
    for r in rows:                       # rows are newest first
        if r["on_time"]:
            streaks += 1
        else:
            break
    return {
        "orders_completed": total_orders,
        "on_time_orders": on_time,
        "on_time_pct": round(on_time / total_orders * 100, 1) if total_orders else 0.0,
        "current_on_time_streak": streaks,
        "units_delivered": delivered,
        "units_accepted": accepted,
        "units_rejected": rejected,
        "acceptance_rate_pct": min(100.0, round(accepted / delivered * 100, 1)) if delivered else 0.0,
        "rework_incidents": rework,
        "buyer_confirmed_orders": confirmed,
        "categories": dict(by_category),
        "records": rows,
        "evidence_note": ("Every figure is derived from recorded orders, inspections and "
                          "delivery confirmations. This is evidence of reliability - it is not a "
                          "credit score and does not approve any loan."),
    }


def create_share(db: Session, delivery: DeliveryRecord, party: str, scope: str) -> DeliveryRecord:
    if not delivery.share_token:
        delivery.share_token = secrets.token_urlsafe(16)
    shared = list(delivery.shared_with or [])
    shared.append({"party": party, "scope": scope})
    delivery.shared_with = shared
    return delivery


def public_report(db: Session, token: str) -> dict | None:
    delivery = db.query(DeliveryRecord).filter(DeliveryRecord.share_token == token).first()
    if not delivery:
        return None
    order = db.get(Order, delivery.order_id)
    group = order.group if order else None
    return {
        "group": {"name": group.name if group else "", "village": group.village if group else "",
                  "district": group.district if group else "", "state": group.state if group else ""},
        "order": {"code": order.code if order else "", "title": order.title if order else "",
                  "category": order.product_category if order else ""},
        "delivery": {
            "delivered_qty": delivery.delivered_qty, "accepted_qty": delivery.accepted_qty,
            "rejected_qty": delivery.rejected_qty,
            "delivery_date": delivery.delivery_date.isoformat() if delivery.delivery_date else None,
            "deadline": delivery.deadline.isoformat() if delivery.deadline else None,
            "on_time": delivery.on_time, "quality_outcome": delivery.quality_outcome,
            "buyer_confirmed": delivery.buyer_confirmed, "rework_count": delivery.rework_count,
        },
        "shared_with": delivery.shared_with,
        "disclaimer": ("Shared by the SHG with consent for supplier evaluation only. Contains "
                       "no member financial data or personal information."),
    }
