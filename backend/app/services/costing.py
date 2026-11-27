"""
Deterministic costing engine.

Responsibility boundary (per the blueprint): the LLM never invents money.
Every number below comes from arithmetic over stored, status-tagged inputs.
Each cost line carries a status - estimated, entered, verified, approved - so
the UI can show "estimates are not facts".

Quote recommendation bands
    offer >= viable price (cost + group margin)   -> viable
    cost <= offer < viable price                  -> thin   (below approved margin)
    offer < cost                                  -> unviable (real loss)
"""
from __future__ import annotations

from typing import Iterable

from sqlalchemy.orm import Session

from ..models import CostRecord, Order, Quote, Task

COMPONENTS = [
    ("materials", "Raw materials"),
    ("labour", "Labour"),
    ("packaging", "Packaging"),
    ("transport", "Transport"),
    ("overhead", "Overhead"),
    ("contingency", "Contingency / rework reserve"),
]

# Illustrative per-unit benchmarks used only to pre-fill the cost sheet.
# They are marked `estimated` until a leader or accountant verifies them.
CATEGORY_BENCHMARK = {
    "garments": {"materials": 85.0, "packaging": 6.0, "transport": 4.0, "overhead": 8.0},
    "food": {"materials": 25.0, "packaging": 3.2, "transport": 2.2, "overhead": 1.6},
    "handicrafts": {"materials": 26.0, "packaging": 3.0, "transport": 2.0, "overhead": 2.2},
    "packaged": {"materials": 16.0, "packaging": 3.6, "transport": 1.8, "overhead": 1.4},
}


def zero_quote_lines(order: Order, db: Session) -> list[CostRecord]:
    """Pre-fill a cost sheet for an order using benchmarks + task rates."""
    bench = CATEGORY_BENCHMARK.get(order.product_category or "garments",
                                  CATEGORY_BENCHMARK["garments"])
    qty = order.quantity or 0
    tasks = db.query(Task).filter(Task.order_id == order.id).all()
    labour_est = sum(t.quantity * t.rate_per_unit for t in tasks) if tasks else round(qty * 15.0, 2)
    rows = [
        CostRecord(order_id=order.id, component="materials", label="Fabric / raw material",
                   amount=round(bench["materials"] * qty, 2), status="estimated",
                   source="category benchmark"),
        CostRecord(order_id=order.id, component="labour", label="Member labour (task rate card)",
                   amount=round(labour_est, 2), status="estimated", source="rate card"),
        CostRecord(order_id=order.id, component="packaging", label="Packaging material",
                   amount=round(bench["packaging"] * qty, 2), status="estimated",
                   source="category benchmark"),
        CostRecord(order_id=order.id, component="transport", label="Transport to buyer",
                   amount=round(bench["transport"] * qty, 2), status="estimated",
                   source="category benchmark"),
        CostRecord(order_id=order.id, component="overhead", label="Overhead (power, rent, admin)",
                   amount=round(bench["overhead"] * qty, 2), status="estimated",
                   source="category benchmark"),
        CostRecord(order_id=order.id, component="contingency",
                   label="Contingency / expected rework", amount=round(0.04 * bench["materials"] * qty, 2),
                   status="estimated", source="group policy"),
    ]
    return rows


def recompute(db: Session, quote: Quote, lines: Iterable[CostRecord] | None = None) -> Quote:
    lines = list(lines) if lines is not None else db.query(CostRecord).filter(
        CostRecord.order_id == quote.order_id).all()
    totals = {key: 0.0 for key, _ in COMPONENTS}
    unverified = []
    for line in lines:
        if line.component in totals:
            totals[line.component] += float(line.amount or 0)
        if (line.status or "estimated") in ("estimated", "entered"):
            unverified.append(line.label or line.component)

    for key, _ in COMPONENTS:
        setattr(quote, key, round(totals[key], 2))

    total_cost = round(sum(totals.values()), 2)
    quote.total_cost = total_cost
    quote.viable_price = round(total_cost * (1 + (quote.margin_pct or 0) / 100), 2)
    quote.offered_price = float(quote.offered_price or 0)
    quote.surplus = round(quote.offered_price - total_cost, 2)
    quote.effective_margin_pct = round((quote.surplus / total_cost) * 100, 2) if total_cost else 0.0

    if quote.offered_price <= 0:
        quote.recommendation = "pending"
        quote.warning = "Buyer offer not recorded yet — enter the offered price to test viability."
    elif quote.surplus < 0:
        quote.recommendation = "unviable"
        quote.warning = (
            f"At this price the group may lose about ₹{abs(quote.surplus):,.0f} based on the "
            f"current cost inputs. Consider negotiating to at least ₹{quote.viable_price:,.0f}."
        )
    elif quote.offered_price < quote.viable_price:
        gap = round(quote.viable_price - quote.offered_price, 2)
        quote.recommendation = "thin"
        quote.warning = (
            f"The offer covers costs but is ₹{gap:,.0f} below the group-approved "
            f"{quote.margin_pct:.0f}% margin. Negotiate or accept with a recorded reason."
        )
    else:
        quote.recommendation = "viable"
        quote.warning = None

    rationale = [
        f"Total cost is ₹{total_cost:,.0f} across {len([l for l in lines if (l.amount or 0) != 0])} cost lines.",
        f"Break-even price is ₹{total_cost:,.0f}; viable price at {quote.margin_pct:.0f}% margin "
        f"is ₹{quote.viable_price:,.0f}.",
    ]
    if unverified:
        rationale.append(
            "Still unverified: " + ", ".join(unverified[:5]) +
            (f" (+{len(unverified) - 5} more)" if len(unverified) > 5 else "") +
            ". Treat the recommendation as provisional until these are verified."
        )
    if quote.surplus:
        rationale.append(f"At the buyer's offer the surplus is ₹{quote.surplus:,.0f} "
                         f"({quote.effective_margin_pct:.1f}% on cost).")
    quote.rationale = rationale
    return quote


def pnl(db: Session, order_id: int) -> dict:
    """Order-level financial view: revenue - (costs + rework)."""
    from ..models import MemberEarning, ReworkRecord

    quote = (db.query(Quote).filter(Quote.order_id == order_id)
             .order_by(Quote.version.desc()).first())
    lines = db.query(CostRecord).filter(CostRecord.order_id == order_id).all()
    by_component = {key: 0.0 for key, _ in COMPONENTS}
    for line in lines:
        by_component[line.component] = round(
            by_component.get(line.component, 0) + float(line.amount or 0), 2)
    materials = by_component.get("materials", 0)
    labour = by_component.get("labour", 0)
    packaging = by_component.get("packaging", 0)
    transport = by_component.get("transport", 0)
    overhead = by_component.get("overhead", 0)
    contingency = by_component.get("contingency", 0)

    rework = db.query(ReworkRecord).filter(ReworkRecord.order_id == order_id).all()
    rework_cost = round(sum(float(r.cost_impact or 0) for r in rework), 2)
    total_cost = round(materials + labour + packaging + transport + overhead + contingency + rework_cost, 2)
    revenue = float(getattr(quote, "offered_price", 0) or 0)
    earnings = db.query(MemberEarning).filter(MemberEarning.order_id == order_id).all()
    allocated_to_members = round(sum(float(e.proposed_earnings or 0) for e in earnings), 2)
    return {
        "revenue": revenue,
        "materials": materials,
        "labour": labour,
        "packaging": packaging,
        "transport": transport,
        "overhead": overhead,
        "contingency": contingency,
        "rework": rework_cost,
        "total_cost": total_cost,
        "profit": round(revenue - total_cost, 2),
        "margin_pct": round(((revenue - total_cost) / revenue) * 100, 2) if revenue else 0.0,
        "member_earnings_calculated": allocated_to_members,
        "cost_statuses": {s: len([l for l in lines if (l.status or "estimated") == s])
                          for s in ("estimated", "entered", "verified", "approved")},
    }
