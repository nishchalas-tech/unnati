"""Deadline-risk and bottleneck analysis (Production Agent tool)."""
from __future__ import annotations

from collections import defaultdict
from datetime import date, timedelta

from sqlalchemy.orm import Session

from ..models import Member, ProductionUpdate, Task, TaskAllocation


def allocation_progress(db: Session, allocations: list[TaskAllocation]) -> dict[int, dict]:
    """Latest reported quantity per allocation + accepted quantity from quality."""
    from ..models import QualityInspection

    reported: dict[int, int] = defaultdict(int)
    exception: dict[int, dict] = {}
    for upd in (db.query(ProductionUpdate)
                .order_by(ProductionUpdate.created_at.asc()).all()):
        if not upd.allocation_id:
            continue
        reported[upd.allocation_id] = max(reported[upd.allocation_id], upd.completed_qty or 0)
        if upd.exception_type:
            exception[upd.allocation_id] = {
                "type": upd.exception_type, "note": upd.exception_note,
                "at": upd.created_at.isoformat(), "resolved": bool(upd.resolved),
            }
    accepted: dict[int, int] = defaultdict(int)
    for insp in (db.query(QualityInspection)
                 .filter(QualityInspection.allocation_id.isnot(None)).all()):
        if insp.stage in ("batch", "final"):
            accepted[insp.allocation_id] += insp.accepted_qty or 0
    out = {}
    for a in allocations:
        done = reported.get(a.id, 0)
        out[a.id] = {
            "completed": min(done, a.quantity or 0),
            "remaining": max(0, (a.quantity or 0) - done),
            "accepted": accepted.get(a.id, 0),
            "exception": exception.get(a.id),
            "pct": round(min(done, a.quantity or 1) / (a.quantity or 1) * 100, 1),
        }
    return out


def deadline_risk(db: Session, order) -> dict:
    today = date.today()
    deadline = order.deadline or (today + timedelta(days=10))
    days_left = max(0, (deadline - today).days)
    tasks = db.query(Task).filter(Task.order_id == order.id).all()
    allocations = (db.query(TaskAllocation)
                   .filter(TaskAllocation.order_id == order.id,
                           TaskAllocation.status.in_(("approved", "proposed")))
                   .all())
    progress = allocation_progress(db, allocations)
    members = {m.id: m for m in db.query(Member).all()}

    rows = []
    worst_finish = today
    for a in allocations:
        member = members.get(a.member_id)
        per_day = max(1, (member.capacity_per_day if member else 30))
        remaining = progress[a.id]["remaining"]
        if remaining <= 0:
            finish = today
        else:
            finish = today + timedelta(days=-(-remaining // per_day))
        worst_finish = max(worst_finish, finish)
        task = next((t for t in tasks if t.id == a.task_id), None)
        rows.append({
            "allocation_id": a.id,
            "member": member.name if member else f"#{a.member_id}",
            "task": task.name if task else f"Task {a.task_id}",
            "assigned": a.quantity,
            "completed": progress[a.id]["completed"],
            "remaining": remaining,
            "reported_pct": progress[a.id]["pct"],
            "projected_finish": finish.isoformat(),
            "per_day": per_day,
            "at_risk": finish > deadline,
            "exception": progress[a.id]["exception"],
        })
    rows.sort(key=lambda r: (-r["remaining"], r["projected_finish"]))

    if days_left <= 0 or worst_finish > deadline:
        level = "critical" if days_left <= 0 else "high"
    else:
        slack = (deadline - worst_finish).days
        level = "low" if slack >= 3 else "medium"
    late_days = max(0, (worst_finish - deadline).days)
    return {
        "level": level,
        "deadline": deadline.isoformat(),
        "days_left": days_left,
        "projected_finish": worst_finish.isoformat(),
        "late_days": late_days,
        "rows": rows,
        "bottlenecks": [r for r in rows if r["at_risk"]][:5],
        "note": ("Projection assumes each member works at her stated daily capacity and "
                 "that accepted quantity equals reported quantity until inspection."),
    }
