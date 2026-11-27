"""Response shaping. Keeps routers thin and the payloads stable."""
from __future__ import annotations

from collections import defaultdict
from datetime import date

from sqlalchemy.orm import Session

from .models import (
    AgentTrace,
    AuditLog,
    Challenge,
    CostRecord,
    DeliveryRecord,
    Member,
    MemberEarning,
    MemberSkill,
    Order,
    OrderRequirement,
    PaymentTransaction,
    PayoutApproval,
    ProductionUpdate,
    QualityInspection,
    Quote,
    ReworkRecord,
    Task,
    TaskAllocation,
)
from .services.allocation import committed_workload, member_capacity
from .services.risk import allocation_progress, deadline_risk


def iso(value):
    if value is None:
        return None
    if isinstance(value, (date,)):
        return value.isoformat()
    return value.isoformat() if hasattr(value, "isoformat") else value


def member_brief(member: Member, db: Session | None = None) -> dict:
    skills = []
    if db is not None:
        skills = [{"skill": s.skill_code, "proficiency": s.proficiency,
                   "units_per_day": s.units_per_day}
                  for s in db.query(MemberSkill).filter(MemberSkill.member_id == member.id).all()]
    return {
        "id": member.id, "name": member.name, "name_kn": member.name_kn,
        "role": member.role, "phone": member.phone, "accent": member.accent,
        "capacity_per_day": member.capacity_per_day, "availability": member.availability,
        "skills": skills,
    }


def order_summary(order: Order, db: Session) -> dict:
    quote = (db.query(Quote).filter(Quote.order_id == order.id)
             .order_by(Quote.version.desc()).first())
    allocations = (db.query(TaskAllocation)
                   .filter(TaskAllocation.order_id == order.id,
                           TaskAllocation.status.in_(("approved", "proposed", "completed")))
                   .all())
    progress = allocation_progress(db, allocations)
    assigned = sum(a.quantity or 0 for a in allocations)
    done = sum(v["completed"] for v in progress.values())
    earnings_rows = db.query(MemberEarning).filter(MemberEarning.order_id == order.id).all()
    delivery = db.query(DeliveryRecord).filter(DeliveryRecord.order_id == order.id).first()
    open_rework = (db.query(ReworkRecord)
                   .filter(ReworkRecord.order_id == order.id,
                           ReworkRecord.status.in_(("open", "in_progress"))).count())
    exceptions = (db.query(ProductionUpdate)
                  .filter(ProductionUpdate.order_id == order.id,
                          ProductionUpdate.exception_type.isnot(None),
                          ProductionUpdate.resolved.is_(False)).count())
    return {
        "id": order.id, "code": order.code, "title": order.title,
        "buyer_name": order.buyer_name, "product_category": order.product_category,
        "quantity": order.quantity, "unit": order.unit,
        "deadline": iso(order.deadline), "days_to_deadline": (order.deadline - date.today()).days
        if order.deadline else None,
        "offered_price": order.offered_price, "status": order.status,
        "channel": order.channel, "created_at": iso(order.created_at),
        "quote_status": quote.status if quote else None,
        "recommendation": quote.recommendation if quote else None,
        "viable_price": quote.viable_price if quote else None,
        "total_cost": quote.total_cost if quote else None,
        "surplus": quote.surplus if quote else None,
        "progress_pct": round(done / assigned * 100, 1) if assigned else 0.0,
        "assigned_units": assigned, "completed_units": done,
        "earnings_total": round(sum(e.proposed_earnings or 0 for e in earnings_rows), 2),
        "open_rework": open_rework, "open_exceptions": exceptions,
        "delivered": bool(delivery),
        "on_time": delivery.on_time if delivery else None,
        "pending_approvals": (db.query(PayoutApproval)
                              .filter(PayoutApproval.order_id == order.id).count() > 0
                              and any(e.status in ("calculated", "proposed") for e in earnings_rows)),
    }


def quote_dict(quote: Quote) -> dict:
    return {
        "id": quote.id, "version": quote.version, "status": quote.status,
        "materials": quote.materials, "labour": quote.labour, "packaging": quote.packaging,
        "transport": quote.transport, "overhead": quote.overhead,
        "contingency": quote.contingency, "margin_pct": quote.margin_pct,
        "total_cost": quote.total_cost, "viable_price": quote.viable_price,
        "offered_price": quote.offered_price, "surplus": quote.surplus,
        "effective_margin_pct": quote.effective_margin_pct,
        "recommendation": quote.recommendation, "warning": quote.warning,
        "rationale": quote.rationale or [], "notes": quote.notes,
        "approved_at": iso(quote.approved_at), "created_at": iso(quote.created_at),
    }


def _derive_explanation(a, task, member, members, live, skills_by_member):
    """Build the "why this member?" explanation from recorded facts.

    Seeded plans predate the explanation table, so a row can arrive without one.
    Rather than showing an empty drawer, we recompute the same reasoning the
    allocator applies: skill match, capacity, share of the plan and who else
    could have taken it. Everything here is arithmetic on stored rows — no model
    writes these sentences.
    """
    qty = a.quantity or 0
    reasons = []
    factors = {}

    skill_code = (task.skill_code if task else None) or ""
    held = skills_by_member.get(member.id, {}) if member else {}
    skill = held.get(skill_code)
    if skill:
        reasons.append(f"Holds {skill_code} at proficiency {skill['proficiency']}/5.")
        factors["skill"] = skill
    elif skill_code:
        reasons.append(
            f"{skill_code} is not on her recorded skill profile — flagged for the leader to review."
        )

    capacity = (member.capacity_per_day if member else 0) or 0
    if capacity and qty:
        days = round(qty / capacity, 1)
        reasons.append(
            f"{qty} units is about {days} days of work at her stated capacity of {capacity}/day."
        )
        factors["capacity_per_day"] = capacity
        factors["days_needed"] = days

    total = sum(x.quantity or 0 for x in live) or 0
    if total and qty:
        share = round(100 * qty / total, 1)
        reasons.append(f"That is {share}% of the {total} units in this plan.")
        factors["share_of_plan_pct"] = share

    eligible = [
        m for m in members.values()
        if m.id != (member.id if member else None)
        and m.is_active
        and m.availability != "unavailable"
        and skill_code in skills_by_member.get(m.id, {})
    ]
    loads = {}
    for row in live:
        loads[row.member_id] = loads.get(row.member_id, 0) + (row.quantity or 0)
    alternatives = [
        {
            "member_id": m.id,
            "member_name": m.name,
            "proficiency": skills_by_member[m.id][skill_code]["proficiency"],
            "current_units": loads.get(m.id, 0),
            "capacity_per_day": m.capacity_per_day,
            "note": "available" if m.availability == "available" else m.availability,
        }
        for m in eligible
    ]
    alternatives.sort(key=lambda x: (-x["proficiency"], x["current_units"]))
    if alternatives:
        best = alternatives[0]
        reasons.append(
            f"{len(alternatives)} other member(s) hold {skill_code}; "
            f"the least loaded is {best['member_name']} with {best['current_units']} units."
        )

    return {
        "reasons": reasons,
        "factors": factors,
        "fairness_note": (
            "Derived from recorded skills, capacity and current load — "
            "the same rule the allocator applies."
        ),
        "alternatives": alternatives[:5],
        "derived": True,
    }


def allocation_payload(db: Session, order: Order, include_progress: bool = True) -> dict:
    from .models import AllocationExplanation

    allocations = (db.query(TaskAllocation)
                   .filter(TaskAllocation.order_id == order.id)
                   .order_by(TaskAllocation.task_id.asc(), TaskAllocation.id.asc())
                   .all())
    live = [a for a in allocations if a.status != "reassigned"]
    progress = allocation_progress(db, allocations) if include_progress else {}
    tasks = {t.id: t for t in db.query(Task).filter(Task.order_id == order.id).all()}
    members = {m.id: m for m in db.query(Member).all()}
    skills_by_member = {}
    for m in members.values():
        skills_by_member[m.id] = {
            sk.skill_code: {"code": sk.skill_code, "proficiency": sk.proficiency,
                            "units_per_day": sk.units_per_day}
            for sk in (m.skills or [])
        }
    explanations = {e.allocation_id: e for e in
                    db.query(AllocationExplanation)
                    .filter(AllocationExplanation.allocation_id.in_([a.id for a in allocations] or [0]))
                    .all()} if allocations else {}
    rows = []
    for a in live:
        task = tasks.get(a.task_id)
        member = members.get(a.member_id)
        exp = explanations.get(a.id)
        if exp and exp.reasons:
            explanation = {
                "reasons": exp.reasons or [],
                "factors": exp.factors or {},
                "fairness_note": exp.fairness_note,
                "alternatives": exp.alternatives or [],
                "derived": False,
            }
        else:
            explanation = _derive_explanation(a, task, member, members, live, skills_by_member)
        rows.append({
            "id": a.id, "task_id": a.task_id, "task_name": task.name if task else "",
            "task_name_kn": task.name_kn if task else None,
            "member_id": a.member_id, "member_name": member.name if member else "",
            "member_accent": member.accent if member else "teal",
            "quantity": a.quantity, "rate_per_unit": a.rate_per_unit,
            "value": round((a.quantity or 0) * (a.rate_per_unit or 0), 2),
            "expected_completion": iso(a.expected_completion),
            "plan_version": a.plan_version, "status": a.status,
            "progress": progress.get(a.id, {}),
            "explanation": explanation,
        })
    versions = sorted({a.plan_version for a in allocations})
    return {
        "allocations": rows,
        "versions": versions,
        "current_version": max(versions) if versions else None,
        "approved": any(a.status == "approved" for a in allocations),
    }


def fairness_snapshot(db: Session, order: Order) -> dict:
    from .services.allocation import fairness_audit

    allocations = (db.query(TaskAllocation)
                   .filter(TaskAllocation.order_id == order.id,
                           TaskAllocation.status.in_(("approved", "proposed")))
                   .all())
    tasks = {t.id: t for t in db.query(Task).filter(Task.order_id == order.id).all()}
    members = db.query(Member).all()
    horizon = max(1, (order.deadline - date.today()).days) if order.deadline else 10
    state = {}
    for m in members:
        gross = member_capacity(m, horizon)
        committed = committed_workload(db, m.id, order.id)
        state[m.id] = {"member": m, "gross_capacity": gross, "committed": committed,
                       "spare": max(0, gross - committed), "assigned": 0, "value": 0.0,
                       "skills": {s.skill_code: s for s in
                                  db.query(MemberSkill).filter(MemberSkill.member_id == m.id).all()},
                       "per_day": m.capacity_per_day or 1}
    flat = []
    for a in allocations:
        task = tasks.get(a.task_id)
        if not task or a.member_id not in state:
            continue
        state[a.member_id]["assigned"] += a.quantity or 0
        state[a.member_id]["value"] += (a.quantity or 0) * (a.rate_per_unit or 0)
        flat.append({"member_id": a.member_id, "member_name": state[a.member_id]["member"].name,
                     "quantity": a.quantity, "value": (a.quantity or 0) * (a.rate_per_unit or 0)})
    if not flat:
        return {"rows": [], "flags": [], "hhi": 0, "balance": "no plan yet", "note": ""}
    audit = fairness_audit(flat, state, list(tasks.values()), order)
    return audit


def quality_payload(db: Session, order: Order) -> dict:
    inspections = (db.query(QualityInspection)
                   .filter(QualityInspection.order_id == order.id)
                   .order_by(QualityInspection.created_at.desc()).all())
    reworks = (db.query(ReworkRecord).filter(ReworkRecord.order_id == order.id)
               .order_by(ReworkRecord.created_at.desc()).all())
    members = {m.id: m.name for m in db.query(Member).all()}
    tasks = {t.id: t.name for t in db.query(Task).filter(Task.order_id == order.id).all()}
    total_inspected = sum(i.inspected_qty or 0 for i in inspections)
    total_accepted = sum(i.accepted_qty or 0 for i in inspections)
    total_rejected = sum(i.rejected_qty or 0 for i in inspections)
    return {
        "inspections": [{
            "id": i.id, "batch_code": i.batch_code, "stage": i.stage,
            "task_name": tasks.get(i.task_id), "member_name": members.get(i.member_id),
            "inspected_qty": i.inspected_qty, "accepted_qty": i.accepted_qty,
            "rejected_qty": i.rejected_qty, "defect_type": i.defect_type,
            "severity": i.severity, "checklist": i.checklist or [],
            "inspector": i.inspector, "status": i.status, "note": i.note,
            "created_at": iso(i.created_at),
        } for i in inspections],
        "reworks": [{
            "id": r.id, "inspection_id": r.inspection_id, "member_name": members.get(r.member_id),
            "quantity": r.quantity, "reason": r.reason, "status": r.status,
            "due_date": iso(r.due_date), "cost_impact": r.cost_impact,
            "deadline_impact_days": r.deadline_impact_days,
            "reinspected_qty": r.reinspected_qty, "accepted_after": r.accepted_after,
        } for r in reworks],
        "totals": {
            "inspected": total_inspected, "accepted": total_accepted,
            "rejected": total_rejected,
            "acceptance_pct": round(total_accepted / total_inspected * 100, 1) if total_inspected else None,
            "open_rework": len([r for r in reworks if r.status in ("open", "in_progress")]),
            "stages_covered": sorted({i.stage for i in inspections}),
        },
    }


def earnings_payload(db: Session, order: Order) -> dict:
    rows = (db.query(MemberEarning).filter(MemberEarning.order_id == order.id)
            .order_by(MemberEarning.proposed_earnings.desc()).all())
    members = {m.id: m for m in db.query(Member).all()}
    payments = (db.query(PaymentTransaction)
                .filter(PaymentTransaction.order_id == order.id).all())
    approvals = (db.query(PayoutApproval).filter(PayoutApproval.order_id == order.id).all())
    paid_by_earning = defaultdict(float)
    for p in payments:
        paid_by_earning[p.earning_id] += p.paid_amount or 0
    return {
        "earnings": [{
            "id": e.id, "member_id": e.member_id,
            "member_name": members[e.member_id].name if e.member_id in members else "",
            "member_kn": members[e.member_id].name_kn if e.member_id in members else None,
            "accent": members[e.member_id].accent if e.member_id in members else "teal",
            "accepted_qty": e.accepted_qty, "rejected_qty": e.rejected_qty, "rate": e.rate,
            "base_earnings": e.base_earnings, "bonus": e.bonus, "adjustment": e.adjustment,
            "adjustment_reason": e.adjustment_reason,
            "proposed_earnings": e.proposed_earnings, "status": e.status,
            "lines": e.lines or [],
            "paid_amount": round(paid_by_earning.get(e.id, 0), 2),
            "fully_verified": all(l.get("verified") for l in (e.lines or [])),
        } for e in rows],
        "totals": {
            "proposed": round(sum(e.proposed_earnings or 0 for e in rows), 2),
            "paid": round(sum(p.paid_amount or 0 for p in payments if p.status == "paid"), 2),
            "partial": round(sum(p.paid_amount or 0 for p in payments if p.status == "partial"), 2),
            "failed": round(sum(p.amount or 0 for p in payments if p.status == "failed"), 2),
            "members": len(rows),
            "status": (rows[0].status if rows else "not_calculated"),
        },
        "payments": [{
            "id": p.id, "earning_id": p.earning_id,
            "member_name": members[
                next((e.member_id for e in rows if e.id == p.earning_id), 0)].name
            if any(e.id == p.earning_id for e in rows) else "",
            "amount": p.amount, "paid_amount": p.paid_amount, "status": p.status,
            "mode": p.mode, "reference": p.reference, "failure_reason": p.failure_reason,
            "sandbox": p.sandbox, "paid_at": iso(p.paid_at),
        } for p in payments],
        "approvals": [{
            "id": a.id, "approver": members[a.approver_id].name if a.approver_id in members else "",
            "decision": a.decision, "comment": a.comment, "created_at": iso(a.created_at),
        } for a in approvals],
    }


def workspace(db: Session, order: Order) -> dict:
    requirements = (db.query(OrderRequirement)
                    .filter(OrderRequirement.order_id == order.id)
                    .order_by(OrderRequirement.id.desc()).first())
    quotes = (db.query(Quote).filter(Quote.order_id == order.id)
              .order_by(Quote.version.desc()).all())
    cost_lines = (db.query(CostRecord).filter(CostRecord.order_id == order.id)
                  .order_by(CostRecord.id.asc()).all())
    tasks = (db.query(Task).filter(Task.order_id == order.id)
             .order_by(Task.sequence.asc()).all())
    traces = (db.query(AgentTrace).filter(AgentTrace.order_id == order.id)
              .order_by(AgentTrace.created_at.asc(), AgentTrace.id.asc()).all())
    from .services.costing import pnl
    from .services.risk import deadline_risk

    risk = deadline_risk(db, order) if tasks else None
    earnings_data = earnings_payload(db, order)
    delivery = db.query(DeliveryRecord).filter(DeliveryRecord.order_id == order.id).first()
    challenges = (db.query(Challenge).filter(Challenge.order_id == order.id)
                  .order_by(Challenge.created_at.desc()).all())
    members = {m.id: m.name for m in db.query(Member).all()}
    return {
        "order": order_summary(order, db),
        "requirements": {
            "product_type": requirements.product_type if requirements else None,
            "specs": requirements.specs if requirements else {},
            "quality_requirements": requirements.quality_requirements if requirements else None,
            "material_requirements": requirements.material_requirements if requirements else None,
            "packaging": requirements.packaging if requirements else None,
            "delivery_location": requirements.delivery_location if requirements else None,
            "confidence": requirements.confidence if requirements else 0,
            "missing_fields": requirements.missing_fields if requirements else [],
            "extracted_from": requirements.extracted_from if requirements else None,
            "confirmed_at": iso(requirements.confirmed_at) if requirements else None,
        },
        "quote": quote_dict(quotes[0]) if quotes else None,
        "quotes": [quote_dict(q) for q in quotes],
        "cost_lines": [{
            "id": c.id, "component": c.component, "label": c.label, "amount": c.amount,
            "status": c.status, "source": c.source,
        } for c in cost_lines],
        "tasks": [{
            "id": t.id, "name": t.name, "name_kn": t.name_kn, "sequence": t.sequence,
            "skill_code": t.skill_code, "quantity": t.quantity,
            "rate_per_unit": t.rate_per_unit, "status": t.status,
            "planned_start": iso(t.planned_start), "planned_end": iso(t.planned_end),
            "depends_on_task_id": t.depends_on_task_id,
        } for t in tasks],
        "allocation": allocation_payload(db, order),
        "fairness": fairness_snapshot(db, order),
        "risk": risk,
        "pnl": pnl(db, order.id),
        "quality": quality_payload(db, order),
        "earnings": earnings_data,
        "delivery": {
            "delivered_qty": delivery.delivered_qty, "accepted_qty": delivery.accepted_qty,
            "rejected_qty": delivery.rejected_qty,
            "delivery_date": iso(delivery.delivery_date), "deadline": iso(delivery.deadline),
            "on_time": delivery.on_time, "buyer_confirmed": delivery.buyer_confirmed,
            "quality_outcome": delivery.quality_outcome, "rework_count": delivery.rework_count,
            "notes": delivery.notes, "share_token": delivery.share_token,
            "shared_with": delivery.shared_with or [],
        } if delivery else None,
        "agent_trace": [{
            "id": t.id, "agent": t.agent, "step": t.step, "title": t.title,
            "detail": t.detail, "tool": t.tool, "status": t.status,
            "created_at": iso(t.created_at),
        } for t in traces],
        "challenges": [{
            "id": c.id, "kind": c.kind, "status": c.status, "reason": c.reason,
            "response": c.response, "member": members.get(c.member_id, ""),
            "created_at": iso(c.created_at),
        } for c in challenges],
        "exceptions": [{
            "id": u.id, "member_name": members.get(u.member_id, ""),
            "allocation_id": u.allocation_id, "type": u.exception_type,
            "note": u.exception_note, "resolved": u.resolved,
            "reported_at": iso(u.created_at),
        } for u in (db.query(ProductionUpdate)
                    .filter(ProductionUpdate.order_id == order.id,
                            ProductionUpdate.exception_type.isnot(None))
                    .order_by(ProductionUpdate.created_at.desc()).all())],
        "audit": [{
            "id": a.id, "actor": a.actor_name, "action": a.action,
            "entity_type": a.entity_type, "entity_id": a.entity_id,
            "detail": a.detail, "created_at": iso(a.created_at),
        } for a in (db.query(AuditLog).filter(AuditLog.order_id == order.id)
                    .order_by(AuditLog.created_at.desc()).limit(40).all())],
    }
