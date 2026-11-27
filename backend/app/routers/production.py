from datetime import date, datetime

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy.orm import Session

from ..database import get_db
from ..models import (
    Member,
    Order,
    ProductionUpdate,
    RecoveryPlan,
    SyncEvent,
    Task,
    TaskAllocation,
)
from ..security import current_member, require_leader
from ..serializers import iso, order_summary, workspace
from ..services.common import audit, notify, notify_leaders, trace
from ..services.recovery import apply_option, build_options
from ..services.risk import deadline_risk

router = APIRouter(prefix="/api", tags=["production"])


class ProgressIn(BaseModel):
    allocation_id: int
    completed_qty: int
    status: str = "in_progress"
    expected_completion: str | None = None
    exception_type: str | None = None
    exception_note: str | None = None
    client_uuid: str | None = None
    device_ts: str | None = None


class RecoveryIn(BaseModel):
    trigger: str = "member_unavailable"
    allocation_ids: list[int] | None = None
    note: str | None = None


class ApproveRecoveryIn(BaseModel):
    plan_id: int
    option_id: str
    note: str | None = None


def get_order(db: Session, order_id: int, member: Member) -> Order:
    order = db.get(Order, order_id)
    if not order or order.group_id != member.group_id:
        raise HTTPException(404, "Order not found")
    return order


def _apply_update(db: Session, order: Order, member: Member, body: ProgressIn) -> dict:
    alloc = db.get(TaskAllocation, body.allocation_id)
    if not alloc or alloc.order_id != order.id:
        raise HTTPException(404, "Assignment not found")
    if member.role == "member" and alloc.member_id != member.id:
        raise HTTPException(403, "You can only update your own assignment")

    if body.client_uuid:
        existing = (db.query(ProductionUpdate)
                    .filter(ProductionUpdate.client_uuid == body.client_uuid).first())
        if existing:
            db.add(SyncEvent(member_id=member.id, client_uuid=body.client_uuid,
                             outcome="duplicate", detail={"update_id": existing.id}))
            db.commit()
            return {"outcome": "duplicate", "update_id": existing.id,
                    "message": "Already recorded earlier — safe to clear from the queue.",
                    "completed_qty": existing.completed_qty}

    if body.completed_qty < 0 or body.completed_qty > (alloc.quantity or 0):
        raise HTTPException(
            400, f"Completed quantity must be between 0 and the assigned {alloc.quantity}")

    # conflict detection: a lower count than the last synced update is not applied silently
    previous = (db.query(ProductionUpdate)
                .filter(ProductionUpdate.allocation_id == alloc.id)
                .order_by(ProductionUpdate.created_at.desc()).first())
    conflict = None
    if previous and body.completed_qty < (previous.completed_qty or 0):
        conflict = {
            "server_value": previous.completed_qty,
            "server_reported_at": iso(previous.created_at),
            "incoming": body.completed_qty,
        }

    update = ProductionUpdate(
        order_id=order.id, allocation_id=alloc.id, member_id=member.id,
        completed_qty=body.completed_qty,
        pending_qty=max(0, (alloc.quantity or 0) - body.completed_qty),
        status="completed" if body.completed_qty >= (alloc.quantity or 0) else body.status,
        expected_completion=date.fromisoformat(body.expected_completion)
        if body.expected_completion else alloc.expected_completion,
        exception_type=body.exception_type, exception_note=body.exception_note,
        client_uuid=body.client_uuid,
        device_ts=datetime.fromisoformat(body.device_ts.replace("Z", ""))
        if body.device_ts else None,
        conflicts_with=previous.id if conflict else None,
    )
    db.add(update)
    db.flush()

    if body.status == "completed" or body.completed_qty >= (alloc.quantity or 0):
        task = db.get(Task, alloc.task_id)
        remaining = (db.query(TaskAllocation)
                     .filter(TaskAllocation.task_id == alloc.task_id,
                             TaskAllocation.status == "approved").all())
        if task and all(a.id == alloc.id or a.quantity == 0 for a in remaining):
            task.status = "completed"

    if body.exception_type:
        label = {
            "unavailable": "reports unavailability",
            "material_shortage": "reports a material shortage",
            "difficulty": "reports a production difficulty",
            "delay": "is behind schedule",
            "quality_rejection": "has a batch rejected",
        }.get(body.exception_type, "reported an exception")
        notify_leaders(db, member.group_id, f"{member.name} {label}",
                       (body.exception_note or "")[:200] + " Recovery options are ready to review.",
                       "alert", order.id, f"/app/orders/{order.id}")
        trace(db, order.id, "Production Agent", 2, "Exception detected",
              f"{member.name} {label}: {body.exception_note or 'no note'}. "
              f"Leader approval required before anything changes.", "risk", status="waiting")
        if order.status == "in_production":
            pass

    db.add(SyncEvent(member_id=member.id, client_uuid=body.client_uuid,
                     outcome="conflict" if conflict else "accepted",
                     detail={"update_id": update.id, "conflict": conflict}))
    audit(db, member, "production.updated", "production_update", update.id,
          order_id=order.id,
          detail={"completed": body.completed_qty, "status": update.status,
                  "exception": body.exception_type, "offline": bool(body.device_ts)})
    db.commit()
    return {
        "outcome": "conflict" if conflict else "accepted",
        "update_id": update.id, "conflict": conflict,
        "completed_qty": update.completed_qty,
        "message": ("Recorded, but the server has a higher count from another device. "
                    "Ask the leader to confirm." if conflict else "Progress recorded."),
        "requires_recovery": bool(body.exception_type),
    }


@router.post("/orders/{order_id}/progress")
def post_progress(order_id: int, body: ProgressIn, member: Member = Depends(current_member),
                  db: Session = Depends(get_db)):
    order = get_order(db, order_id, member)
    return _apply_update(db, order, member, body)


@router.post("/sync/progress")
def sync_progress(items: list[ProgressIn], member: Member = Depends(current_member),
                  db: Session = Depends(get_db)):
    """Batch endpoint for the offline queue. Order matters: later items win."""
    results = []
    for item in items:
        alloc = db.get(TaskAllocation, item.allocation_id)
        if not alloc:
            results.append({"client_uuid": item.client_uuid, "outcome": "error",
                            "message": "Assignment no longer exists"})
            continue
        order = db.get(Order, alloc.order_id)
        if not order or order.group_id != member.group_id:
            results.append({"client_uuid": item.client_uuid, "outcome": "error",
                            "message": "Not your assignment"})
            continue
        try:
            res = _apply_update(db, order, member, item)
            results.append({"client_uuid": item.client_uuid, **res})
        except HTTPException as exc:
            db.rollback()
            results.append({"client_uuid": item.client_uuid, "outcome": "error",
                            "message": str(exc.detail)})
    return {"results": results}


@router.get("/orders/{order_id}/risk")
def risk(order_id: int, member: Member = Depends(current_member),
         db: Session = Depends(get_db)):
    order = get_order(db, order_id, member)
    return deadline_risk(db, order)


@router.post("/orders/{order_id}/recovery/preview")
def preview_recovery(order_id: int, body: RecoveryIn,
                     leader: Member = Depends(require_leader), db: Session = Depends(get_db)):
    order = get_order(db, order_id, leader)
    result = build_options(db, order, body.trigger, body.allocation_ids, body.note)
    if not result.get("options"):
        return result
    version = (db.query(RecoveryPlan).filter(RecoveryPlan.order_id == order.id).count()) + 1
    plan = RecoveryPlan(order_id=order.id, trigger=body.trigger, version=version,
                        options=result["options"], impact=result["impact"],
                        status="proposed", note=body.note)
    db.add(plan)
    db.flush()
    trace(db, order.id, "Production Agent", 4, "Recovery options prepared",
          f"{len(result['options'])} feasible options compared on deadline, cost and workload. "
          f"Nothing changes until the leader approves.", "recovery", status="waiting")
    audit(db, leader, "recovery.previewed", "recovery_plan", plan.id, order_id=order.id,
          detail={"trigger": body.trigger, "options": len(result["options"])})
    db.commit()
    return {**result, "plan_id": plan.id, "version": version}


@router.post("/orders/{order_id}/recovery/approve")
def approve_recovery(order_id: int, body: ApproveRecoveryIn,
                     leader: Member = Depends(require_leader), db: Session = Depends(get_db)):
    order = get_order(db, order_id, leader)
    plan = db.get(RecoveryPlan, body.plan_id)
    if not plan or plan.order_id != order.id:
        raise HTTPException(404, "Recovery plan not found")
    if plan.status == "approved":
        raise HTTPException(400, "This recovery plan is already approved")
    option = next((o for o in (plan.options or []) if o["id"] == body.option_id), None)
    if not option:
        raise HTTPException(404, "Option not found in this plan")

    applied = apply_option(db, order, plan, option, leader)
    plan.status = "approved"
    plan.chosen_option_id = body.option_id
    plan.approved_by = leader.id
    plan.approved_at = datetime.utcnow()
    plan.note = body.note or plan.note

    # resolve the exceptions that triggered this recovery
    for update in (db.query(ProductionUpdate)
                   .filter(ProductionUpdate.order_id == order.id,
                           ProductionUpdate.exception_type.isnot(None),
                           ProductionUpdate.resolved.is_(False)).all()):
        update.resolved = True
    if order.status in ("allocated", "quality"):
        order.status = "in_production"
    notify_leaders(db, leader.group_id, f"Recovery approved — {order.code}",
                   f"'{option['title']}' applied. Projected completion {option['completion']}.",
                   "success", order.id, f"/app/orders/{order.id}")
    audit(db, leader, "recovery.approved", "recovery_plan", plan.id, order_id=order.id,
          detail={"option": option["title"], "completion": option["completion"],
                  "cost_impact": option["cost_impact"],
                  "plan_version": applied["plan_version"]})
    db.commit()
    return {"ok": True, **applied, "option": option,
            "order": order_summary(order, db)}


@router.post("/orders/{order_id}/exceptions/{update_id}/resolve")
def resolve_exception(order_id: int, update_id: int, body: dict | None = None,
                      leader: Member = Depends(require_leader), db: Session = Depends(get_db)):
    order = get_order(db, order_id, leader)
    update = db.get(ProductionUpdate, update_id)
    if not update or update.order_id != order.id:
        raise HTTPException(404, "Exception not found")
    update.resolved = True
    trace(db, order.id, "Production Agent", 5, "Exception closed without reassignment",
          (body or {}).get("note") or "Leader handled this directly with the member.",
          "approval")
    audit(db, leader, "exception.resolved", "production_update", update.id,
          order_id=order.id, detail=(body or {}))
    db.commit()
    return {"ok": True}


@router.post("/orders/{order_id}/start-production")
def start_production(order_id: int, leader: Member = Depends(require_leader),
                     db: Session = Depends(get_db)):
    order = get_order(db, order_id, leader)
    if not db.query(TaskAllocation).filter(TaskAllocation.order_id == order.id,
                                           TaskAllocation.status == "approved").count():
        raise HTTPException(400, "Approve an allocation plan before starting production")
    order.status = "in_production"
    for task in db.query(Task).filter(Task.order_id == order.id).all():
        if task.status in ("pending", "allocated"):
            task.status = "in_progress"
    audit(db, leader, "production.started", "order", order.id, order_id=order.id)
    notify_leaders(db, leader.group_id, f"Production started — {order.code}",
                   "Members can now report progress, including offline.", "info",
                   order.id, f"/app/orders/{order.id}")
    db.commit()
    return order_summary(order, db)
