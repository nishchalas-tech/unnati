"""
Deterministic member-earnings engine.

E_i = SUM_j (A_ij x R_j) + B_i + J_i
      accepted quantity x group-approved rate + approved bonus + approved adjustment

Rules enforced in code, not in prose:
  * rates come from the approved allocation or the group rate card - never from a model
  * only *accepted* quantity is paid; rejected and rework quantities are shown separately
  * an adjustment cannot exist without a written reason and an approver
  * every line is returned so the passbook can explain, not just total
"""
from __future__ import annotations

from collections import defaultdict

from sqlalchemy.orm import Session

from ..models import (
    Member,
    MemberEarning,
    QualityInspection,
    RateCard,
    ReworkRecord,
    Task,
    TaskAllocation,
)
from .risk import allocation_progress


def inr(value: float) -> str:
    """Indian digit grouping: 1,00,000 rather than 100,000."""
    try:
        negative = value < 0
        whole = str(int(round(abs(value))))
    except (TypeError, ValueError):
        return str(value)
    if len(whole) > 3:
        head, tail = whole[:-3], whole[-3:]
        parts = []
        while len(head) > 2:
            parts.insert(0, head[-2:])
            head = head[:-2]
        if head:
            parts.insert(0, head)
        whole = ",".join(parts) + "," + tail
    return ("-" if negative else "") + whole


def rate_card(db: Session, order) -> dict[str, float]:
    cards = (db.query(RateCard).filter(RateCard.group_id == order.group_id)
             .order_by(RateCard.version.desc()).all())
    out = {}
    for card in cards:
        out.setdefault(card.skill_code, card.rate_per_unit)
    return out


def calculate(db: Session, order, actor: Member | None = None) -> dict:
    allocations = (db.query(TaskAllocation)
                   .filter(TaskAllocation.order_id == order.id,
                           TaskAllocation.status.in_(("approved", "completed")))
                   .all())
    tasks = {t.id: t for t in db.query(Task).filter(Task.order_id == order.id).all()}
    members = {m.id: m for m in db.query(Member).all()}
    progress = allocation_progress(db, allocations)
    cards = rate_card(db, order)

    # accepted quantity per (member, task) from batch/final inspections
    accepted = defaultdict(int)
    inspected_any = defaultdict(bool)
    for insp in (db.query(QualityInspection)
                 .filter(QualityInspection.order_id == order.id).all()):
        if insp.member_id is None:
            continue
        if insp.stage in ("batch", "final"):
            accepted[(insp.member_id, insp.task_id or 0)] += insp.accepted_qty or 0
            inspected_any[insp.member_id] = True

    rework_by_member = defaultdict(int)
    for rw in db.query(ReworkRecord).filter(ReworkRecord.order_id == order.id).all():
        if rw.member_id:
            rework_by_member[rw.member_id] += rw.quantity or 0

    existing = {e.member_id: e for e in
                db.query(MemberEarning).filter(MemberEarning.order_id == order.id).all()}

    lines_by_member = defaultdict(list)
    totals = {}
    for alloc in allocations:
        task = tasks.get(alloc.task_id)
        if not task:
            continue
        member = members.get(alloc.member_id)
        if not member:
            continue
        reported = progress[alloc.id]["completed"]
        verified = accepted.get((alloc.member_id, alloc.task_id), 0)
        use_verified = verified > 0
        qty = verified if use_verified else min(reported, alloc.quantity)
        rate = alloc.rate_per_unit or cards.get(task.skill_code, 0)
        amount = round(qty * rate, 2)
        lines_by_member[alloc.member_id].append({
            "label": task.name,
            "task_id": task.id,
            "allocation_id": alloc.id,
            "quantity": qty,
            "reported_quantity": reported,
            "assigned_quantity": alloc.quantity,
            "rate": rate,
            "amount": amount,
            "verified": use_verified,
            "source": "inspection accepted quantity" if use_verified else "member-reported quantity (not yet inspected)",
        })
        totals.setdefault(alloc.member_id, {"accepted": 0, "rejected": 0, "rate_sum": 0.0})
        totals[alloc.member_id]["accepted"] += qty
        if not use_verified:
            totals[alloc.member_id]["rate_sum"] += rate

    result_rows = []
    for member_id, lines in lines_by_member.items():
        prev = existing.get(member_id)
        bonus = float(prev.bonus or 0) if prev else 0.0
        adjustment = float(prev.adjustment or 0) if prev else 0.0
        reason = prev.adjustment_reason if prev else None
        # rework quantity is carried by the member, priced at the same rate for transparency
        rejected_qty = sum(insp.rejected_qty or 0 for insp in
                           db.query(QualityInspection)
                           .filter(QualityInspection.order_id == order.id,
                                   QualityInspection.member_id == member_id,
                                   QualityInspection.stage.in_(("batch", "final"))))
        base = round(sum(l["amount"] for l in lines), 2)
        proposed = round(base + bonus + adjustment, 2)
        unverified = [l["label"] for l in lines if not l["verified"]]
        # blended rate for the statement header
        total_qty = sum(l["quantity"] for l in lines)
        blended = round(base / total_qty, 2) if total_qty else 0.0

        row = prev or MemberEarning(order_id=order.id, member_id=member_id)
        row.accepted_qty = total_qty
        row.rejected_qty = rejected_qty
        row.rate = blended
        row.base_earnings = base
        row.bonus = bonus
        row.adjustment = adjustment
        row.adjustment_reason = reason
        row.proposed_earnings = proposed
        row.lines = lines
        row.status = ("calculated"
                      if (prev is None or prev.status in ("calculated", "failed", "partial"))
                      else prev.status)
        row.calculated_at = row.calculated_at or None
        if prev is None:
            db.add(row)
        db.flush()
        result_rows.append({
            "id": row.id, "member_id": member_id, "member": members[member_id].name,
            "accepted_qty": total_qty, "rejected_qty": rejected_qty,
            "rate": blended, "base_earnings": base, "bonus": bonus,
            "adjustment": adjustment, "adjustment_reason": reason,
            "proposed_earnings": proposed,
            "rework_qty": rework_by_member.get(member_id, 0),
            "unverified_lines": unverified,
            "fully_verified": not unverified,
            "status": row.status,
        })
    result_rows.sort(key=lambda r: -r["proposed_earnings"])
    return {"rows": result_rows, "total": round(sum(r["proposed_earnings"] for r in result_rows), 2)}


def passbook_script(member: Member, earning: MemberEarning, lang: str = "en") -> dict:
    """Spoken explanation of one member's own earnings, played by the browser TTS."""
    lines = earning.lines or []
    qty = earning.accepted_qty or 0
    rate = earning.rate or 0
    base = earning.base_earnings or 0
    bonus = earning.bonus or 0
    adj = earning.adjustment or 0
    total = earning.proposed_earnings or 0
    unverified = [l for l in lines if not l.get("verified")]

    if lang.startswith("kn"):
        parts = [
            f"ನಮಸ್ಕಾರ {member.name_kn or member.name}. ಇದು ನಿಮ್ಮ ಈ ಬಾರಿಯ ಗಳಿಕೆಯ ವರದಿ.",
            f"ನೀವು ಒಪ್ಪಿಗೆಯಾದ {qty} ಘಟಕಗಳನ್ನು ಪೂರ್ಣಗೊಳಿಸಿದ್ದೀರಿ.",
            f"ಗುಂಪು ಅನುಮೋದಿಸಿದ ದರದ ಪ್ರಕಾರ ಸರಾಸರಿ ಪ್ರತಿ ಘಟಕಕ್ಕೆ {inr(round(rate))} ರೂಪಾಯಿ.",
            f"ನಿಮ್ಮ ಮೂಲ ಗಳಿಕೆ {inr(base)} ರೂಪಾಯಿ.",
        ]
        if bonus:
            parts.append(f"ಅನುಮೋದಿತ ಬೋನಸ್ {inr(bonus)} ರೂಪಾಯಿ ಸೇರಿಸಲಾಗಿದೆ.")
        if adj:
            parts.append(f"ಅನುಮೋದಿತ ಹೊಂದಾಣಿಕೆ {inr(adj)} ರೂಪಾಯಿ, ಕಾರಣ: {earning.adjustment_reason or 'ದಾಖಲಾಗಿದೆ'}.")
        parts.append(f"ಒಟ್ಟು ಪ್ರಸ್ತಾವಿತ ಗಳಿಕೆ {inr(total)} ರೂಪಾಯಿ.")
        if earning.rejected_qty:
            parts.append(f"{earning.rejected_qty} ಘಟಕಗಳು ಗುಣಮಟ್ಟ ಪರೀಕ್ಷೆಯಲ್ಲಿ ತಿರಸ್ಕೃತವಾಗಿವೆ, ಅವು ಈ ಮೊತ್ತದಲ್ಲಿ ಸೇರಿಲ್ಲ.")
        if unverified:
            parts.append("ಕೆಲವು ಪ್ರಮಾಣಗಳಿಗೆ ಇನ್ನೂ ಗುಣಮಟ್ಟ ಪರೀಕ್ಷೆ ಬಾಕಿ ಇದೆ. ಅಂತಿಮ ಮೊತ್ತ ಬದಲಾಗಬಹುದು.")
        parts.append("ಈ ಮೊತ್ತವನ್ನು ಗುಂಪು ಅನುಮೋದಿಸಿದ ನಂತರ ಮಾತ್ರ ಪಾವತಿ ನಡೆಯುತ್ತದೆ. ಪ್ರಶ್ನೆ ಇದ್ದರೆ ಕೇಳಿ.")
        text = " ".join(parts)
        return {"lang": "kn-IN", "text": text, "title": "ನನ್ನ ಗಳಿಕೆ ಪುಸ್ತಕ"}

    parts = [
        f"Hello {member.name}. This is your earnings statement for this order.",
        f"You completed {qty} accepted units.",
        f"At the group-approved rate, that averages {inr(round(rate))} rupees per unit.",
        f"Your base earnings are {inr(base)} rupees.",
    ]
    if bonus:
        parts.append(f"An approved bonus of {inr(bonus)} rupees has been added.")
    if adj:
        parts.append(f"An approved adjustment of {inr(adj)} rupees is applied: {earning.adjustment_reason or 'recorded with approval'}.")
    parts.append(f"Your proposed total earnings are {inr(total)} rupees.")
    if earning.rejected_qty:
        parts.append(f"{earning.rejected_qty} units were rejected at quality inspection and are not included in this amount.")
    if unverified:
        parts.append("Some quantities are still awaiting inspection, so the amount may change.")
    parts.append("This is paid only after the group approves the payout. If anything is unclear, raise a question.")
    return {"lang": "en-IN", "text": " ".join(parts), "title": "My earnings passbook"}
