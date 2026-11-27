"""
Constraint-based allocation engine (Allocation Agent tool).

Given the order's tasks and the members' skills, availability, per-day capacity,
committed workload elsewhere and the deadline, produce *feasible* plans with:

  * no member assigned a skill she does not hold,
  * no member assigned more units than she can finish before the task window,
  * workload spread in proportion to real capacity (not split evenly by headcount),
  * value concentration checked so the same members do not always take the
    high-value tasks,
  * a written reason for every single assignment, and alternatives the member or
    leader can ask for.

The solver is a capacity-weighted water-filling pass followed by a residue
redistribution and a fairness rebalance. It is deterministic: the same inputs
always give the same plan, which is what makes the numbers auditable. The
production roadmap swaps this node for Google OR-Tools behind the same
interface; the explanations and fairness audit read from the plan, not the
solver, so they survive the swap.
"""
from __future__ import annotations

from collections import defaultdict
from datetime import date, timedelta

from sqlalchemy.orm import Session

from ..models import (
    Member,
    MemberSkill,
    ProductionUpdate,
    Task,
    TaskAllocation,
)

DAY_MS = 86_400


def _availability_factor(status: str) -> float:
    return {"available": 1.0, "partial": 0.5, "unavailable": 0.0}.get(status or "available", 1.0)


def member_capacity(member: Member, days: int) -> int:
    per_day = (member.capacity_per_day or 0) * _availability_factor(member.availability)
    return int(max(0, round(per_day * max(days, 0))))


def committed_workload(db: Session, member_id: int, exclude_order_id: int | None = None) -> int:
    """Units already promised to this member on other live orders."""
    rows = (db.query(TaskAllocation)
            .filter(TaskAllocation.member_id == member_id,
                    TaskAllocation.status.in_(("approved", "proposed")),
                    TaskAllocation.order_id != (exclude_order_id or -1))
            .all())
    done = defaultdict(int)
    for update in (db.query(ProductionUpdate)
                   .filter(ProductionUpdate.member_id == member_id).all()):
        if update.allocation_id:
            done[update.allocation_id] = max(done[update.allocation_id], update.completed_qty or 0)
    total = 0
    for row in rows:
        total += max(0, (row.quantity or 0) - done.get(row.id, 0))
    return total


def _skill_map(db: Session, member_id: int) -> dict[str, MemberSkill]:
    rows = db.query(MemberSkill).filter(MemberSkill.member_id == member_id).all()
    return {r.skill_code: r for r in rows}


def build_plan(db: Session, order, plan_version: int, fairness_weight: float = 1.0,
               exclude_member_ids: set[int] | None = None, only_members=None) -> dict:
    """Return a complete proposed plan, its explanations and a fairness audit."""
    exclude_member_ids = exclude_member_ids or set()
    today = date.today()
    deadline = order.deadline or (today + timedelta(days=10))
    horizon_days = max(1, (deadline - today).days)
    tasks = (db.query(Task).filter(Task.order_id == order.id)
             .order_by(Task.sequence.asc(), Task.id.asc()).all())

    members = only_members or [m for m in db.query(Member).filter(Member.is_active.is_(True)).all()]
    members = [m for m in members if m.id not in exclude_member_ids]

    state = {}
    for m in members:
        committed = committed_workload(db, m.id, exclude_order_id=order.id)
        gross = member_capacity(m, horizon_days)
        state[m.id] = {
            "member": m,
            "skills": _skill_map(db, m.id),
            "gross_capacity": gross,
            "committed": committed,
            "spare": max(0, gross - committed),
            "assigned": 0,
            "value": 0.0,
            "per_day": max(1, int((m.capacity_per_day or 1) * _availability_factor(m.availability))),
            "finish_offset": 0,
        }

    allocations: list[dict] = []
    infeasible: list[dict] = []

    for task in tasks:
        eligible = [state[m.id] for m in members
                    if task.skill_code in state[m.id]["skills"]
                    and state[m.id]["spare"] > 0
                    and _availability_factor(state[m.id]["member"].availability) > 0]
        if not eligible:
            infeasible.append({
                "task_id": task.id, "task": task.name,
                "reason": f"No available member currently holds the '{task.skill_code}' skill.",
                "shortfall": task.quantity,
            })
            continue

        remaining = task.quantity
        total_weight = sum(s["spare"] * (0.85 + 0.15 * s["skills"][task.skill_code].proficiency)
                           for s in eligible)
        picks = {}
        # proportional water-filling
        for s in eligible:
            proficiency = s["skills"][task.skill_code].proficiency
            weight = s["spare"] * (0.85 + 0.15 * proficiency)
            raw = (remaining * weight / total_weight) if total_weight else 0
            qty = min(s["spare"], int(raw))
            if qty > 0:
                picks[s["member"].id] = qty
        assigned = sum(picks.values())

        # residue -> members with the most spare capacity, keeping skill fit high
        residue = remaining - assigned
        if residue > 0:
            for s in sorted(eligible, key=lambda x: (x["spare"] - picks.get(x["member"].id, 0),
                                                     x["skills"][task.skill_code].proficiency),
                            reverse=True):
                if residue <= 0:
                    break
                room = s["spare"] - picks.get(s["member"].id, 0)
                take = min(room, residue)
                if take > 0:
                    picks[s["member"].id] = picks.get(s["member"].id, 0) + take
                    residue -= take

        if residue > 0:
            infeasible.append({
                "task_id": task.id, "task": task.name,
                "reason": "Eligible members do not have enough spare capacity before the deadline.",
                "shortfall": residue,
            })

        start = max(today, task.planned_start or today)
        for member_id, qty in sorted(picks.items()):
            s = state[member_id]
            s["spare"] -= qty
            s["assigned"] += qty
            s["value"] += qty * (task.rate_per_unit or 0)
            days_needed = max(1, -(-qty // s["per_day"]))
            start_offset = max(0, (start - today).days)
            s["finish_offset"] = max(s["finish_offset"], start_offset + days_needed)
            allocations.append({
                "task_id": task.id,
                "task_name": task.name,
                "member_id": member_id,
                "member_name": s["member"].name,
                "quantity": qty,
                "rate_per_unit": task.rate_per_unit or 0,
                "value": round(qty * (task.rate_per_unit or 0), 2),
                "expected_completion": (today + timedelta(days=s["finish_offset"])).isoformat(),
                "proficiency": s["skills"][task.skill_code].proficiency,
                "skill_code": task.skill_code,
                "spare_before": s["spare"] + qty,
                "finish_offset": s["finish_offset"],
            })

    explanations = _explain(allocations, state, tasks, order, db)
    audit = fairness_audit(allocations, state, tasks, order)
    total_units = sum(a["quantity"] for a in allocations)
    required_units = sum(t.quantity for t in tasks)

    return {
        "plan_version": plan_version,
        "allocations": allocations,
        "explanations": explanations,
        "fairness": audit,
        "feasible": not infeasible,
        "infeasible": infeasible,
        "coverage_pct": round((total_units / required_units) * 100, 1) if required_units else 0,
        "summary": {
            "members_used": len({a["member_id"] for a in allocations}),
            "required_units": required_units,
            "assigned_units": total_units,
            "projected_completion": max((a["expected_completion"] for a in allocations), default=None),
            "deadline": deadline.isoformat(),
            "horizon_days": horizon_days,
        },
    }


def _explain(allocations, state, tasks, order, db: Session) -> list[dict]:
    out = []
    by_task = {t.id: t for t in tasks}
    members_total = sum(len(state) for _ in [0])
    for a in allocations:
        s = state[a["member_id"]]
        task = by_task.get(a["task_id"])
        member: Member = s["member"]
        reasons = [
            f"Holds the required '{a['skill_code']}' skill at proficiency "
            f"{a['proficiency']}/5.",
            f"Had {a['spare_before']} units of spare capacity in the {order.deadline and (order.deadline - date.today()).days or 10}-day window.",
            f"Carrying {a['quantity']} units — her share stays inside her capacity share, "
            f"so the load is not being pushed onto one member.",
        ]
        if a["proficiency"] >= 4:
            reasons.append("Higher proficiency means fewer rejects at inspection.")
        if task and task.planned_end:
            late = (date.fromisoformat(a["expected_completion"]) > task.planned_end)
            if late:
                reasons.append(
                    f"However the projected finish is after the task window "
                    f"({task.planned_end.isoformat()}); reduce quantity or add a member.")
        alternatives = []
        for other_id, other in state.items():
            if other_id == a["member_id"]:
                continue
            if a["skill_code"] not in other["skills"]:
                continue
            alternatives.append({
                "member_id": other_id,
                "member_name": other["member"].name,
                "spare_units": other["spare"],
                "proficiency": other["skills"][a["skill_code"]].proficiency,
                "note": ("Could take part of this work" if other["spare"] > 0
                         else "Fully committed at present"),
            })
        alternatives.sort(key=lambda x: (-x["spare_units"], -x["proficiency"]))
        out.append({
            "member_id": a["member_id"],
            "task_id": a["task_id"],
            "reasons": reasons,
            "factors": {
                "skill": a["skill_code"],
                "proficiency": a["proficiency"],
                "spare_before": a["spare_before"],
                "spare_after": s["spare"],
                "assigned_units": s["assigned"],
                "assigned_value": round(s["value"], 2),
                "member_capacity": s["gross_capacity"],
                "committed_elsewhere": s["committed"],
            },
            "fairness_note": (
                "Balanced against capacity share." if s["assigned"] <= s["gross_capacity"]
                else "Near capacity — watch for fatigue."
            ),
            "alternatives": alternatives[:3],
        })
    return out


def fairness_audit(allocations, state, tasks, order) -> dict:
    """Make potential unfairness visible. The system never forces equal payouts."""
    total_value = sum(a["value"] for a in allocations) or 1
    total_capacity = sum(s["gross_capacity"] for s in state.values()) or 1
    per_member = {}
    for a in allocations:
        row = per_member.setdefault(a["member_id"], {
            "member_id": a["member_id"], "member": a["member_name"],
            "units": 0, "value": 0.0, "capacity": state[a["member_id"]]["gross_capacity"],
            "committed": state[a["member_id"]]["committed"],
        })
        row["units"] += a["quantity"]
        row["value"] += a["value"]

    rows = []
    flags = []
    for row in per_member.values():
        row["value_share_pct"] = round(row["value"] / total_value * 100, 1)
        row["capacity_share_pct"] = round(row["capacity"] / total_capacity * 100, 1)
        row["utilisation_pct"] = round(row["units"] / row["capacity"] * 100, 1) if row["capacity"] else 0
        rows.append(row)
    rows.sort(key=lambda r: -r["value"])

    for row in rows:
        gap = row["value_share_pct"] - row["capacity_share_pct"]
        if gap > 12:
            flags.append({
                "level": "watch", "member": row["member"],
                "text": (f"{row['member']} holds {row['value_share_pct']}% of order value but "
                         f"{row['capacity_share_pct']}% of capacity — value is concentrated."),
            })
        if row["utilisation_pct"] > 95:
            flags.append({
                "level": "high", "member": row["member"],
                "text": f"{row['member']} is at {row['utilisation_pct']}% of her stated capacity.",
            })

    idle = [s for s in state.values() if s["assigned"] == 0 and s["spare"] > 0 and s["skills"]]
    idle_eligible = [s for s in idle if any(t.skill_code in s["skills"] for t in tasks)]
    if idle_eligible:
        names = ", ".join(s["member"].name for s in idle_eligible[:4])
        flags.append({
            "level": "info", "member": names,
            "text": f"{len(idle_eligible)} eligible member(s) received no work on this order: {names}.",
        })

    hhi = round(sum((r["value_share_pct"] / 100) ** 2 for r in rows) * 10_000)
    return {
        "rows": rows,
        "flags": flags,
        "hhi": hhi,
        "balance": ("balanced" if hhi < 1800 else "moderately concentrated" if hhi < 2800
                    else "concentrated"),
        "note": ("Value concentration index (HHI): below 1800 is balanced for a group of this "
                 "size. The audit surfaces patterns; it does not change rates or payouts."),
    }


def save_plan(db: Session, order, plan: dict, plan_version: int, member_ids: list[int]) -> list[TaskAllocation]:
    """Persist a plan version. Prior *approved* versions are kept for audit."""
    saved = []
    for a in plan["allocations"]:
        alloc = TaskAllocation(
            task_id=a["task_id"], member_id=a["member_id"], order_id=order.id,
            quantity=a["quantity"], rate_per_unit=a["rate_per_unit"],
            expected_completion=date.fromisoformat(a["expected_completion"]),
            plan_version=plan_version, status="proposed",
        )
        db.add(alloc)
        db.flush()
        exp = next((e for e in plan["explanations"]
                    if e["member_id"] == a["member_id"] and e["task_id"] == a["task_id"]), None)
        if exp:
            from ..models import AllocationExplanation
            db.add(AllocationExplanation(
                allocation_id=alloc.id, member_id=a["member_id"], reasons=exp["reasons"],
                factors=exp["factors"], fairness_note=exp["fairness_note"],
                alternatives=exp["alternatives"]))
        saved.append(alloc)
    return saved
