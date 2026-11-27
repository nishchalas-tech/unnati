from datetime import date, datetime, timedelta

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy.orm import Session

from ..database import get_db
from ..models import (
    Member,
    Order,
    QualityInspection,
    ReworkRecord,
    Task,
    TaskAllocation,
)
from ..security import current_member, require_leader
from ..serializers import quality_payload
from ..services.common import audit, notify, notify_leaders, trace

router = APIRouter(prefix="/api", tags=["quality"])

CHECKLISTS = {
    "garments": [
        {"item": "Measurement tolerance (±1 cm)"},
        {"item": "Seam strength / double stitch"},
        {"item": "Loose threads and finishing"},
        {"item": "Colour shade consistency"},
        {"item": "Size label and packing count"},
    ],
    "food": [
        {"item": "Net weight per pack"},
        {"item": "Seal integrity"},
        {"item": "Batch code and FSSAI label"},
        {"item": "Hygiene checklist at packing"},
        {"item": "Shelf-life date stamp"},
    ],
    "handicrafts": [
        {"item": "Dimensions as per sample"},
        {"item": "Surface finish and polish"},
        {"item": "Material defects / cracks"},
        {"item": "Colour and design match"},
        {"item": "Safe packing"},
    ],
    "packaged": [
        {"item": "Quantity per kit"},
        {"item": "Sealing and leak check"},
        {"item": "Label accuracy"},
        {"item": "Carton marking"},
    ],
}


class InspectionIn(BaseModel):
    batch_code: str | None = None
    stage: str = "batch"
    task_id: int | None = None
    allocation_id: int | None = None
    member_id: int | None = None
    inspected_qty: int = 0
    accepted_qty: int | None = None
    rejected_qty: int | None = None
    defect_type: str | None = None
    severity: str = "minor"
    checklist: list[dict] = []
    inspector: str | None = None
    note: str | None = None
    create_rework: bool = True


class ReworkIn(BaseModel):
    quantity: int
    reason: str
    due_date: str | None = None
    cost_impact: float | None = None
    deadline_impact_days: int | None = None


class CloseReworkIn(BaseModel):
    reinspected_qty: int
    accepted_after: int
    note: str | None = None


def get_order(db: Session, order_id: int, member: Member) -> Order:
    order = db.get(Order, order_id)
    if not order or order.group_id != member.group_id:
        raise HTTPException(404, "Order not found")
    return order


@router.get("/quality/checklists")
def checklists(member: Member = Depends(current_member)):
    return {"checklists": CHECKLISTS}


@router.get("/orders/{order_id}/quality")
def get_quality(order_id: int, member: Member = Depends(current_member),
                db: Session = Depends(get_db)):
    order = get_order(db, order_id, member)
    return quality_payload(db, order)


@router.post("/orders/{order_id}/inspections")
def create_inspection(order_id: int, body: InspectionIn,
                      leader: Member = Depends(require_leader), db: Session = Depends(get_db)):
    order = get_order(db, order_id, leader)
    if body.stage not in ("material", "mid", "batch", "final"):
        raise HTTPException(400, "Stage must be material, mid, batch or final")
    if body.inspected_qty <= 0:
        raise HTTPException(400, "Inspected quantity must be greater than zero")

    alloc = db.get(TaskAllocation, body.allocation_id) if body.allocation_id else None
    if alloc and alloc.order_id != order.id:
        raise HTTPException(400, "That assignment belongs to a different order")

    accepted = body.accepted_qty if body.accepted_qty is not None else body.inspected_qty
    rejected = body.rejected_qty if body.rejected_qty is not None else body.inspected_qty - accepted
    if accepted + rejected != body.inspected_qty:
        raise HTTPException(400, "Accepted + rejected must equal the inspected quantity")

    count = db.query(QualityInspection).filter(QualityInspection.order_id == order.id).count()
    batch_code = body.batch_code or f"B-{120 + count}"
    insp = QualityInspection(
        order_id=order.id, batch_code=batch_code, stage=body.stage,
        task_id=body.task_id or (alloc.task_id if alloc else None),
        allocation_id=alloc.id if alloc else None,
        member_id=body.member_id or (alloc.member_id if alloc else None),
        inspected_qty=body.inspected_qty, accepted_qty=accepted, rejected_qty=rejected,
        defect_type=body.defect_type, severity=body.severity,
        checklist=body.checklist, inspector=body.inspector or leader.name,
        status="rework" if rejected else "accepted", note=body.note)
    db.add(insp)
    db.flush()

    rework_id = None
    if rejected and body.create_rework:
        rate = alloc.rate_per_unit if alloc else 0
        rework = ReworkRecord(
            inspection_id=insp.id, order_id=order.id, member_id=insp.member_id,
            quantity=rejected,
            reason=body.defect_type or "Defect found at inspection",
            status="open", due_date=date.today() + timedelta(days=2),
            cost_impact=round(rejected * (rate or 0) * 0.6, 2),
            deadline_impact_days=0)
        db.add(rework)
        db.flush()
        rework_id = rework.id
        trace(db, order.id, "Quality Agent", 3, "Rework task created",
              f"Batch {batch_code}: {rejected} of {body.inspected_qty} rejected "
              f"({body.defect_type or 'defect'}, {body.severity}). Rework due in 2 days; "
              f"cost impact ₹{rework.cost_impact:,.0f}. The member is not blamed automatically.",
              "quality_service", status="waiting")
        if insp.member_id:
            notify(db, insp.member_id, f"Rework needed on batch {batch_code}",
                   f"{rejected} pieces: {rework.reason}. Please re-submit by "
                   f"{rework.due_date.strftime('%d %b')}.", "alert", order.id, "/me")
        notify_leaders(db, leader.group_id, f"Defect recorded — {batch_code}",
                       f"{rejected} rejected pieces; a rework task was created.", "alert",
                       order.id, f"/app/orders/{order.id}")

    if order.status in ("allocated", "accepted"):
        order.status = "quality"
    trace(db, order.id, "Quality Agent", 2, f"{body.stage.title()} inspection recorded",
          f"{body.inspected_qty} inspected, {accepted} accepted, {rejected} rejected at stage "
          f"'{body.stage}'.", "quality_service")
    audit(db, leader, "inspection.recorded", "quality_inspection", insp.id, order_id=order.id,
          detail={"batch": batch_code, "stage": body.stage, "accepted": accepted,
                  "rejected": rejected, "defect": body.defect_type})
    db.commit()
    return {"inspection_id": insp.id, "batch_code": batch_code, "rework_id": rework_id,
            "quality": quality_payload(db, order)}


@router.post("/inspections/{inspection_id}/rework")
def create_rework(inspection_id: int, body: ReworkIn,
                  leader: Member = Depends(require_leader), db: Session = Depends(get_db)):
    insp = db.get(QualityInspection, inspection_id)
    if not insp:
        raise HTTPException(404, "Inspection not found")
    order = get_order(db, insp.order_id, leader)
    if body.quantity <= 0 or body.quantity > insp.rejected_qty:
        raise HTTPException(400, "Rework quantity must be within the rejected quantity")
    alloc = db.get(TaskAllocation, insp.allocation_id) if insp.allocation_id else None
    rework = ReworkRecord(
        inspection_id=insp.id, order_id=order.id, member_id=insp.member_id,
        quantity=body.quantity, reason=body.reason,
        status="open",
        due_date=date.fromisoformat(body.due_date) if body.due_date
        else date.today() + timedelta(days=2),
        cost_impact=body.cost_impact if body.cost_impact is not None
        else round(body.quantity * ((alloc.rate_per_unit if alloc else 0) or 0) * 0.6, 2),
        deadline_impact_days=body.deadline_impact_days or 0)
    db.add(rework)
    db.flush()
    insp.status = "rework"
    trace(db, order.id, "Quality Agent", 3, "Rework task created",
          f"{body.quantity} pieces returned to production: {body.reason}.", "quality_service",
          status="waiting")
    audit(db, leader, "rework.created", "rework", rework.id, order_id=order.id,
          detail={"quantity": body.quantity, "reason": body.reason})
    db.commit()
    return {"ok": True, "rework_id": rework.id}


@router.post("/rework/{rework_id}/close")
def close_rework(rework_id: int, body: CloseReworkIn,
                 leader: Member = Depends(require_leader), db: Session = Depends(get_db)):
    rework = db.get(ReworkRecord, rework_id)
    if not rework:
        raise HTTPException(404, "Rework record not found")
    order = get_order(db, rework.order_id, leader)
    if body.accepted_after > body.reinspected_qty:
        raise HTTPException(400, "Accepted quantity cannot exceed the reinspected quantity")
    rework.reinspected_qty = body.reinspected_qty
    rework.accepted_after = body.accepted_after
    rework.status = "closed"
    rework.closed_at = datetime.utcnow()
    if body.note:
        rework.reason = f"{rework.reason} — closed: {body.note}"
    insp = db.get(QualityInspection, rework.inspection_id)
    if insp:
        insp.status = "accepted" if body.accepted_after else "rejected"
    trace(db, order.id, "Quality Agent", 4, "Rework reinspected and closed",
          f"{body.reinspected_qty} reinspected, {body.accepted_after} accepted. "
          f"Accepted quantity is now the basis for earnings.", "quality_service")
    notify(db, rework.member_id, "Rework accepted",
           f"{body.accepted_after} of {body.reinspected_qty} pieces accepted after rework.",
           "success", order.id, "/me")
    audit(db, leader, "rework.closed", "rework", rework.id, order_id=order.id,
          detail={"accepted_after": body.accepted_after, "reinspected": body.reinspected_qty})
    db.commit()
    return {"ok": True, "quality": quality_payload(db, order)}


@router.post("/orders/{order_id}/final-acceptance")
def final_acceptance(order_id: int, body: dict, leader: Member = Depends(require_leader),
                     db: Session = Depends(get_db)):
    """Human final acceptance. Subjective handmade quality stays a human decision."""
    order = get_order(db, order_id, leader)
    accepted = int(body.get("accepted_qty", 0))
    inspected = int(body.get("inspected_qty", accepted))
    if accepted <= 0:
        raise HTTPException(400, "Accepted quantity is required")
    insp = QualityInspection(
        order_id=order.id, batch_code=body.get("batch_code") or "FINAL",
        stage="final", inspected_qty=inspected, accepted_qty=accepted,
        rejected_qty=max(0, inspected - accepted),
        defect_type=body.get("defect_type"), severity=body.get("severity", "minor"),
        checklist=body.get("checklist") or [], inspector=leader.name, status="accepted",
        note=body.get("note") or "Final group acceptance recorded before delivery.")
    db.add(insp)
    if order.status in ("in_production", "quality"):
        order.status = "earnings"
    trace(db, order.id, "Quality Agent", 6, "Final acceptance recorded",
          f"{accepted} accepted by human judgement. Accepted quantity now drives earnings.",
          "quality_service")
    audit(db, leader, "order.final_acceptance", "order", order.id, order_id=order.id,
          detail={"accepted": accepted, "inspected": inspected})
    notify_leaders(db, leader.group_id, f"Final acceptance done — {order.code}",
                   "Calculate member earnings from the accepted quantities.", "success",
                   order.id, f"/app/orders/{order.id}")
    db.commit()
    return {"ok": True, "inspection_id": insp.id, "quality": quality_payload(db, order)}
