from datetime import datetime

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy.orm import Session

from ..database import get_db
from ..models import (
    Challenge,
    Member,
    Order,
    Task,
    TaskAllocation,
)
from ..security import current_member, require_leader
from ..serializers import allocation_payload, fairness_snapshot
from ..services.allocation import build_plan, save_plan
from ..services.common import audit, notify, notify_leaders, trace
from ..serializers import iso

router = APIRouter(prefix="/api", tags=["allocation"])


class GenerateIn(BaseModel):
    fairness_weight: float = 1.0
    exclude_member_ids: list[int] = []
    preview_only: bool = True


class ChallengeIn(BaseModel):
    allocation_id: int
    reason: str


class RespondIn(BaseModel):
    action: str = "answer"          # answer | reroll | reject
    response: str | None = None
    exclude_member_id: int | None = None


def get_order(db: Session, order_id: int, member: Member) -> Order:
    order = db.get(Order, order_id)
    if not order or order.group_id != member.group_id:
        raise HTTPException(404, "Order not found")
    return order


def next_version(db: Session, order_id: int) -> int:
    last = (db.query(TaskAllocation).filter(TaskAllocation.order_id == order_id)
            .order_by(TaskAllocation.plan_version.desc()).first())
    return (last.plan_version if last else 0) + 1


@router.get("/orders/{order_id}/allocation")
def current_plan(order_id: int, member: Member = Depends(current_member),
                 db: Session = Depends(get_db)):
    order = get_order(db, order_id, member)
    return {"plan": allocation_payload(db, order), "fairness": fairness_snapshot(db, order)}


@router.post("/orders/{order_id}/allocation/generate")
def generate(order_id: int, body: GenerateIn | None = None,
             leader: Member = Depends(require_leader), db: Session = Depends(get_db)):
    order = get_order(db, order_id, leader)
    body = body or GenerateIn()
    if not db.query(Task).filter(Task.order_id == order.id).count():
        raise HTTPException(400, "This order has no task structure yet")
    plan = build_plan(db, order, next_version(db, order.id),
                      exclude_member_ids=set(body.exclude_member_ids))
    trace(db, order.id, "Allocation Agent", 1, "Constraints evaluated",
          f"{plan['summary']['members_used']} members used, {plan['coverage_pct']}% of the "
          f"{plan['summary']['required_units']} required units placed inside available capacity.",
          "allocation_service")
    if not plan["feasible"]:
        trace(db, order.id, "Allocation Agent", 2, "Capacity shortfall flagged",
              "; ".join(f"{i['task']}: {i['shortfall']} units unplaced — {i['reason']}"
                        for i in plan["infeasible"]), "allocation_service", status="waiting")
    audit(db, leader, "allocation.generated", "order", order.id, order_id=order.id,
          detail={"feasible": plan["feasible"], "coverage": plan["coverage_pct"],
                  "members": plan["summary"]["members_used"]})
    db.commit()
    return plan


@router.post("/orders/{order_id}/allocation/approve")
def approve_plan(order_id: int, body: GenerateIn | None = None,
                 leader: Member = Depends(require_leader), db: Session = Depends(get_db)):
    order = get_order(db, order_id, leader)
    body = body or GenerateIn()
    version = next_version(db, order.id)

    # retire any still-unapproved draft, keep approved history intact
    for alloc in (db.query(TaskAllocation)
                  .filter(TaskAllocation.order_id == order.id,
                          TaskAllocation.status == "proposed").all()):
        db.delete(alloc)
    db.flush()

    plan = build_plan(db, order, version, exclude_member_ids=set(body.exclude_member_ids))
    if not plan["allocations"]:
        raise HTTPException(400, "No feasible assignment could be generated")
    saved = save_plan(db, order, plan, version, [])
    for alloc in saved:
        alloc.status = "approved"
        member = db.get(Member, alloc.member_id)
        task = db.get(Task, alloc.task_id)
        notify(db, alloc.member_id, f"New work assigned — {order.code}",
               f"{alloc.quantity} units of {task.name if task else 'work'} at "
               f"₹{alloc.rate_per_unit}/unit. Expected finish "
               f"{alloc.expected_completion.strftime('%d %b')}.",
               "info", order.id, "/me")
    for task in db.query(Task).filter(Task.order_id == order.id).all():
        task.status = "allocated"
    if order.status in ("intake", "quoted", "accepted"):
        order.status = "allocated"

    trace(db, order.id, "Allocation Agent", 3, f"Plan version {version} approved",
          f"{len(saved)} assignments across {plan['summary']['members_used']} members. "
          f"Equity index {plan['fairness']['hhi']} ({plan['fairness']['balance']}).",
          "approval")
    audit(db, leader, "allocation.approved", "order", order.id, order_id=order.id,
          detail={"version": version, "assignments": len(saved),
                  "coverage": plan["coverage_pct"]})
    db.commit()
    return {"ok": True, "plan_version": version,
            "allocations": allocation_payload(db, order),
            "fairness": plan["fairness"],
            "explanations": plan["explanations"],
            "coverage_pct": plan["coverage_pct"]}


@router.post("/orders/{order_id}/allocation/compare")
def compare(order_id: int, body: dict, leader: Member = Depends(require_leader),
            db: Session = Depends(get_db)):
    """Alternative feasible plan when a member is excluded (challenge or absence)."""
    order = get_order(db, order_id, leader)
    excluded = set(body.get("exclude_member_ids") or [])
    baseline = build_plan(db, order, next_version(db, order.id))
    alt = build_plan(db, order, next_version(db, order.id), exclude_member_ids=excluded)
    excluded_names = [m.name for m in db.query(Member).filter(Member.id.in_(excluded)).all()]
    deltas = []
    base_map = {(a["member_id"], a["task_id"]): a["quantity"] for a in baseline["allocations"]}
    alt_map = {(a["member_id"], a["task_id"]): a["quantity"] for a in alt["allocations"]}
    members = {m.id: m.name for m in db.query(Member).all()}
    for key in set(base_map) | set(alt_map):
        if base_map.get(key, 0) != alt_map.get(key, 0):
            deltas.append({
                "member": members.get(key[0], f"#{key[0]}"),
                "task_id": key[1],
                "before": base_map.get(key, 0),
                "after": alt_map.get(key, 0),
                "delta": alt_map.get(key, 0) - base_map.get(key, 0),
            })
    return {
        "excluded": excluded_names,
        "baseline": {"fairness": baseline["fairness"], "coverage_pct": baseline["coverage_pct"],
                     "projected_completion": baseline["summary"]["projected_completion"]},
        "alternative": {"fairness": alt["fairness"], "coverage_pct": alt["coverage_pct"],
                        "projected_completion": alt["summary"]["projected_completion"],
                        "feasible": alt["feasible"], "infeasible": alt["infeasible"]},
        "deltas": deltas,
        "explanations": alt["explanations"],
    }


@router.post("/orders/{order_id}/allocation/challenge")
def challenge(order_id: int, body: ChallengeIn, member: Member = Depends(current_member),
              db: Session = Depends(get_db)):
    order = get_order(db, order_id, member)
    alloc = db.get(TaskAllocation, body.allocation_id)
    if not alloc or alloc.order_id != order.id:
        raise HTTPException(404, "Assignment not found")
    if member.role == "member" and alloc.member_id != member.id:
        raise HTTPException(403, "You can only challenge your own assignment")
    row = Challenge(kind="allocation", target_id=body.allocation_id, order_id=order.id,
                    member_id=member.id, reason=body.reason.strip())
    db.add(row)
    notify_leaders(db, member.group_id, f"Allocation challenged by {member.name}",
                   body.reason[:200], "approval", order.id, f"/app/orders/{order.id}")
    trace(db, order.id, "Allocation Agent", 4, "Assignment challenged",
          f"{member.name} questioned a {alloc.quantity}-unit assignment: {body.reason[:140]}",
          "challenge", status="waiting")
    audit(db, member, "allocation.challenged", "task_allocation", alloc.id,
          order_id=order.id, detail={"reason": body.reason})
    db.commit()
    return {"ok": True, "challenge_id": row.id}


@router.post("/challenges/{challenge_id}/respond")
def respond(challenge_id: int, body: RespondIn, leader: Member = Depends(require_leader),
            db: Session = Depends(get_db)):
    row = db.get(Challenge, challenge_id)
    if not row:
        raise HTTPException(404, "Challenge not found")
    order = db.get(Order, row.order_id) if row.order_id else None
    member = db.get(Member, row.member_id)

    if body.action == "reroll" and order:
        version = next_version(db, order.id)
        excluded = {body.exclude_member_id or row.member_id}
        alloc = db.get(TaskAllocation, row.target_id)
        plan = build_plan(db, order, version, exclude_member_ids=excluded)
        replacements = [a for a in plan["allocations"]
                        if alloc and a["task_id"] == alloc.task_id]
        if not replacements:
            raise HTTPException(400, "No alternative member can take this work")
        if alloc:
            alloc.status = "reassigned"
        for a in replacements:
            from ..models import TaskAllocation as TA
            new = TA(task_id=a["task_id"], member_id=a["member_id"], order_id=order.id,
                     quantity=a["quantity"], rate_per_unit=a["rate_per_unit"],
                     expected_completion=datetime.fromisoformat(a["expected_completion"]).date(),
                     plan_version=version, status="approved")
            db.add(new)
            notify(db, a["member_id"], f"Reassignment — {order.code}",
                   f"{a['quantity']} units of {a['task_name']} added to your work after a "
                   f"challenge.", "info", order.id, "/me")
        row.status = "accepted"
        row.response = body.response or "Reassigned to another eligible member; plan version updated."
        trace(db, order.id, "Allocation Agent", 5, "Alternative plan produced",
              f"Challenge accepted — work reassigned in plan version {version}.",
              "allocation_service")
    elif body.action == "reject":
        row.status = "rejected"
        row.response = body.response or "The assignment stands."
    else:
        row.status = "answered"
        row.response = body.response or "Explanation shared with the member."
    row.responded_by = leader.id
    row.responded_at = datetime.utcnow()
    notify(db, row.member_id, "Leader responded to your challenge", row.response, "info",
           row.order_id, "/me")
    audit(db, leader, f"challenge.{row.status}", "challenge", row.id, order_id=row.order_id,
          detail={"response": row.response})
    db.commit()
    return {"ok": True, "status": row.status, "response": row.response}
