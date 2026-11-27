from datetime import datetime

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy.orm import Session

from ..database import get_db
from ..models import (
    Member,
    MemberEarning,
    Order,
    PassbookQuery,
    PaymentTransaction,
    PayoutApproval,
    SHGGroup,
)
from ..security import current_member, require_leader
from ..serializers import earnings_payload, iso, order_summary
from ..services import earnings as earnings_service
from ..services.common import audit, notify, notify_leaders, trace

router = APIRouter(prefix="/api", tags=["money"])


class AdjustIn(BaseModel):
    bonus: float = 0
    adjustment: float = 0
    reason: str | None = None


class PayoutApproveIn(BaseModel):
    comment: str | None = None


class ExecuteIn(BaseModel):
    mode: str = "upi_sandbox"
    simulate_failure_for: int | None = None
    simulate_partial_for: int | None = None


def get_order(db: Session, order_id: int, member: Member) -> Order:
    order = db.get(Order, order_id)
    if not order or order.group_id != member.group_id:
        raise HTTPException(404, "Order not found")
    return order


@router.get("/payouts")
def payouts_overview(member: Member = Depends(require_leader), db: Session = Depends(get_db)):
    orders = (db.query(Order).filter(Order.group_id == member.group_id)
              .order_by(Order.created_at.desc()).all())
    rows = []
    queries = (db.query(PassbookQuery).join(Member, PassbookQuery.member_id == Member.id)
               .filter(Member.group_id == member.group_id)
               .order_by(PassbookQuery.created_at.desc()).all())
    members = {m.id: m.name for m in db.query(Member).all()}
    for order in orders:
        earnings = db.query(MemberEarning).filter(MemberEarning.order_id == order.id).all()
        if not earnings:
            continue
        payments = (db.query(PaymentTransaction)
                    .filter(PaymentTransaction.order_id == order.id).all())
        approvals = (db.query(PayoutApproval).filter(PayoutApproval.order_id == order.id).all())
        statuses = {}
        for e in earnings:
            statuses[e.status] = statuses.get(e.status, 0) + 1
        rows.append({
            "order": order_summary(order, db),
            "members": len(earnings),
            "proposed_total": round(sum(e.proposed_earnings or 0 for e in earnings), 2),
            "paid_total": round(sum(p.paid_amount or 0 for p in payments), 2),
            "approvals": len({a.approver_id for a in approvals}),
            "statuses": statuses,
            "has_queries": False,
        })
    return {
        "orders": rows,
        "queries": [{
            "id": q.id, "member": members.get(q.member_id, ""), "topic": q.topic,
            "message": q.message, "status": q.status, "reply": q.reply,
            "created_at": iso(q.created_at),
        } for q in queries],
    }


@router.post("/orders/{order_id}/earnings/calculate")
def calculate(order_id: int, leader: Member = Depends(require_leader),
              db: Session = Depends(get_db)):
    order = get_order(db, order_id, leader)
    result = earnings_service.calculate(db, order, leader)
    if not result["rows"]:
        raise HTTPException(400, "No approved allocations with reported work to pay yet")
    unverified = [r["member"] for r in result["rows"] if not r["fully_verified"]]
    trace(db, order.id, "Earnings Agent", 1, "Earnings calculated",
          f"{len(result['rows'])} members, ₹{result['total']:,.0f} proposed from accepted "
          f"quantities and group-approved rates."
          + (f" Provisional for: {', '.join(unverified)} (awaiting inspection)." if unverified else ""),
          "earnings_service")
    if order.status in ("quality", "in_production", "allocated"):
        order.status = "earnings"
    audit(db, leader, "earnings.calculated", "order", order.id, order_id=order.id,
          detail={"members": len(result["rows"]), "total": result["total"],
                  "unverified": unverified})
    notify_leaders(db, leader.group_id, f"Earnings ready — {order.code}",
                   f"₹{result['total']:,.0f} proposed across {len(result['rows'])} members. "
                   f"Review, then propose for group approval.", "approval", order.id,
                   f"/app/orders/{order.id}")
    db.commit()
    return earnings_payload(db, order)


@router.post("/earnings/{earning_id}/adjust")
def adjust(earning_id: int, body: AdjustIn, leader: Member = Depends(require_leader),
           db: Session = Depends(get_db)):
    earning = db.get(MemberEarning, earning_id)
    if not earning:
        raise HTTPException(404, "Earnings record not found")
    order = get_order(db, earning.order_id, leader)
    if earning.status == "paid":
        raise HTTPException(400, "This payout is already executed and cannot be changed")
    if (body.bonus or body.adjustment) and not (body.reason or "").strip():
        raise HTTPException(400, "A written reason is required for any bonus or adjustment")
    earning.bonus = float(body.bonus or 0)
    earning.adjustment = float(body.adjustment or 0)
    earning.adjustment_reason = body.reason
    earning.proposed_earnings = round((earning.base_earnings or 0) + earning.bonus
                                      + earning.adjustment, 2)
    earning.status = "calculated"
    earnings_service.calculate(db, order, leader)      # keep lines consistent
    member = db.get(Member, earning.member_id)
    notify(db, earning.member_id, "Your earnings were updated",
           f"Bonus ₹{earning.bonus:,.0f}, adjustment ₹{earning.adjustment:,.0f}. "
           f"Reason recorded: {body.reason}. Listen to your passbook for the full explanation.",
           "info", order.id, "/me")
    audit(db, leader, "earnings.adjusted", "earning", earning.id, order_id=order.id,
          detail={"bonus": earning.bonus, "adjustment": earning.adjustment,
                  "reason": body.reason, "member": member.name if member else None})
    db.commit()
    return earnings_payload(db, order)


@router.post("/orders/{order_id}/earnings/propose")
def propose(order_id: int, leader: Member = Depends(require_leader),
            db: Session = Depends(get_db)):
    order = get_order(db, order_id, leader)
    rows = db.query(MemberEarning).filter(MemberEarning.order_id == order.id).all()
    if not rows:
        raise HTTPException(400, "Calculate earnings before proposing a payout")
    for row in rows:
        if row.status in ("calculated", "proposed"):
            row.status = "proposed"
    trace(db, order.id, "Earnings Agent", 2, "Payout proposal prepared",
          f"₹{sum(r.proposed_earnings or 0 for r in rows):,.0f} proposed for group approval. "
          f"No payment can happen without that approval.", "approval", status="waiting")
    notify_leaders(db, leader.group_id, f"Payout awaiting group approval — {order.code}",
                   "Two designated approvers are required before any money moves.", "approval",
                   order.id, f"/app/orders/{order.id}")
    for row in rows:
        notify(db, row.member_id, f"Payout proposed — {order.code}",
               f"₹{row.proposed_earnings:,.0f} proposed. Payment happens only after the group "
               f"approves. Listen to your passbook.", "info", order.id, "/me")
    audit(db, leader, "payout.proposed", "order", order.id, order_id=order.id,
          detail={"total": sum(r.proposed_earnings or 0 for r in rows)})
    db.commit()
    return earnings_payload(db, order)


@router.post("/orders/{order_id}/payout/approve")
def approve_payout(order_id: int, body: PayoutApproveIn | None = None,
                   leader: Member = Depends(require_leader), db: Session = Depends(get_db)):
    order = get_order(db, order_id, leader)
    group = db.get(SHGGroup, leader.group_id)
    rows = (db.query(MemberEarning)
            .filter(MemberEarning.order_id == order.id,
                    MemberEarning.status.in_(("proposed", "calculated"))).all())
    if not rows:
        raise HTTPException(400, "There is no proposed payout to approve")
    existing = {a.approver_id for a in
                db.query(PayoutApproval).filter(PayoutApproval.order_id == order.id).all()}
    if leader.id in existing:
        raise HTTPException(400, f"You have already approved this payout. "
                                f"{group.payout_approvals_required} different approvers are required")
    for row in rows:
        if row.status == "calculated":
            row.status = "proposed"
        db.add(PayoutApproval(order_id=order.id, earning_id=row.id, approver_id=leader.id,
                              decision="approved",
                              comment=(body.comment if body else None) or None))
    approvers = len(existing) + 1
    required = group.payout_approvals_required
    if approvers >= required:
        for row in rows:
            row.status = "approved"
        order.status = "payout_approved"
        trace(db, order.id, "Earnings Agent", 3, "Group approval reached",
              f"{approvers} of {required} designated approvers approved. Payment can now be "
              f"executed in the sandbox.", "approval")
        notify_leaders(db, leader.group_id, f"Payout approved — {order.code}",
                       "Group approval is complete. Execute the sandbox payment.", "success",
                       order.id, f"/app/orders/{order.id}")
    else:
        notify_leaders(db, leader.group_id, f"Payout partially approved — {order.code}",
                       f"{approvers} of {required} approvals recorded. A second designated "
                       f"approver must sign in.", "approval", order.id,
                       f"/app/orders/{order.id}")
    audit(db, leader, "payout.approved", "order", order.id, order_id=order.id,
          detail={"approvers": approvers, "required": required})
    db.commit()
    return {**earnings_payload(db, order),
            "approvers": approvers, "required": required,
            "fully_approved": approvers >= required}


@router.post("/orders/{order_id}/payout/execute")
def execute_payout(order_id: int, body: ExecuteIn | None = None,
                   leader: Member = Depends(require_leader), db: Session = Depends(get_db)):
    order = get_order(db, order_id, leader)
    body = body or ExecuteIn()
    rows = (db.query(MemberEarning)
            .filter(MemberEarning.order_id == order.id,
                    MemberEarning.status == "approved").all())
    if not rows:
        raise HTTPException(400, "Group approval is required before any payment is executed")
    paid_count = failed_count = partial_count = 0
    for row in rows:
        already = (db.query(PaymentTransaction)
                   .filter(PaymentTransaction.earning_id == row.id,
                           PaymentTransaction.status == "paid").first())
        if already:
            continue
        status, paid_amount, failure = "paid", row.proposed_earnings, None
        if body.simulate_failure_for == row.member_id:
            status, paid_amount, failure = "failed", 0.0, "Beneficiary bank rejected the sandbox mandate"
        elif body.simulate_partial_for == row.member_id:
            status = "partial"
            paid_amount = round(row.proposed_earnings * 0.5, 2)
            failure = "Sandbox leg timed out; remainder queued for retry"
        txn = PaymentTransaction(
            order_id=order.id, earning_id=row.id, amount=row.proposed_earnings,
            paid_amount=paid_amount, mode=body.mode, status=status,
            reference=f"SBX-{order.code}-{row.id}",
            failure_reason=failure, sandbox=True, paid_at=datetime.utcnow())
        db.add(txn)
        row.status = "paid" if status == "paid" else status
        if status == "paid":
            paid_count += 1
        elif status == "failed":
            failed_count += 1
        else:
            partial_count += 1
        member = db.get(Member, row.member_id)
        notify(db, row.member_id,
               "Payment sent (sandbox)" if status == "paid" else f"Payment {status}",
               f"₹{paid_amount:,.0f} of ₹{row.proposed_earnings:,.0f}. "
               + (failure or "Reference " + txn.reference + "."), 
               "success" if status == "paid" else "alert", order.id, "/me")
        audit(db, leader, f"payment.{status}", "earning", row.id, order_id=order.id,
              detail={"amount": paid_amount, "reference": txn.reference,
                      "member": member.name if member else None, "sandbox": True})
    if order.status == "payout_approved":
        order.status = "paid"
    trace(db, order.id, "Earnings Agent", 4, "Sandbox payment executed",
          f"{paid_count} paid, {partial_count} partial, {failed_count} failed. "
          f"Payment status is recorded separately from approval.", "payment_sandbox")
    db.commit()
    return {**earnings_payload(db, order),
            "executed": {"paid": paid_count, "failed": failed_count, "partial": partial_count}}
