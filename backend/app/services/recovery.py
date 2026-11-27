"""
Agentic recovery.

Flow implemented here (and mirrored in the UI as an approval gate):

  1 trigger        an exception event (unavailability, delay, material shortage, rejection)
  2 retrieve state read the live plan, reported progress and the deadline
  3 impact         which tasks/allocations are affected, what it does to the delivery date
  4 alternatives   eligible members with spare capacity, ranked
  5 compare        completion date, cost, workload and deadline risk for each option
  6 approval       nothing changes until the leader approves an option
  7 execute        new plan version, notifications, audit record, agent trace

The system proposes; the leader decides. Options are never auto-executed.
"""
from __future__ import annotations

from collections import defaultdict
from datetime import date, timedelta

from sqlalchemy.orm import Session

from ..models import Member, MemberSkill, Task, TaskAllocation
from .allocation import committed_workload, member_capacity
from .risk import allocation_progress


def _spare_capacity(db: Session, member: Member, order, extra_days: int = 0) -> int:
    deadline = order.deadline or (date.today() + timedelta(days=10))
    horizon = max(1, (deadline - date.today()).days + extra_days)
    return max(0, member_capacity(member, horizon) - committed_workload(db, member.id, order.id))


def build_options(db: Session, order, trigger: str, allocation_ids: list[int] | None = None,
                  note: str | None = None) -> dict:
    today = date.today()
    deadline = order.deadline or (today + timedelta(days=10))
    allocations = (db.query(TaskAllocation)
                   .filter(TaskAllocation.order_id == order.id,
                           TaskAllocation.status.in_(("approved", "proposed")))
                   .all())
    progress = allocation_progress(db, allocations)
    if allocation_ids:
        affected = [a for a in allocations if a.id in allocation_ids]
    else:
        # everything still open, largest remaining first
        affected = sorted([a for a in allocations if progress[a.id]["remaining"] > 0],
                          key=lambda a: -progress[a.id]["remaining"])[:4]
    if not affected:
        return {"options": [], "impact": {}, "message": "No open work is affected."}

    tasks = {t.id: t for t in db.query(Task).filter(Task.order_id == order.id).all()}
    blocked_members = {a.member_id for a in affected}
    members = [m for m in db.query(Member).filter(Member.is_active.is_(True)).all()
               if m.id not in blocked_members]

    need = sum(progress[a.id]["remaining"] for a in affected)
    skill_need = defaultdict(int)
    for a in affected:
        task = tasks.get(a.task_id)
        if task:
            skill_need[task.skill_code] += progress[a.id]["remaining"]

    # ---- eligible alternates, with spare capacity over the window
    candidates = []
    for m in members:
        skills = {s.skill_code: s for s in
                  db.query(MemberSkill).filter(MemberSkill.member_id == m.id).all()}
        match = [code for code in skill_need if code in skills]
        if not match:
            continue
        spare = _spare_capacity(db, m, order)
        if spare <= 0:
            continue
        candidates.append({
            "member_id": m.id, "member": m.name,
            "skills": match, "spare": spare,
            "proficiency": max(skills[c].proficiency for c in match),
            "per_day": m.capacity_per_day or 30,
        })
    candidates.sort(key=lambda c: (-c["spare"], -c["proficiency"]))

    def pack(pool, total_need, uplift_pct=0.0):
        left = total_need
        picks = []
        for c in pool:
            if left <= 0:
                break
            take = min(c["spare"], left)
            if take <= 0:
                continue
            picks.append({**c, "qty": take, "days": -(-take // c["per_day"])})
            left -= take
        return picks, left

    options = []
    picks, unplaced = pack(candidates, need)
    if picks:
        finish = max((today + timedelta(days=p["days"]) for p in picks), default=deadline)
        options.append({
            "id": "opt-redistribute",
            "title": "Redistribute inside the group",
            "description": ("Move the open quantity to members who hold the skill and have "
                            "spare capacity. Same group-approved rates, no extra cost."),
            "assignments": _assignment_rows(affected, progress, picks, tasks),
            "completion": finish.isoformat(),
            "late_days": max(0, (finish - deadline).days),
            "cost_impact": 0.0,
            "workload_impact": sum(p["qty"] for p in picks),
            "risk": "low" if finish <= deadline else ("medium" if (finish - deadline).days <= 2 else "high"),
            "unplaced_units": unplaced,
            "recommended": finish <= deadline and unplaced == 0,
        })

    # urgency option: same redistribution plus a temporary uplift for overtime
    if picks:
        faster = []
        left = need
        for c in candidates:
            if left <= 0:
                break
            take = min(c["spare"], left)
            faster.append({**c, "qty": take, "days": max(1, -(-take // (c["per_day"] * 1.25)))})
            left -= take
        finish = max((today + timedelta(days=p["days"]) for p in faster), default=deadline)
        labour_value = sum(p["qty"] * (a.rate_per_unit or 0) for p in faster
                           for a in affected if a.member_id in blocked_members) or need * 15
        options.append({
            "id": "opt-overtime",
            "title": "Redistribute with a short overtime window",
            "description": ("Same members work a 25% faster tempo for two days. Carries an 8% "
                            "temporary labour uplift that must be approved as an extra cost line."),
            "assignments": _assignment_rows(affected, progress, faster, tasks),
            "completion": finish.isoformat(),
            "late_days": max(0, (finish - deadline).days),
            "cost_impact": round(labour_value * 0.08, 2),
            "workload_impact": sum(p["qty"] for p in faster),
            "risk": "low" if finish <= deadline else "medium",
            "unplaced_units": left,
            "recommended": False,
        })

    # extension option
    extra_days = max(2, min(7, -(-unplaced // max(1, sum(c["per_day"] for c in candidates) or 30))))
    options.append({
        "id": "opt-extend",
        "title": f"Request a {extra_days}-day delivery extension",
        "description": ("Keep the plan intact and ask the buyer for more time. No extra cost, "
                        "but the delivery record will show a late delivery unless the buyer "
                        "agrees a revised date in writing."),
        "assignments": [],
        "completion": (deadline + timedelta(days=extra_days)).isoformat(),
        "late_days": extra_days,
        "cost_impact": 0.0,
        "workload_impact": 0,
        "risk": "medium",
        "unplaced_units": max(0, unplaced),
        "recommended": False,
    })

    ranked = sorted(options, key=lambda o: (o["late_days"], o["cost_impact"], -o["workload_impact"]))
    if ranked:
        best = min(ranked, key=lambda o: (o["late_days"], o["cost_impact"]))
        best["recommended"] = True
    for o in ranked:
        o["tradeoff"] = _tradeoff(o)

    impact = {
        "trigger": trigger,
        "note": note,
        "affected_units": need,
        "affected_allocations": len(affected),
        "members": sorted({m.name for m in db.query(Member)
                           .filter(Member.id.in_([a.member_id for a in affected])).all()}),
        "skill_mix": dict(skill_need),
        "deadline": deadline.isoformat(),
        "days_left": max(0, (deadline - today).days),
        "candidate_capacity": sum(c["spare"] for c in candidates),
    }
    return {"options": ranked, "impact": impact, "candidates": candidates[:6]}


def _assignment_rows(affected, progress, picks, tasks):
    rows = []
    for a in affected:
        remaining = progress[a.id]["remaining"]
        if remaining <= 0:
            continue
        left = remaining
        for p in picks:
            if left <= 0:
                break
            task = tasks.get(a.task_id)
            if not task or task.skill_code not in p["skills"]:
                continue
            take = min(left, p["qty"])
            if take <= 0:
                continue
            rows.append({
                "from_allocation": a.id,
                "from_member_id": a.member_id,
                "to_member_id": p["member_id"],
                "to_member": p["member"],
                "task": task.name,
                "task_id": task.id,
                "quantity": take,
                "rate_per_unit": a.rate_per_unit,
            })
            left -= take
    return rows


def _tradeoff(option) -> str:
    bits = [f"finishes {option['completion']}"]
    bits.append("no deadline slip" if option["late_days"] == 0 else f"{option['late_days']} day(s) late")
    bits.append("no added cost" if option["cost_impact"] == 0 else f"+₹{option['cost_impact']:,.0f} cost")
    bits.append(f"{option['workload_impact']} units move")
    if option.get("unplaced_units"):
        bits.append(f"{option['unplaced_units']} units still unplaced")
    return " · ".join(bits)


def apply_option(db: Session, order, plan, option: dict, actor: Member) -> dict:
    """Persist the approved recovery: new plan version, audit trail, notifications."""
    from ..models import AgentTrace, Notification, TaskAllocation

    version = (db.query(TaskAllocation)
               .filter(TaskAllocation.order_id == order.id)
               .order_by(TaskAllocation.plan_version.desc()).first())
    next_version = (version.plan_version if version else 1) + 1
    created = []
    for row in option.get("assignments", []):
        source = db.get(TaskAllocation, row["from_allocation"])
        if not source:
            continue
        move = min(row["quantity"], source.quantity)
        source.quantity = max(0, (source.quantity or 0) - move)
        if source.quantity == 0:
            source.status = "reassigned"
        new_alloc = TaskAllocation(
            task_id=source.task_id, member_id=row["to_member_id"], order_id=order.id,
            quantity=move, rate_per_unit=source.rate_per_unit,
            expected_completion=(date.today() + timedelta(days=2)), plan_version=next_version,
            status="approved",
        )
        db.add(new_alloc)
        db.flush()
        created.append(new_alloc)
        db.add(Notification(
            member_id=row["to_member_id"],
            title="Recovery work assigned",
            body=(f"{move} units of '{row['task']}' moved to you after a disruption on "
                  f"{order.code}. Same approved rate ₹{source.rate_per_unit or 0}/unit."),
            kind="info", order_id=order.id, link=f"/app/orders/{order.id}"))
    if option.get("cost_impact"):
        from ..models import CostRecord
        db.add(CostRecord(order_id=order.id, component="labour",
                          label=f"Recovery labour uplift ({option['title']})",
                          amount=option["cost_impact"], status="entered",
                          source="recovery approval", verified_by=actor.id))
    db.add(AgentTrace(
        order_id=order.id, agent="Production Agent", step=7,
        title="Recovery executed",
        detail=(f"Leader approved '{option['title']}'. Plan version {next_version} created "
                f"with {len(created)} redistributed allocation(s)."),
        tool="allocation_service", status="done", run_id=f"recovery-{order.id}-{next_version}"))
    return {"plan_version": next_version, "allocations_created": len(created)}
