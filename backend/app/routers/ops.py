from datetime import date, datetime

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from ..database import get_db
from ..models import (
    AuditLog,
    Challenge,
    DeliveryRecord,
    Member,
    MemberEarning,
    Order,
    PassbookQuery,
    PaymentTransaction,
    PayoutApproval,
    ProductionUpdate,
    QualityInspection,
    ReworkRecord,
    SHGGroup,
    TaskAllocation,
)
from ..security import current_member, require_leader
from ..serializers import iso, order_summary
from ..services import reliability as reliability_service
from ..services.common import audit, notify_leaders, trace
from ..services.risk import deadline_risk

router = APIRouter(prefix="/api", tags=["ops"])

CAPABILITIES = [
    {"name": "Quote-first costing with loss warning", "state": "working",
     "detail": "Deterministic engine over six status-tagged cost lines. No model computes money."},
    {"name": "Voice / text / document order intake", "state": "working",
     "detail": "Browser speech recognition where available, plus a rule-based extractor that "
               "returns missing fields for leader confirmation."},
    {"name": "LLM requirement extraction", "state": "simulated",
     "detail": "The extractor is rule-based in this build. The same node accepts a Groq-compatible "
               "LLM call behind an environment variable in deployment."},
    {"name": "Constraint-based allocation with written reasons", "state": "working",
     "detail": "Capacity-weighted water-filling with fairness rebalance; OR-Tools can replace the "
               "solver without changing the explanations or the fairness audit."},
    {"name": "Challengeable allocation", "state": "working",
     "detail": "Any member can challenge her assignment; the leader answers or reruns the plan "
               "excluding her."},
    {"name": "Agentic recovery with human approval", "state": "working",
     "detail": "Impact analysis, ranked options with deadline/cost/workload trade-offs, and a hard "
               "approval gate before any plan changes."},
    {"name": "Stage-wise quality + rework traceability", "state": "working",
     "detail": "Four checkpoints, defect severity, rework cost and reinspection, linked to batch, "
               "member and task."},
    {"name": "Deterministic member earnings + audible passbook", "state": "working",
     "detail": "Accepted quantity x approved rate + approved bonus + approved adjustment, spoken in "
               "Kannada or English by on-device text to speech."},
    {"name": "Group-controlled payout", "state": "simulated",
     "detail": "Two-approver gate is real; the money movement is a sandbox transaction, clearly "
               "labelled, not a live payment rail."},
    {"name": "Offline-first progress updates", "state": "working",
     "detail": "On-device queue with idempotency keys, duplicate protection and conflict detection "
               "that never silently overwrites."},
    {"name": "Fulfilment reliability profile + consent sharing", "state": "working",
     "detail": "Built from recorded deliveries; the public report is token-scoped and contains no "
               "member financial data."},
    {"name": "WhatsApp / IVR passbook delivery", "state": "planned",
     "detail": "Designed, not built. Requires a channel partner and member consent."},
    {"name": "Computer-vision defect checks", "state": "planned",
     "detail": "Only sensible for narrow, standardised defects with validated training data."},
    {"name": "LokOS / eSaras / GeM integrations", "state": "planned",
     "detail": "Proposed. No partner API access has been granted or demonstrated."},
]


@router.get("/health")
def health(db: Session = Depends(get_db)):
    """Public liveness probe that also reports what the database actually holds.

    One GET tells you whether the API is up *and* whether the demo data is really
    there, without needing to sign in.
    """
    try:
        from ..models import Task

        counts = {
            "members": db.query(Member).count(),
            "orders": db.query(Order).count(),
            "tasks": db.query(Task).count(),
            "inspections": db.query(QualityInspection).count(),
            "earnings": db.query(MemberEarning).count(),
            "audit_entries": db.query(AuditLog).count(),
        }
        group = db.query(SHGGroup).first()
        return {
            "ok": True,
            "service": "unnati",
            "time": datetime.utcnow().isoformat(),
            "database": "ok",
            "group": group.name if group else None,
            "counts": counts,
            "seeded": counts["members"] > 0 and counts["orders"] > 0,
        }
    except Exception as exc:                      # pragma: no cover - diagnostic path
        return {"ok": False, "service": "unnati", "database": f"error: {exc}"}


@router.get("/capabilities")
def capabilities():
    return {"capabilities": CAPABILITIES,
            "legend": {"working": "implemented and demonstrable in this build",
                       "simulated": "runs on sandbox or illustrative data",
                       "planned": "designed, not built"}}


@router.get("/dashboard")
def dashboard(member: Member = Depends(require_leader), db: Session = Depends(get_db)):
    orders = (db.query(Order).filter(Order.group_id == member.group_id)
              .order_by(Order.created_at.desc()).all())
    live = [o for o in orders if o.status not in ("delivered", "cancelled")]
    delivered = [o for o in orders if o.status == "delivered"]

    exceptions = (db.query(ProductionUpdate)
                  .filter(ProductionUpdate.exception_type.isnot(None),
                          ProductionUpdate.resolved.is_(False)).all())
    reworks = (db.query(ReworkRecord)
               .filter(ReworkRecord.status.in_(("open", "in_progress"))).all())
    pending_earnings = (db.query(MemberEarning)
                        .filter(MemberEarning.status.in_(("calculated", "proposed"))).all())
    queries = (db.query(PassbookQuery).join(Member, PassbookQuery.member_id == Member.id)
               .filter(Member.group_id == member.group_id,
                       PassbookQuery.status == "open").all())
    challenges = (db.query(Challenge).filter(Challenge.status == "open").all())

    revenue_live = sum(o.offered_price or 0 for o in live)
    earnings_committed = sum(e.proposed_earnings or 0 for e in pending_earnings)
    payments = (db.query(PaymentTransaction)
                .filter(PaymentTransaction.status.in_(("paid", "partial"))).all())

    alerts = []
    for update in exceptions:
        order = db.get(Order, update.order_id)
        member_row = db.get(Member, update.member_id)
        alerts.append({
            "kind": "exception", "level": "high", "order_id": update.order_id,
            "code": order.code if order else "", "order_title": order.title if order else "",
            "title": f"{member_row.name if member_row else 'Member'} — "
                     f"{(update.exception_type or '').replace('_', ' ')}",
            "detail": update.exception_note or "Needs a recovery decision from the leader.",
            "action": "Review recovery options",
        })
    for rework in reworks:
        order = db.get(Order, rework.order_id)
        alerts.append({
            "kind": "rework", "level": "medium", "order_id": rework.order_id,
            "code": order.code if order else "", "order_title": order.title if order else "",
            "title": f"Rework open — {rework.quantity} pieces",
            "detail": rework.reason or "", "action": "Close rework",
        })
    if pending_earnings:
        alerts.append({
            "kind": "approval", "level": "medium", "order_id": None, "code": "",
            "order_title": "",
            "title": f"{len(pending_earnings)} earnings records awaiting approval",
            "detail": f"₹{earnings_committed:,.0f} proposed. Group approval is required before "
                      f"payment.", "action": "Open payouts",
        })
    if queries:
        alerts.append({
            "kind": "query", "level": "low", "order_id": None, "code": "", "order_title": "",
            "title": f"{len(queries)} passbook question(s) from members",
            "detail": "Answering these is how trust is maintained.", "action": "Answer questions",
        })
    for challenge in challenges:
        alerts.append({
            "kind": "challenge", "level": "medium", "order_id": challenge.order_id, "code": "",
            "order_title": "",
            "title": "Allocation challenged by a member",
            "detail": challenge.reason or "", "action": "Respond",
        })

    risks = []
    for order in live:
        risk = deadline_risk(db, order)
        if risk["level"] in ("high", "critical"):
            risks.append({"order_id": order.id, "code": order.code, "title": order.title,
                          "level": risk["level"], "projected_finish": risk["projected_finish"],
                          "deadline": risk["deadline"], "late_days": risk["late_days"]})

    return {
        "kpis": {
            "active_orders": len(live),
            "active_value": round(revenue_live, 2),
            "members_active": db.query(Member).filter(Member.group_id == member.group_id,
                                                      Member.is_active.is_(True)).count(),
            "units_in_production": sum(
                (o.quantity or 0) for o in live if o.status == "in_production"),
            "open_rework": len(reworks),
            "open_exceptions": len(exceptions),
            "earnings_awaiting_approval": round(earnings_committed, 2),
            "paid_to_members": round(sum(p.paid_amount or 0 for p in payments), 2),
            "delivered_orders": len(delivered),
            "on_time_pct": reliability_service.profile(db, member.group_id)["on_time_pct"],
        },
        "orders": [order_summary(o, db) for o in orders[:6]],
        "alerts": alerts,
        "risks": risks,
        "reliability": reliability_service.profile(db, member.group_id),
        "recent_audit": [{
            "id": a.id, "actor": a.actor_name, "action": a.action, "created_at": iso(a.created_at),
            "entity_type": a.entity_type, "order_id": a.order_id,
        } for a in (db.query(AuditLog).filter(AuditLog.group_id == member.group_id)
                    .order_by(AuditLog.created_at.desc()).limit(8).all())],
    }


@router.post("/orders/{order_id}/delivery")
def record_delivery(order_id: int, body: dict, leader: Member = Depends(require_leader),
                    db: Session = Depends(get_db)):
    order = db.get(Order, order_id)
    if not order or order.group_id != leader.group_id:
        raise HTTPException(404, "Order not found")
    existing = db.query(DeliveryRecord).filter(DeliveryRecord.order_id == order.id).first()
    if existing:
        raise HTTPException(400, "A delivery record already exists for this order")
    delivered = int(body.get("delivered_qty") or order.quantity or 0)
    accepted = int(body.get("accepted_qty") or delivered)
    delivery_date = date.fromisoformat(body.get("delivery_date")) if body.get("delivery_date") \
        else date.today()
    reworks = db.query(ReworkRecord).filter(ReworkRecord.order_id == order.id).count()
    record = DeliveryRecord(
        order_id=order.id, delivered_qty=delivered, accepted_qty=accepted,
        rejected_qty=max(0, delivered - accepted), delivery_date=delivery_date,
        deadline=order.deadline, on_time=delivery_date <= (order.deadline or delivery_date),
        buyer_confirmed=bool(body.get("buyer_confirmed", False)),
        quality_outcome=body.get("quality_outcome") or "accepted",
        rework_count=reworks, notes=body.get("notes"), recorded_by=leader.id)
    db.add(record)
    order.status = "delivered"
    trace(db, order.id, "Reliability Agent", 1, "Delivery record verified",
          f"{delivered} delivered, {accepted} accepted, "
          f"{'on time' if record.on_time else 'late'}. Added to the group's fulfilment profile.",
          "delivery_records")
    audit(db, leader, "delivery.recorded", "delivery", record.id, order_id=order.id,
          detail={"delivered": delivered, "accepted": accepted,
                  "on_time": record.on_time, "buyer_confirmed": record.buyer_confirmed})
    notify_leaders(db, leader.group_id, f"Delivery recorded — {order.code}",
                   "The reliability profile has been updated with this order.", "success",
                   order.id, "/app/reliability")
    db.commit()
    return {"ok": True, "on_time": record.on_time, "share_token": record.share_token}


@router.get("/reliability")
def reliability(member: Member = Depends(current_member), db: Session = Depends(get_db)):
    return reliability_service.profile(db, member.group_id)


@router.post("/reliability/share")
def share(body: dict, leader: Member = Depends(require_leader), db: Session = Depends(get_db)):
    order_id = body.get("order_id")
    party = (body.get("party") or "").strip()
    scope = body.get("scope") or "delivery summary"
    if not order_id or not party:
        raise HTTPException(400, "Choose an order and the party you are sharing with")
    delivery = db.query(DeliveryRecord).filter(DeliveryRecord.order_id == order_id).first()
    if not delivery:
        raise HTTPException(400, "Record a delivery before sharing a reliability report")
    reliability_service.create_share(db, delivery, party, scope)
    audit(db, leader, "reliability.shared", "delivery", delivery.id, order_id=order_id,
          detail={"party": party, "scope": scope})
    db.commit()
    return {"ok": True, "share_token": delivery.share_token,
            "shared_with": delivery.shared_with}


@router.get("/public/reliability/{token}")
def public_reliability(token: str, db: Session = Depends(get_db)):
    report = reliability_service.public_report(db, token)
    if not report:
        raise HTTPException(404, "This share link is no longer valid")
    return report


@router.get("/audit")
def audit_log(member: Member = Depends(current_member), limit: int = 100,
              order_id: int | None = None, action: str | None = None,
              db: Session = Depends(get_db)):
    q = db.query(AuditLog).filter(AuditLog.group_id == member.group_id)
    if order_id:
        q = q.filter(AuditLog.order_id == order_id)
    if action:
        q = q.filter(AuditLog.action.like(f"{action}%"))
    rows = q.order_by(AuditLog.created_at.desc()).limit(min(limit, 500)).all()
    return {"entries": [{
        "id": a.id, "actor": a.actor_name, "action": a.action, "entity_type": a.entity_type,
        "entity_id": a.entity_id, "order_id": a.order_id, "detail": a.detail,
        "created_at": iso(a.created_at),
    } for a in rows]}


@router.get("/sync/status")
def sync_status(member: Member = Depends(current_member), db: Session = Depends(get_db)):
    from ..models import SyncEvent

    events = (db.query(SyncEvent).filter(SyncEvent.member_id == member.id)
              .order_by(SyncEvent.created_at.desc()).limit(20).all())
    return {"events": [{"client_uuid": e.client_uuid, "outcome": e.outcome,
                        "detail": e.detail, "created_at": iso(e.created_at)}
                       for e in events]}
