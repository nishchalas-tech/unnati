from datetime import date

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy.orm import Session

from ..database import get_db
from ..models import (
    Challenge,
    Member,
    MemberAvailability,
    MemberEarning,
    MemberSkill,
    Notification,
    PassbookQuery,
    ProductionUpdate,
    QualityInspection,
    RateCard,
    ReworkRecord,
    SHGGroup,
    Task,
    TaskAllocation,
)
from ..security import current_member, hash_pin, require_leader
from ..serializers import iso, member_brief
from ..services.allocation import committed_workload, member_capacity
from ..services.common import audit, notify
from ..services.earnings import passbook_script
from ..services.risk import allocation_progress

router = APIRouter(prefix="/api", tags=["people"])


class MemberIn(BaseModel):
    name: str
    name_kn: str | None = None
    phone: str
    pin: str = "1111"
    role: str = "member"
    capacity_per_day: int = 30
    skills: list[dict] = []


class MemberPatch(BaseModel):
    name: str | None = None
    name_kn: str | None = None
    capacity_per_day: int | None = None
    availability: str | None = None
    role: str | None = None
    is_active: bool | None = None
    share_consent: bool | None = None


class SkillIn(BaseModel):
    skill: str
    proficiency: int = 3
    units_per_day: int = 30


class GroupPatch(BaseModel):
    name: str | None = None
    village: str | None = None
    district: str | None = None
    state: str | None = None
    language: str | None = None
    default_margin_pct: float | None = None
    payout_approvals_required: int | None = None
    buyer_share_consent: bool | None = None


def leader_scope(member: Member) -> int:
    return member.group_id


# ------------------------------------------------------------------- members
@router.get("/members")
def list_members(member: Member = Depends(current_member), db: Session = Depends(get_db)):
    horizon = 14
    rows = []
    for m in (db.query(Member).filter(Member.group_id == member.group_id)
              .order_by(Member.id.asc()).all()):
        live = (db.query(TaskAllocation)
                .filter(TaskAllocation.member_id == m.id,
                        TaskAllocation.status.in_(("approved", "proposed"))).all())
        progress = allocation_progress(db, live)
        open_units = sum(v["remaining"] for v in progress.values())
        committed = committed_workload(db, m.id)
        rows.append({
            **member_brief(m, db),
            "gross_capacity": member_capacity(m, horizon),
            "committed_units": committed,
            "open_units": open_units,
            "is_active": m.is_active,
            "joined_on": iso(m.joined_on),
            "share_consent": m.share_consent,
        })
    return {"members": rows}


@router.post("/members")
def create_member(body: MemberIn, leader: Member = Depends(require_leader),
                  db: Session = Depends(get_db)):
    if db.query(Member).filter(Member.phone == body.phone).first():
        raise HTTPException(400, "A member with this phone number already exists")
    m = Member(group_id=leader.group_id, name=body.name, name_kn=body.name_kn,
               phone=body.phone, pin_hash=hash_pin(body.pin), role=body.role,
               capacity_per_day=body.capacity_per_day,
               joined_on=date.today())
    db.add(m)
    db.flush()
    for skill in body.skills:
        db.add(MemberSkill(member_id=m.id, skill_code=skill.get("skill"),
                           proficiency=int(skill.get("proficiency", 3)),
                           units_per_day=int(skill.get("units_per_day", body.capacity_per_day))))
    audit(db, leader, "member.created", "member", m.id, detail={"name": m.name})
    db.commit()
    return member_brief(m, db)


@router.patch("/members/{member_id}")
def patch_member(member_id: int, body: MemberPatch,
                 leader: Member = Depends(require_leader), db: Session = Depends(get_db)):
    m = db.get(Member, member_id)
    if not m or m.group_id != leader.group_id:
        raise HTTPException(404, "Member not found")
    changes = {}
    for key, value in body.model_dump(exclude_none=True).items():
        if getattr(m, key) != value:
            changes[key] = value
        setattr(m, key, value)
    if "availability" in changes:
        db.add(MemberAvailability(member_id=m.id, day=date.today(),
                                  status=changes["availability"],
                                  capacity_units=0 if changes["availability"] == "unavailable"
                                  else m.capacity_per_day,
                                  note="Updated by leader"))
    audit(db, leader, "member.updated", "member", m.id, detail=changes)
    db.commit()
    return member_brief(m, db)


@router.put("/members/{member_id}/skills")
def set_skills(member_id: int, skills: list[SkillIn],
               leader: Member = Depends(require_leader), db: Session = Depends(get_db)):
    m = db.get(Member, member_id)
    if not m or m.group_id != leader.group_id:
        raise HTTPException(404, "Member not found")
    db.query(MemberSkill).filter(MemberSkill.member_id == member_id).delete()
    for s in skills:
        db.add(MemberSkill(member_id=member_id, skill_code=s.skill,
                           proficiency=s.proficiency, units_per_day=s.units_per_day))
    audit(db, leader, "member.skills_updated", "member", member_id,
          detail={"skills": [s.model_dump() for s in skills]})
    db.commit()
    return member_brief(m, db)


# --------------------------------------------------------------------- group
@router.get("/group")
def get_group(member: Member = Depends(current_member), db: Session = Depends(get_db)):
    g = db.get(SHGGroup, member.group_id)
    if not g:
        raise HTTPException(404, "Group not found")
    members = db.query(Member).filter(Member.group_id == g.id, Member.is_active.is_(True)).count()
    return {
        "id": g.id, "name": g.name, "code": g.code, "village": g.village,
        "district": g.district, "state": g.state, "language": g.language,
        "default_margin_pct": g.default_margin_pct,
        "payout_approvals_required": g.payout_approvals_required,
        "buyer_share_consent": g.buyer_share_consent,
        "members": members,
    }


@router.patch("/group")
def patch_group(body: GroupPatch, leader: Member = Depends(require_leader),
                db: Session = Depends(get_db)):
    g = db.get(SHGGroup, leader.group_id)
    changes = body.model_dump(exclude_none=True)
    for key, value in changes.items():
        setattr(g, key, value)
    audit(db, leader, "group.updated", "group", g.id, detail=changes)
    db.commit()
    return {"ok": True, "changes": changes}


@router.get("/rate-cards")
def list_rates(member: Member = Depends(current_member), db: Session = Depends(get_db)):
    rows = (db.query(RateCard).filter(RateCard.group_id == member.group_id)
            .order_by(RateCard.skill_code.asc()).all())
    return {"rates": [{
        "id": r.id, "skill_code": r.skill_code, "label": r.label,
        "rate_per_unit": r.rate_per_unit, "version": r.version,
        "approved_on": iso(r.approved_on),
    } for r in rows]}


@router.post("/rate-cards")
def upsert_rate(body: dict, leader: Member = Depends(require_leader),
                db: Session = Depends(get_db)):
    skill = body.get("skill_code")
    if not skill:
        raise HTTPException(400, "skill_code is required")
    current = (db.query(RateCard)
               .filter(RateCard.group_id == leader.group_id, RateCard.skill_code == skill)
               .order_by(RateCard.version.desc()).first())
    version = (current.version + 1) if current else 1
    card = RateCard(group_id=leader.group_id, skill_code=skill,
                    label=body.get("label") or skill.replace("_", " ").title(),
                    rate_per_unit=float(body.get("rate_per_unit", 0)), version=version,
                    approved_by=leader.id, approved_on=date.today())
    db.add(card)
    audit(db, leader, "rate_card.approved", "rate_card", None,
          detail={"skill": skill, "rate": card.rate_per_unit, "version": version})
    leaders = db.query(Member).filter(Member.group_id == leader.group_id,
                                      Member.role.in_(("leader", "facilitator"))).all()
    for l in leaders:
        notify(db, l.id, "Rate card updated",
               f"{card.label} is now ₹{card.rate_per_unit}/unit (version {version}).", "info")
    db.commit()
    return {"ok": True, "version": version}


# ------------------------------------------------------------------ my space
@router.get("/me/dashboard")
def my_dashboard(member: Member = Depends(current_member), db: Session = Depends(get_db)):
    allocations = (db.query(TaskAllocation)
                   .filter(TaskAllocation.member_id == member.id,
                           TaskAllocation.status.in_(("approved", "proposed")))
                   .all())
    progress = allocation_progress(db, allocations)
    tasks_by_id = {t.id: t for t in db.query(Task).all()}
    from ..models import Order

    orders = {o.id: o for o in db.query(Order).all()}
    tasks = []
    for a in allocations:
        task = tasks_by_id.get(a.task_id)
        order = orders.get(a.order_id)
        if not task or not order:
            continue
        inspections = (db.query(QualityInspection)
                       .filter(QualityInspection.allocation_id == a.id).all())
        reworks = (db.query(ReworkRecord)
                   .filter(ReworkRecord.order_id == a.order_id,
                           ReworkRecord.member_id == member.id,
                           ReworkRecord.status.in_(("open", "in_progress"))).all())
        tasks.append({
            "allocation_id": a.id, "order_id": a.order_id, "order_code": order.code,
            "order_title": order.title, "deadline": iso(order.deadline),
            "task_name": task.name, "task_name_kn": task.name_kn,
            "skill": task.skill_code, "quantity": a.quantity,
            "completed": progress.get(a.id, {}).get("completed", 0),
            "remaining": progress.get(a.id, {}).get("remaining", a.quantity),
            "rate_per_unit": a.rate_per_unit,
            "expected_completion": iso(a.expected_completion),
            "status": a.status,
            "quality_feedback": [{
                "batch": i.batch_code, "accepted": i.accepted_qty,
                "rejected": i.rejected_qty, "defect": i.defect_type,
                "note": i.note, "date": iso(i.created_at),
            } for i in inspections],
            "open_rework": [{"id": r.id, "quantity": r.quantity, "reason": r.reason,
                             "due": iso(r.due_date)} for r in reworks],
        })

    earnings_rows = (db.query(MemberEarning).filter(MemberEarning.member_id == member.id)
                     .order_by(MemberEarning.id.desc()).all())
    earnings_out = []
    for e in earnings_rows:
        order = orders.get(e.order_id)
        earnings_out.append({
            "id": e.id, "order_id": e.order_id,
            "order_code": order.code if order else "", "order_title": order.title if order else "",
            "accepted_qty": e.accepted_qty, "rate": e.rate,
            "base_earnings": e.base_earnings, "bonus": e.bonus,
            "adjustment": e.adjustment, "adjustment_reason": e.adjustment_reason,
            "proposed_earnings": e.proposed_earnings, "status": e.status, "lines": e.lines or [],
            "created_at": iso(e.calculated_at),
            "provisional": not all(l.get("verified") for l in (e.lines or [])),
        })

    notifications = (db.query(Notification)
                     .filter(Notification.member_id == member.id)
                     .order_by(Notification.created_at.desc()).limit(25).all())
    queries = (db.query(PassbookQuery).filter(PassbookQuery.member_id == member.id)
               .order_by(PassbookQuery.created_at.desc()).limit(10).all())
    challenges = (db.query(Challenge).filter(Challenge.member_id == member.id)
                  .order_by(Challenge.created_at.desc()).limit(10).all())

    return {
        "member": member_brief(member, db),
        "tasks": tasks,
        "earnings": earnings_out,
        "notifications": [{
            "id": n.id, "title": n.title, "body": n.body, "kind": n.kind,
            "is_read": n.is_read, "order_id": n.order_id, "link": n.link,
            "created_at": iso(n.created_at),
        } for n in notifications],
        "queries": [{
            "id": q.id, "earning_id": q.earning_id, "topic": q.topic,
            "message": q.message, "status": q.status, "reply": q.reply,
            "created_at": iso(q.created_at),
        } for q in queries],
        "challenges": [{
            "id": c.id, "kind": c.kind, "status": c.status, "reason": c.reason,
            "response": c.response, "created_at": iso(c.created_at),
        } for c in challenges],
        "summary": {
            "open_tasks": len([t for t in tasks if t["remaining"] > 0]),
            "units_pending": sum(t["remaining"] for t in tasks),
            "earnings_proposed": round(sum(e["proposed_earnings"] or 0 for e in earnings_out
                                           if e["status"] != "paid"), 2),
            "earnings_paid": round(sum(e["proposed_earnings"] or 0 for e in earnings_out
                                       if e["status"] == "paid"), 2),
            "unread": len([n for n in notifications if not n.is_read]),
        },
    }


@router.get("/earnings/{earning_id}/passbook")
def passbook(earning_id: int, lang: str = "en", member: Member = Depends(current_member),
             db: Session = Depends(get_db)):
    earning = db.get(MemberEarning, earning_id)
    if not earning:
        raise HTTPException(404, "Earnings record not found")
    if earning.member_id != member.id and member.role not in ("leader", "facilitator"):
        raise HTTPException(403, "You can only listen to your own passbook")
    owner = db.get(Member, earning.member_id)
    script = passbook_script(owner, earning, lang)
    order = None
    from ..models import Order
    order = db.get(Order, earning.order_id)
    script["lines"] = earning.lines or []
    script["statement"] = {
        "accepted_qty": earning.accepted_qty, "rate": earning.rate,
        "base_earnings": earning.base_earnings, "bonus": earning.bonus,
        "adjustment": earning.adjustment, "adjustment_reason": earning.adjustment_reason,
        "proposed_earnings": earning.proposed_earnings, "status": earning.status,
    }
    script["order"] = {"code": order.code, "title": order.title} if order else None
    return script


@router.post("/earnings/{earning_id}/query")
def raise_passbook_query(earning_id: int, body: dict, member: Member = Depends(current_member),
                         db: Session = Depends(get_db)):
    earning = db.get(MemberEarning, earning_id)
    if not earning:
        raise HTTPException(404, "Earnings record not found")
    if earning.member_id != member.id:
        raise HTTPException(403, "You can only query your own record")
    q = PassbookQuery(earning_id=earning_id, member_id=member.id,
                      topic=body.get("topic", "other"), message=body.get("message", ""))
    db.add(q)
    notify(db, member.id, "Question sent to the leader",
           "Your question about this earnings record has been sent. The leader will reply here.",
           "info", earning.order_id, "/me")
    from ..models import Order
    order = db.get(Order, earning.order_id)
    leaders = db.query(Member).filter(Member.group_id == member.group_id,
                                      Member.role.in_(("leader", "facilitator"))).all()
    for l in leaders:
        notify(db, l.id, f"Passbook question from {member.name}",
               body.get("message", "")[:160], "approval", earning.order_id, "/app/payouts")
    audit(db, member, "passbook.query_raised", "earning", earning_id,
          detail={"topic": body.get("topic")}, order_id=earning.order_id)
    db.commit()
    return {"ok": True, "id": q.id}


@router.post("/queries/{query_id}/reply")
def reply_query(query_id: int, body: dict, leader: Member = Depends(require_leader),
                db: Session = Depends(get_db)):
    q = db.get(PassbookQuery, query_id)
    if not q:
        raise HTTPException(404, "Query not found")
    q.reply = body.get("reply", "")
    q.status = "answered"
    db.add(notify(db, q.member_id, "Leader replied to your question", q.reply, "success",
                  None, "/me"))
    db.commit()
    return {"ok": True}


@router.get("/me/tasks/{allocation_id}/passbook-feedback")
def task_feedback(allocation_id: int, member: Member = Depends(current_member),
                  db: Session = Depends(get_db)):
    alloc = db.get(TaskAllocation, allocation_id)
    if not alloc or alloc.member_id != member.id:
        raise HTTPException(404, "Task not found")
    inspections = (db.query(QualityInspection)
                   .filter(QualityInspection.allocation_id == allocation_id).all())
    return {"feedback": [{"batch": i.batch_code, "accepted": i.accepted_qty,
                          "rejected": i.rejected_qty, "defect": i.defect_type,
                          "severity": i.severity, "note": i.note}
                         for i in inspections]}


@router.get("/notifications")
def notifications(member: Member = Depends(current_member), db: Session = Depends(get_db)):
    rows = (db.query(Notification).filter(Notification.member_id == member.id)
            .order_by(Notification.created_at.desc()).limit(50).all())
    return {"notifications": [{
        "id": n.id, "title": n.title, "body": n.body, "kind": n.kind,
        "is_read": n.is_read, "order_id": n.order_id, "link": n.link,
        "created_at": iso(n.created_at),
    } for n in rows], "unread": len([n for n in rows if not n.is_read])}


@router.post("/notifications/read")
def mark_read(body: dict | None = None, member: Member = Depends(current_member),
              db: Session = Depends(get_db)):
    q = db.query(Notification).filter(Notification.member_id == member.id)
    ids = (body or {}).get("ids")
    if ids:
        q = q.filter(Notification.id.in_(ids))
    q.update({"is_read": True}, synchronize_session=False)
    db.commit()
    return {"ok": True}
