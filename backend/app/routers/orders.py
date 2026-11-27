from datetime import date, datetime, timedelta

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy.orm import Session

from ..database import get_db
from ..models import (
    AgentTrace,
    CostRecord,
    Member,
    Order,
    OrderRequirement,
    Quote,
    Task,
)
from ..security import current_member, require_leader
from ..serializers import iso, order_summary, quote_dict, workspace
from ..services import costing, extraction
from ..services.common import audit, notify_leaders, trace

router = APIRouter(prefix="/api", tags=["orders"])

STATUS_FLOW = ["intake", "quoted", "accepted", "allocated", "in_production", "quality",
               "earnings", "payout_approved", "paid", "delivered"]


class OrderIn(BaseModel):
    title: str | None = None
    buyer_name: str | None = None
    buyer_phone: str | None = None
    product_category: str = "garments"
    quantity: int = 0
    unit: str = "units"
    deadline: str | None = None
    offered_price: float = 0
    channel: str = "text"
    transcript: str | None = None
    specs: dict = {}
    quality_requirements: str | None = None
    material_requirements: str | None = None
    packaging: str | None = None
    delivery_location: str | None = None
    confidence: float = 1.0
    missing_fields: list[str] = []


class QuoteDecision(BaseModel):
    decision: str                     # accept | revise | decline
    offered_price: float | None = None
    margin_pct: float | None = None
    notes: str | None = None


class TaskPatch(BaseModel):
    quantity: int | None = None
    rate_per_unit: float | None = None
    planned_start: str | None = None
    planned_end: str | None = None


def get_order(db: Session, order_id: int, member: Member) -> Order:
    order = db.get(Order, order_id)
    if not order or order.group_id != member.group_id:
        raise HTTPException(404, "Order not found")
    return order


def task_template(category: str, quantity: int, deadline: date, start: date | None = None):
    from ..seed import TEMPLATES
    rows = TEMPLATES.get(category, TEMPLATES["garments"])
    start = start or date.today()
    out = []
    for index, (name, skill, rate, name_kn) in enumerate(rows):
        out.append({
            "name": name, "name_kn": name_kn, "sequence": index + 1,
            "skill_code": skill, "quantity": quantity, "rate_per_unit": rate,
            "planned_start": start + timedelta(days=index * 2),
            "planned_end": deadline - timedelta(days=max(0, len(rows) - index - 1)),
        })
    return out


@router.post("/orders/extract")
def extract_order(body: dict, member: Member = Depends(current_member)):
    text = (body or {}).get("text", "")
    if not text.strip():
        raise HTTPException(400, "Provide a voice transcript or document text")
    return extraction.extract(text)


@router.get("/orders/sample-transcript")
def sample(member: Member = Depends(current_member)):
    return {"text": extraction.SAMPLE_TRANSCRIPT}


@router.get("/task-templates")
def templates(member: Member = Depends(current_member)):
    from ..seed import TEMPLATES
    return {"templates": {cat: [{"name": n, "skill_code": s, "rate_per_unit": r, "name_kn": kn}
                                for n, s, r, kn in rows]
                          for cat, rows in TEMPLATES.items()}}


@router.get("/orders")
def list_orders(status: str | None = None, member: Member = Depends(current_member),
                db: Session = Depends(get_db)):
    q = db.query(Order).filter(Order.group_id == member.group_id)
    if status and status != "all":
        if status == "live":
            q = q.filter(Order.status.notin_(("delivered", "cancelled")))
        else:
            q = q.filter(Order.status == status)
    orders = q.order_by(Order.created_at.desc()).all()
    return {"orders": [order_summary(o, db) for o in orders]}


@router.post("/orders")
def create_order(body: OrderIn, leader: Member = Depends(require_leader),
                 db: Session = Depends(get_db)):
    today = date.today()
    fields = body.model_dump()
    extracted = {}
    if body.transcript:
        extracted = extraction.extract(body.transcript)
        for key, value in extracted["fields"].items():
            if key in ("title", "buyer_name", "quantity", "offered_price",
                       "product_category", "specs", "quality_requirements",
                       "material_requirements") and not fields.get(key):
                fields[key] = value
        if not fields.get("deadline") and extracted["fields"].get("deadline"):
            fields["deadline"] = extracted["fields"]["deadline"]

    deadline = date.fromisoformat(fields["deadline"]) if fields.get("deadline") else today + timedelta(days=10)
    if deadline <= today:
        raise HTTPException(400, "The deadline must be in the future")
    if not fields.get("quantity"):
        raise HTTPException(400, "Quantity is required")
    if not fields.get("offered_price"):
        raise HTTPException(400, "The buyer's offered price is required")

    count = db.query(Order).filter(Order.group_id == leader.group_id).count() + 1
    code = f"UNN-{today.year}-{count + 8:03d}"
    while db.query(Order).filter(Order.code == code).first():
        count += 1
        code = f"UNN-{today.year}-{count + 8:03d}"

    order = Order(group_id=leader.group_id, code=code,
                  title=fields.get("title") or f"{fields['quantity']} {fields.get('unit', 'units')}",
                  buyer_name=fields.get("buyer_name") or "Buyer (to be confirmed)",
                  buyer_phone=fields.get("buyer_phone"), product_category=fields["product_category"],
                  quantity=int(fields["quantity"]), unit=fields.get("unit") or "units",
                  deadline=deadline, offered_price=float(fields["offered_price"]),
                  channel=fields.get("channel") or "text", status="intake",
                  created_by=leader.id)
    db.add(order)
    db.flush()

    db.add(OrderRequirement(
        order_id=order.id, product_type=fields.get("title") or extracted.get("fields", {}).get("title"),
        specs=fields.get("specs") or {}, quality_requirements=fields.get("quality_requirements"),
        material_requirements=fields.get("material_requirements"),
        packaging=fields.get("packaging"), delivery_location=fields.get("delivery_location"),
        extracted_from=fields.get("channel") or "text",
        confidence=fields.get("confidence", extracted.get("confidence", 1.0)),
        missing_fields=fields.get("missing_fields") or extracted.get("missing_fields", []),
        confirmed_by=leader.id, confirmed_at=datetime.utcnow()))

    for row in task_template(fields["product_category"], int(fields["quantity"]), deadline):
        db.add(Task(order_id=order.id, **row))

    trace(db, order.id, "Order & Quote Agent", 1,
          "Order captured via " + (fields.get("channel") or "text"),
          (fields.get("transcript") or "")[:280], "intake")
    if extracted:
        trace(db, order.id, "Order & Quote Agent", 2, "Requirements extracted",
              f"Fields found: {', '.join(extracted['fields'].keys()) or 'none'}. "
              f"Missing: {', '.join(extracted['missing_fields']) or 'none'}.",
              "extraction")
    trace(db, order.id, "Order & Quote Agent", 3, "Task structure prepared",
          "Production template applied and labour estimated from the group rate card.",
          "costing")
    audit(db, leader, "order.created", "order", order.id, order_id=order.id,
          detail={"code": code, "quantity": order.quantity, "offer": order.offered_price})
    notify_leaders(db, leader.group_id, f"New order {code} captured",
                   f"{order.title} from {order.buyer_name}. Run the cost sheet to test viability.",
                   "info", order.id, f"/app/orders/{order.id}")
    db.commit()
    return order_summary(order, db)


@router.get("/orders/{order_id}")
def get_workspace(order_id: int, member: Member = Depends(current_member),
                  db: Session = Depends(get_db)):
    order = get_order(db, order_id, member)
    if member.role == "member":
        # members only see their own slice of the order
        raise HTTPException(403, "Open your own workspace for order details")
    return workspace(db, order)


@router.patch("/orders/{order_id}")
def patch_order(order_id: int, body: dict, leader: Member = Depends(require_leader),
                db: Session = Depends(get_db)):
    order = get_order(db, order_id, leader)
    allowed = {"title", "buyer_name", "buyer_phone", "product_category", "quantity",
               "unit", "offered_price", "buyer_offer_notes"}
    changes = {}
    for key, value in (body or {}).items():
        if key in allowed:
            if key == "deadline" and value:
                value = date.fromisoformat(value)
            setattr(order, key, value)
            changes[key] = value
    if body.get("deadline"):
        order.deadline = date.fromisoformat(body["deadline"])
        changes["deadline"] = order.deadline.isoformat()
    audit(db, leader, "order.updated", "order", order.id, order_id=order.id, detail=changes)
    db.commit()
    return order_summary(order, db)


# -------------------------------------------------------------------- costing
@router.post("/orders/{order_id}/quote")
def prepare_quote(order_id: int, body: dict | None = None,
                  leader: Member = Depends(require_leader), db: Session = Depends(get_db)):
    order = get_order(db, order_id, leader)
    existing = (db.query(Quote).filter(Quote.order_id == order.id)
                .order_by(Quote.version.desc()).first())
    if existing:
        return quote_dict(existing)

    margin = float((body or {}).get("margin_pct") or leader.group.default_margin_pct or 12)
    quote = Quote(order_id=order.id, version=1, margin_pct=margin,
                  offered_price=order.offered_price, created_by=leader.id)
    db.add(quote)
    db.flush()
    lines = costing.zero_quote_lines(order, db)
    for line in lines:
        line.quote_id = quote.id
        db.add(line)
    db.flush()
    costing.recompute(db, quote, lines)
    quote.status = "recommended"
    trace(db, order.id, "Order & Quote Agent", 4, "Cost sheet prepared",
          f"{len(lines)} cost lines built from the category benchmark and the group rate card. "
          f"Total cost ₹{quote.total_cost:,.0f}, viable price ₹{quote.viable_price:,.0f}.",
          "costing")
    if quote.recommendation in ("thin", "unviable"):
        trace(db, order.id, "Order & Quote Agent", 5, "Viability warning raised",
              quote.warning or "", "costing")
    audit(db, leader, "quote.prepared", "quote", quote.id, order_id=order.id,
          detail={"total_cost": quote.total_cost, "recommendation": quote.recommendation})
    db.commit()
    return quote_dict(quote)


@router.patch("/cost-lines/{line_id}")
def update_cost_line(line_id: int, body: dict, leader: Member = Depends(require_leader),
                     db: Session = Depends(get_db)):
    line = db.get(CostRecord, line_id)
    if not line:
        raise HTTPException(404, "Cost line not found")
    order = get_order(db, line.order_id, leader)
    if "amount" in body:
        line.amount = float(body["amount"])
    if "status" in body:
        if body["status"] not in ("estimated", "entered", "verified", "approved"):
            raise HTTPException(400, "Unknown cost status")
        line.status = body["status"]
        if body["status"] in ("verified", "approved"):
            line.verified_by = leader.id
    if body.get("label"):
        line.label = body["label"]
    quote = (db.query(Quote).filter(Quote.order_id == order.id)
             .order_by(Quote.version.desc()).first())
    if quote:
        costing.recompute(db, quote)
    audit(db, leader, "cost_line.updated", "cost_record", line.id, order_id=order.id,
          detail={"label": line.label, "amount": line.amount, "status": line.status})
    db.commit()
    return {"ok": True, "quote": quote_dict(quote) if quote else None}


@router.post("/orders/{order_id}/quote/recompute")
def recompute_quote(order_id: int, body: dict | None = None,
                    leader: Member = Depends(require_leader), db: Session = Depends(get_db)):
    order = get_order(db, order_id, leader)
    quote = (db.query(Quote).filter(Quote.order_id == order.id)
             .order_by(Quote.version.desc()).first())
    if not quote:
        raise HTTPException(400, "Prepare a cost sheet first")
    if body and body.get("offered_price") is not None:
        quote.offered_price = float(body["offered_price"])
        order.offered_price = float(body["offered_price"])
    if body and body.get("margin_pct") is not None:
        quote.margin_pct = float(body["margin_pct"])
    costing.recompute(db, quote)
    db.commit()
    return quote_dict(quote)


@router.post("/orders/{order_id}/quote/decision")
def quote_decision(order_id: int, body: QuoteDecision, leader: Member = Depends(require_leader),
                   db: Session = Depends(get_db)):
    order = get_order(db, order_id, leader)
    quote = (db.query(Quote).filter(Quote.order_id == order.id)
             .order_by(Quote.version.desc()).first())
    if not quote:
        raise HTTPException(400, "Prepare a cost sheet first")
    if quote.recommendation == "pending":
        raise HTTPException(400, "Record the buyer's offer before deciding")

    if body.decision == "revise":
        new_version = quote.version + 1
        revised = Quote(order_id=order.id, version=new_version,
                        margin_pct=body.margin_pct if body.margin_pct is not None else quote.margin_pct,
                        offered_price=body.offered_price if body.offered_price is not None else quote.offered_price,
                        created_by=leader.id, status="recommended", notes=body.notes)
        db.add(revised)
        db.flush()
        quote.status = "superseded"
        costing.recompute(db, revised)
        if body.offered_price is not None:
            order.offered_price = float(body.offered_price)
        order.status = "quoted"
        audit(db, leader, "quote.revised", "quote", revised.id, order_id=order.id,
              detail={"version": new_version, "offer": revised.offered_price,
                      "surplus": revised.surplus})
        db.commit()
        return quote_dict(revised)

    if body.decision == "accept":
        if quote.recommendation in ("thin", "unviable") and not (body.notes or "").strip():
            raise HTTPException(
                400,
                "This offer is below the group-approved margin. Record why the group is "
                "accepting it before confirming — the reason is kept in the audit record.")
        quote.status = "accepted"
        quote.approved_by = leader.id
        quote.approved_at = datetime.utcnow()
        quote.notes = body.notes or quote.notes
        order.status = "accepted"
        if body.offered_price:
            order.offered_price = float(body.offered_price)
            quote.offered_price = float(body.offered_price)
            costing.recompute(db, quote)
        trace(db, order.id, "Order & Quote Agent", 6, "Quote accepted by the leader",
              f"Accepted at ₹{quote.offered_price:,.0f} with ₹{quote.surplus:,.0f} surplus. "
              f"Recorded reason: {body.notes or 'none recorded'}.", "approval")
        notify_leaders(db, leader.group_id, f"{order.code} accepted",
                       f"Quote accepted. Next step: run the allocation plan.", "success",
                       order.id, f"/app/orders/{order.id}")
        audit(db, leader, "quote.accepted", "quote", quote.id, order_id=order.id,
              detail={"offer": quote.offered_price, "surplus": quote.surplus})
        db.commit()
        return quote_dict(quote)

    if body.decision == "decline":
        quote.status = "declined"
        quote.approved_by = leader.id
        quote.approved_at = datetime.utcnow()
        quote.notes = body.notes or quote.notes
        order.status = "cancelled"
        audit(db, leader, "quote.declined", "quote", quote.id, order_id=order.id,
              detail={"offer": quote.offered_price, "reason": body.notes})
        db.commit()
        return quote_dict(quote)

    raise HTTPException(400, "Decision must be accept, revise or decline")


# ---------------------------------------------------------------------- tasks
@router.get("/tasks/templates")
def task_templates(member: Member = Depends(current_member)):
    from ..seed import TEMPLATES
    return {"templates": {cat: [{"name": n, "skill_code": s, "rate_per_unit": r,
                                 "name_kn": kn} for n, s, r, kn in rows]
                          for cat, rows in TEMPLATES.items()}}


@router.patch("/tasks/{task_id}")
def patch_task(task_id: int, body: TaskPatch, leader: Member = Depends(require_leader),
               db: Session = Depends(get_db)):
    task = db.get(Task, task_id)
    if not task:
        raise HTTPException(404, "Task not found")
    order = get_order(db, task.order_id, leader)
    if body.quantity is not None:
        task.quantity = body.quantity
    if body.rate_per_unit is not None:
        task.rate_per_unit = body.rate_per_unit
    if body.planned_start:
        task.planned_start = date.fromisoformat(body.planned_start)
    if body.planned_end:
        task.planned_end = date.fromisoformat(body.planned_end)
    audit(db, leader, "task.updated", "task", task.id, order_id=order.id,
          detail=body.model_dump(exclude_none=True))
    db.commit()
    return {"ok": True}


@router.post("/orders/{order_id}/regenerate-tasks")
def regenerate_tasks(order_id: int, leader: Member = Depends(require_leader),
                     db: Session = Depends(get_db)):
    order = get_order(db, order_id, leader)
    if db.query(Task).filter(Task.order_id == order.id).count():
        raise HTTPException(400, "This order already has a task structure")
    for row in task_template(order.product_category, order.quantity, order.deadline):
        db.add(Task(order_id=order.id, **row))
    audit(db, leader, "tasks.templated", "order", order.id, order_id=order.id)
    db.commit()
    return {"ok": True}


@router.post("/orders/{order_id}/status")
def set_status(order_id: int, body: dict, leader: Member = Depends(require_leader),
               db: Session = Depends(get_db)):
    order = get_order(db, order_id, leader)
    target = (body or {}).get("status")
    if target not in STATUS_FLOW + ["cancelled"]:
        raise HTTPException(400, "Unknown status")
    order.status = target
    audit(db, leader, "order.status_changed", "order", order.id, order_id=order.id,
          detail={"status": target})
    db.commit()
    return order_summary(order, db)
