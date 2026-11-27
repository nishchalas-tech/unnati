"""
Demo seed: one real-shaped SHG with three delivered orders, one live order in
production and one intake waiting for a quote.

Everything is created through the same services the API uses, so the seeded
numbers are internally consistent (accepted quantities add up to inspections,
earnings come from the earnings engine, and the reliability profile comes from
delivery records).
"""
from __future__ import annotations

from datetime import date, datetime, timedelta

from sqlalchemy.orm import Session

from .models import (
    AgentTrace,
    CostRecord,
    DeliveryRecord,
    Member,
    MemberAvailability,
    MemberEarning,
    MemberSkill,
    Order,
    OrderRequirement,
    PassbookQuery,
    PaymentTransaction,
    PayoutApproval,
    ProductionUpdate,
    QualityInspection,
    Quote,
    RateCard,
    RecoveryPlan,
    ReworkRecord,
    SHGGroup,
    Task,
    TaskAllocation,
)
from .security import hash_pin
from .services import costing, earnings
from .services.common import notify

SKILL_RATE = {"cutting": 6.0, "stitching": 18.0, "finishing": 5.0, "packing": 4.0, "food_prep": 7.0}

TEMPLATES = {
    "garments": [
        ("Fabric cutting", "cutting", 6.0, "ಬಟ್ಟೆ ಕತ್ತರಿಸುವುದು"),
        ("Stitching & assembly", "stitching", 18.0, "ಹೊಲಿಗೆ ಮತ್ತು ಜೋಡಣೆ"),
        ("Finishing, checking & packing", "finishing", 5.0, "ಫಿನಿಶಿಂಗ್ ಮತ್ತು ಪ್ಯಾಕಿಂಗ್"),
    ],
    "handicrafts": [
        ("Material preparation", "cutting", 8.0, "ವಸ್ತು ಸಿದ್ಧತೆ"),
        ("Assembly & craft work", "stitching", 16.0, "ತಯಾರಿ ಮತ್ತು ಕರಕುಶಲ ಕೆಲಸ"),
        ("Finishing & packing", "packing", 6.0, "ಫಿನಿಶಿಂಗ್ ಮತ್ತು ಪ್ಯಾಕಿಂಗ್"),
    ],
    "food": [
        ("Ingredient preparation", "food_prep", 7.0, "ಪದಾರ್ಥ ಸಿದ್ಧತೆ"),
        ("Portioning & sealing", "packing", 4.0, "ಪ್ಯಾಕಿಂಗ್ ಮತ್ತು ಸೀಲಿಂಗ್"),
        ("Labelling & finishing", "finishing", 3.0, "ಲೇಬಲಿಂಗ್ ಮತ್ತು ಫಿನಿಶಿಂಗ್"),
    ],
    "packaged": [
        ("Kit assembly", "packing", 5.0, "ಕಿಟ್ ಜೋಡಣೆ"),
        ("Labelling & sealing", "finishing", 3.0, "ಲೇಬಲಿಂಗ್"),
    ],
}

MEMBERS = [
    # name, name_kn, phone, role, capacity, accent, skills[(code, prof, upd)]
    ("Kavya Gowda", "ಕಾವ್ಯ ಗೌಡ", "9000000001", "leader", 15, "teal",
     [("finishing", 3, 15)]),
    ("Lakshmi Devi", "ಲಕ್ಷ್ಮಿ ದೇವಿ", "9000000002", "member", 45, "ochre",
     [("stitching", 5, 45), ("finishing", 3, 30)]),
    ("Sharadamma", "ಶಾರದಮ್ಮ", "9000000003", "member", 35, "indigo",
     [("stitching", 4, 35), ("packing", 3, 30), ("food_prep", 3, 30)]),
    ("Rukmini B", "ರುಕ್ಮಿಣಿ ಬಿ", "9000000004", "leader", 50, "terracotta",
     [("cutting", 5, 50), ("packing", 3, 35)]),
    ("Kempamma", "ಕೆಂಪಮ್ಮ", "9000000005", "member", 40, "sage",
     [("finishing", 4, 40), ("packing", 4, 38), ("food_prep", 4, 30)]),
    ("Nagarathna", "ನಾಗರತ್ನ", "9000000006", "member", 30, "plum",
     [("stitching", 3, 30), ("packing", 3, 28)]),
    ("Sunandamma", "ಸುನಂದಮ್ಮ", "9000000007", "member", 32, "teal",
     [("cutting", 4, 32), ("finishing", 3, 28)]),
    ("Bhagya", "ಭಾಗ್ಯ", "9000000008", "member", 38, "ochre",
     [("finishing", 5, 38), ("packing", 5, 36)]),
    ("Manjula", "ಮಂಜುಳ", "9000000009", "member", 42, "indigo",
     [("stitching", 4, 42), ("packing", 3, 30)]),
    ("Savithri", "ಸಾವಿತ್ರಿ", "9000000010", "member", 28, "terracotta",
     [("stitching", 3, 28), ("finishing", 2, 24), ("food_prep", 3, 24)]),
    ("Pushpa", "ಪುಷ್ಪ", "9000000011", "member", 34, "sage",
     [("finishing", 3, 34), ("packing", 5, 34), ("food_prep", 3, 24)]),
    ("Geetha", "ಗೀತಾ", "9000000012", "member", 30, "plum",
     [("cutting", 3, 30), ("packing", 3, 26), ("food_prep", 2, 24)]),
    ("Renuka", "ರೇಣುಕಾ", "9000000013", "member", 36, "teal",
     [("stitching", 4, 36), ("cutting", 2, 26)]),
    ("Yashodha", "ಯಶೋಧ", "9000000014", "member", 26, "ochre",
     [("finishing", 3, 26), ("packing", 3, 24)]),
    ("Vijayalakshmi", "ವಿಜಯಲಕ್ಷ್ಮಿ", "9000000015", "member", 40, "indigo",
     [("stitching", 5, 40), ("finishing", 3, 30)]),
]


def _member_ids(db: Session) -> dict[str, int]:
    return {m.name: m.id for m in db.query(Member).all()}


def _tasks(db: Session, order: Order, template: str, start: date) -> list[Task]:
    rows = TEMPLATES.get(template, TEMPLATES["garments"])
    out, prev = [], None
    for index, (name, skill, rate, name_kn) in enumerate(rows):
        task = Task(order_id=order.id, name=name, name_kn=name_kn, sequence=index + 1,
                    skill_code=skill, quantity=order.quantity, rate_per_unit=rate,
                    planned_start=start + timedelta(days=index * 2),
                    planned_end=order.deadline - timedelta(days=max(0, (len(rows) - index - 1))),
                    status="allocated", notes=None)
        if prev:
            task.depends_on_task_id = prev.id
        db.add(task)
        db.flush()
        prev = task
        out.append(task)
    return out


def _quote(db: Session, order: Order, actor_id: int, status: str, approved: bool = True) -> Quote:
    quote = Quote(order_id=order.id, version=1, margin_pct=12.0,
                  offered_price=order.offered_price, created_by=actor_id)
    db.add(quote)
    db.flush()
    lines = costing.zero_quote_lines(order, db)
    for index, line in enumerate(lines):
        if index < 3:
            line.status = "verified" if approved else "estimated"
            line.verified_by = actor_id if approved else None
        line.quote_id = quote.id
        db.add(line)
    db.flush()
    costing.recompute(db, quote, lines)
    quote.status = status
    if approved:
        quote.approved_by = actor_id
        quote.approved_at = datetime.utcnow() - timedelta(days=6)
    return quote


def _allocate(db: Session, order: Order, tasks: list[Task], ids: dict[str, int],
              split: dict[str, list[tuple[str, int]]], version: int = 1,
              status: str = "completed") -> list[TaskAllocation]:
    """split = {task name prefix: [(member name, qty), ...]}"""
    created = []
    for task in tasks:
        rows = next((v for k, v in split.items() if task.name.startswith(k)), [])
        for member_name, qty in rows:
            alloc = TaskAllocation(
                task_id=task.id, member_id=ids[member_name], order_id=order.id,
                quantity=qty, rate_per_unit=task.rate_per_unit, plan_version=version,
                status=status,
                expected_completion=(order.deadline - timedelta(days=2)))
            db.add(alloc)
            created.append(alloc)
    db.flush()
    return created


def _history_order(db: Session, group: SHGGroup, ids: dict[str, int], *, code: str,
                   title: str, category: str, qty: int, offer: float, buyer: str,
                   delivered_days_ago: int, late_days: int, reject_pct: float,
                   split: dict[str, list[tuple[str, int]]], reworks: int = 0,
                   partial_payment: bool = False) -> Order:
    today = date.today()
    deadline = today - timedelta(days=delivered_days_ago + late_days)
    order = Order(group_id=group.id, code=code, title=title, buyer_name=buyer,
                  buyer_phone="9988776655", product_category=category, quantity=qty,
                  unit="units", deadline=deadline, offered_price=offer,
                  channel="text", status="delivered", created_by=ids["Kavya Gowda"],
                  created_at=datetime.utcnow() - timedelta(days=delivered_days_ago + 14))
    db.add(order)
    db.flush()
    db.add(OrderRequirement(order_id=order.id, product_type=title, specs={"size": "standard"},
                            quality_requirements="Measurement and finish checks per buyer spec",
                            material_requirements="As per approved sample",
                            packaging="Bundles of 10", delivery_location=buyer,
                            confidence=1.0, confirmed_by=ids["Kavya Gowda"],
                            confirmed_at=order.created_at))
    tasks = _tasks(db, order, category, deadline - timedelta(days=10))
    _quote(db, order, ids["Kavya Gowda"], "accepted", approved=True)
    allocs = _allocate(db, order, tasks, ids, split, status="completed")

    # inspections + rework + accepted quantities
    accepted_total = rejected_total = 0
    rework_count = 0
    for index, alloc in enumerate(allocs):
        if alloc.quantity <= 0:
            continue
        rejected = int(round(alloc.quantity * reject_pct / 100))
        accepted = alloc.quantity - rejected
        accepted_total += accepted
        rejected_total += rejected
        db.add(ProductionUpdate(
            order_id=order.id, allocation_id=alloc.id, member_id=alloc.member_id,
            completed_qty=alloc.quantity, pending_qty=0, status="completed",
            expected_completion=deadline - timedelta(days=2),
            client_uuid=f"hist-{order.code}-{alloc.id}",
            device_ts=order.created_at + timedelta(days=9),
            created_at=order.created_at + timedelta(days=9)))
        insp = QualityInspection(
            order_id=order.id, batch_code=f"B{index + 1:02d}", stage="batch",
            task_id=alloc.task_id, allocation_id=alloc.id, member_id=alloc.member_id,
            inspected_qty=alloc.quantity, accepted_qty=accepted, rejected_qty=rejected,
            defect_type="measurement" if rejected else None,
            severity="major" if rejected > 8 else "minor",
            inspector="Kavya Gowda", status="rework" if rejected else "accepted",
            note=None, created_at=order.created_at + timedelta(days=8))
        db.add(insp)
        db.flush()
        if rejected and rework_count < reworks:
            rework_count += 1
            db.add(ReworkRecord(
                inspection_id=insp.id, order_id=order.id, member_id=alloc.member_id,
                quantity=rejected, reason="Measurement outside tolerance — re-stitched",
                status="closed", due_date=deadline - timedelta(days=1),
                cost_impact=round(rejected * alloc.rate_per_unit * 0.6, 2),
                deadline_impact_days=0, reinspected_qty=rejected,
                accepted_after=int(rejected * 0.85), closed_at=order.created_at + timedelta(days=10)))
            recovered = int(rejected * 0.85)

    earning_report = earnings.calculate(db, order)
    for row in earning_report["rows"]:
        earning = db.get(MemberEarning, row["id"])
        earning.status = "paid"
        db.add(PayoutApproval(order_id=order.id, earning_id=earning.id,
                              approver_id=ids["Kavya Gowda"], decision="approved",
                              comment="Checked against inspection records"))
        db.add(PayoutApproval(order_id=order.id, earning_id=earning.id,
                              approver_id=ids["Rukmini B"], decision="approved",
                              comment="Group review complete"))
        if partial_payment:
            db.add(PaymentTransaction(
                order_id=order.id, earning_id=earning.id,
                amount=earning.proposed_earnings, paid_amount=round(earning.proposed_earnings * 0.6, 2),
                mode="upi_sandbox", status="partial", reference=f"SBX{order.id}{earning.id}",
                failure_reason="Bank server timeout on second leg",
                paid_at=datetime.utcnow() - timedelta(days=delivered_days_ago)))
        else:
            db.add(PaymentTransaction(
                order_id=order.id, earning_id=earning.id, amount=earning.proposed_earnings,
                paid_amount=earning.proposed_earnings, mode="upi_sandbox", status="paid",
                reference=f"SBX{order.id}{earning.id}",
                paid_at=datetime.utcnow() - timedelta(days=delivered_days_ago)))

    # finished-goods acceptance comes from the last production stage only
    last_task = max(tasks, key=lambda t: t.sequence)
    final_inspections = (db.query(QualityInspection)
                         .filter(QualityInspection.order_id == order.id,
                                 QualityInspection.task_id == last_task.id).all())
    accepted_total = sum(i.accepted_qty for i in final_inspections)
    rejected_total = sum(i.rejected_qty for i in final_inspections)
    db.add(DeliveryRecord(
        order_id=order.id, delivered_qty=qty, accepted_qty=accepted_total,
        rejected_qty=max(0, qty - accepted_total),
        delivery_date=today - timedelta(days=delivered_days_ago), deadline=deadline,
        on_time=late_days == 0, buyer_confirmed=True,
        quality_outcome=("accepted — minor rework closed" if rework_count else "accepted without rework"),
        rework_count=rework_count, recorded_by=ids["Kavya Gowda"],
        notes=("Delivered and signed for by the buyer." if late_days == 0
               else f"Delivered {late_days} days late; buyer accepted with a written note.")))
    order.status = "delivered"
    return order



def _audit_history(db: Session, group: SHGGroup, ids: dict[str, int]) -> None:
    """A believable audit trail for the seeded orders.

    The seed writes rows directly, so without this the governance screen would
    open empty in a fresh demo. Each entry mirrors an action the running app
    would have written, in the order it would have happened.
    """
    from .models import AuditLog, MemberEarning, PaymentTransaction, Quote

    leader_id = ids["Kavya Gowda"]
    leader = db.get(Member, leader_id)
    orders = db.query(Order).order_by(Order.id.asc()).all()
    for order in orders:
        base = order.created_at or datetime.utcnow()
        quote = (db.query(Quote).filter(Quote.order_id == order.id)
                 .order_by(Quote.version.desc()).first())
        earnings = db.query(MemberEarning).filter(MemberEarning.order_id == order.id).all()
        payments = db.query(PaymentTransaction).filter(PaymentTransaction.order_id == order.id).all()
        timeline: list[tuple[int, int, str, str, int | None, dict]] = []
        step = 0

        def add(minutes: int, actor_id: int, action: str, entity: str,
                entity_id: int | None, detail: dict) -> None:
            nonlocal step
            step += 1
            timeline.append((minutes + step, actor_id, action, entity, entity_id, detail))

        add(5, leader_id, "order.created", "order", order.id,
            {"code": order.code, "buyer": order.buyer_name, "quantity": order.quantity,
             "channel": order.channel})
        add(18, leader_id, "order.requirements_confirmed", "order", order.id,
            {"missing_fields": 0})
        if quote:
            add(40, leader_id, "quote.generated", "quote", quote.id,
                {"version": quote.version, "total_cost": quote.total_cost,
                 "viable_price": quote.viable_price, "recommendation": quote.recommendation})
            add(60, leader_id, "cost_line.verified", "quote", quote.id,
                {"component": "materials", "amount": quote.materials})
            add(64, leader_id, "cost_line.verified", "quote", quote.id,
                {"component": "labour", "amount": quote.labour})
            add(95, leader_id, "quote.accepted", "quote", quote.id,
                {"version": quote.version, "offered_price": quote.offered_price,
                 "surplus": quote.surplus})
        if order.status != "intake":
            add(140, leader_id, "allocation.generated", "order", order.id,
                {"version": 1, "coverage": 100.0, "feasible": True})
            add(150, leader_id, "allocation.approved", "order", order.id,
                {"version": 1, "assignments": 15})
            add(300, ids.get("Vijayalakshmi", leader_id), "production.updated",
                "production_update", None,
                {"completed": 40, "status": "in_progress", "offline": False})
            add(420, ids.get("Lakshmi Devi", leader_id), "inspection.recorded",
                "order", order.id,
                {"batch": "B-118", "stage": "batch", "inspected": 90, "accepted": 84,
                 "rejected": 6, "defect": "stitch_quality"})
            add(430, leader_id, "rework.opened", "order", order.id,
                {"quantity": 6, "reason": "left sleeve seam reopened",
                 "cost_impact": 108})
            add(600, leader_id, "rework.closed", "order", order.id,
                {"accepted_after": 6, "reinspected": 6})
        if earnings:
            add(700, leader_id, "earnings.calculated", "order", order.id,
                {"members": len(earnings),
                 "proposed": round(sum(e.proposed_earnings or 0 for e in earnings), 2)})
            add(760, leader_id, "earnings.proposed", "order", order.id,
                {"members": len(earnings)})
            add(800, leader_id, "payout.approved", "order", order.id,
                {"approver": leader.name, "decision": "approved"})
            second = ids.get("Rukmini B", leader_id)
            second_member = db.get(Member, second)
            add(820, second, "payout.approved", "order", order.id,
                {"approver": second_member.name if second_member else "second approver",
                 "decision": "approved"})
            if payments:
                add(900, leader_id, "payout.executed", "order", order.id,
                    {"transactions": len(payments),
                     "paid": round(sum(p.paid_amount or 0 for p in payments), 2),
                     "mode": "sandbox"})
        if order.status == "delivered":
            add(1200, leader_id, "delivery.recorded", "order", order.id,
                {"delivered": order.quantity, "buyer_confirmed": True})
            add(1300, leader_id, "reliability.shared", "order", order.id,
                {"party": order.buyer_name, "scope": "delivery summary"})

        for minutes, actor_id, action, entity, entity_id, detail in timeline:
            db.add(AuditLog(
                group_id=group.id, order_id=order.id, actor_id=actor_id,
                actor_name=(db.get(Member, actor_id).name if db.get(Member, actor_id) else "system"),
                action=action, entity_type=entity, entity_id=entity_id, detail=detail,
                created_at=base + timedelta(minutes=minutes),
            ))

    db.add(AuditLog(
        group_id=group.id, actor_id=leader_id, actor_name=leader.name if leader else "leader",
        action="rate_card.approved", entity_type="rate_card", entity_id=None,
        detail={"skill": "stitching", "rate": 18.0, "version": 1},
        created_at=datetime.utcnow() - timedelta(days=90),
    ))
    db.add(AuditLog(
        group_id=group.id, actor_id=leader_id, actor_name=leader.name if leader else "leader",
        action="group.updated", entity_type="group", entity_id=group.id,
        detail={"default_margin_pct": 12.0, "payout_approvals_required": 2},
        created_at=datetime.utcnow() - timedelta(days=120),
    ))


def seed(db: Session) -> None:
    if db.query(SHGGroup).count():
        return

    today = date.today()
    group = SHGGroup(name="Ganga Mahila Okkuta", code="SHG-KA-0142", village="Bidadi",
                     district="Ramanagara", state="Karnataka", language="kn",
                     default_margin_pct=12.0, payout_approvals_required=2,
                     buyer_share_consent=True)
    db.add(group)
    db.flush()

    for name, name_kn, phone, role, capacity, accent, skills in MEMBERS:
        member = Member(group_id=group.id, name=name, name_kn=name_kn, phone=phone,
                        pin_hash=hash_pin("1234" if role == "leader" else "1111"),
                        role=role, capacity_per_day=capacity, accent=accent,
                        availability="unavailable" if name == "Vijayalakshmi" else
                                     ("partial" if name == "Nagarathna" else "available"),
                        joined_on=today - timedelta(days=400))
        db.add(member)
        db.flush()
        for code, prof, upd in skills:
            db.add(MemberSkill(member_id=member.id, skill_code=code, proficiency=prof,
                               units_per_day=upd, certified_on=today - timedelta(days=300)))
        for offset in range(0, 6):
            db.add(MemberAvailability(
                member_id=member.id, day=today + timedelta(days=offset),
                status="unavailable" if name == "Vijayalakshmi" else
                       ("partial" if name == "Nagarathna" else "available"),
                capacity_units=capacity))

    db.flush()
    ids = _member_ids(db)

    for skill, rate in SKILL_RATE.items():
        db.add(RateCard(group_id=group.id, skill_code=skill,
                        label=skill.replace("_", " ").title(), rate_per_unit=rate,
                        version=1, approved_on=today - timedelta(days=90),
                        approved_by=ids["Kavya Gowda"]))

    # ------------------------------------------------ history (reliability record)
    _history_order(db, group, ids, code="UNN-2026-009", title="Terracotta diyas — 1,200 units",
                   category="handicrafts", qty=1200, offer=96000,
                   buyer="Deepotsava Committee", delivered_days_ago=48, late_days=2,
                   reject_pct=4.2, reworks=2, partial_payment=True,
                   split={"Material": [("Rukmini B", 500), ("Sunandamma", 400), ("Geetha", 300)],
                          "Assembly": [("Lakshmi Devi", 380), ("Manjula", 320), ("Renuka", 280), ("Nagarathna", 220)],
                          "Finishing": [("Bhagya", 420), ("Kempamma", 380), ("Pushpa", 400)]})
    _history_order(db, group, ids, code="UNN-2026-010", title="Jute tote bags — 250 units",
                   category="handicrafts", qty=250, offer=42500,
                   buyer="GreenKart Retail", delivered_days_ago=21, late_days=0,
                   reject_pct=1.6, reworks=1,
                   split={"Material": [("Rukmini B", 120), ("Geetha", 130)],
                          "Assembly": [("Lakshmi Devi", 90), ("Manjula", 85), ("Sharadamma", 75)],
                          "Finishing": [("Bhagya", 100), ("Pushpa", 150)]})
    _history_order(db, group, ids, code="UNN-2026-011", title="Cotton petticoats — 600 units",
                   category="garments", qty=600, offer=92000,
                   buyer="Sri Lakshmi Textiles", delivered_days_ago=6, late_days=0,
                   reject_pct=2.0, reworks=1,
                   split={"Fabric": [("Rukmini B", 300), ("Sunandamma", 300)],
                          "Stitching": [("Lakshmi Devi", 200), ("Renuka", 150),
                                        ("Manjula", 150), ("Savithri", 100)],
                          "Finishing": [("Bhagya", 200), ("Kempamma", 200), ("Pushpa", 200)]})

    # ------------------------------------------------------------ live order (A)
    order = Order(group_id=group.id, code="UNN-2026-014",
                  title="School uniforms — 1,000 units",
                  buyer_name="Karnataka Mahila Uniform Supply", buyer_phone="9880011223",
                  product_category="garments", quantity=1000, unit="uniforms",
                  deadline=today + timedelta(days=9), offered_price=150000,
                  channel="voice", status="in_production", created_by=ids["Kavya Gowda"],
                  buyer_offer_notes="Buyer fixed at ₹150 per uniform, delivery to BEO office Kolar.",
                  created_at=datetime.utcnow() - timedelta(days=4))
    db.add(order)
    db.flush()
    db.add(OrderRequirement(
        order_id=order.id, product_type="School uniforms (shirts)",
        specs={"size": "26 to 34", "colour": "navy blue", "fabric": "cotton 120 GSM",
               "packing": "10 pieces per bundle"},
        quality_requirements="Measurement check, seam strength, no loose threads, colour fastness",
        material_requirements="Cotton 120 GSM, navy blue dye lot 4",
        packaging="10 pieces per bundle, poly bag", delivery_location="BEO office, Kolar",
        extracted_from="voice", confidence=0.75,
        missing_fields=["inspection_standard"],
        confirmed_by=ids["Kavya Gowda"], confirmed_at=order.created_at))
    tasks = _tasks(db, order, "garments", today - timedelta(days=3))
    quote = _quote(db, order, ids["Kavya Gowda"], "accepted", approved=True)
    quote.offered_price = 150000
    quote.notes = ("Buyer originally offered ₹1,42,000. Leader negotiated to ₹1,50,000 and "
                   "accepted with the margin shortfall recorded.")
    costing.recompute(db, quote)
    quote.status = "accepted"
    db.flush()

    split = {
        "Fabric": [("Rukmini B", 320), ("Sunandamma", 230), ("Geetha", 230), ("Renuka", 220)],
        "Stitching": [("Lakshmi Devi", 180), ("Manjula", 160), ("Sharadamma", 150),
                      ("Renuka", 140), ("Vijayalakshmi", 200), ("Nagarathna", 170)],
        "Finishing": [("Bhagya", 250), ("Kempamma", 230), ("Pushpa", 220), ("Yashodha", 180),
                      ("Savithri", 120)],
    }
    allocs = _allocate(db, order, tasks, ids, split, status="approved")
    for alloc in allocs:
        alloc.expected_completion = today + timedelta(days=5)

    # progress reported by members (some ahead, some behind)
    progress_seed = {
        "Rukmini B": 320, "Sunandamma": 230, "Geetha": 180, "Renuka": 220,
        "Lakshmi Devi": 180, "Manjula": 96, "Sharadamma": 150, "Nagarathna": 40,
        "Vijayalakshmi": 55, "Bhagya": 0, "Kempamma": 0, "Pushpa": 0,
        "Yashodha": 0, "Savithri": 0,
    }
    by_member = {}
    for alloc in allocs:
        member_name = next(n for n, i in ids.items() if i == alloc.member_id)
        done = progress_seed.get(member_name, 0)
        done = min(done, alloc.quantity)
        by_member[alloc.id] = done
        if done or alloc.quantity:
            db.add(ProductionUpdate(
                order_id=order.id, allocation_id=alloc.id, member_id=alloc.member_id,
                completed_qty=done, pending_qty=alloc.quantity - done,
                status="completed" if done >= alloc.quantity else "in_progress",
                expected_completion=today + timedelta(days=3),
                exception_type="unavailable" if member_name == "Vijayalakshmi" else None,
                exception_note=("Has to travel for her daughter's admission; cannot work for "
                                "the next 4 days." if member_name == "Vijayalakshmi" else None),
                client_uuid=f"seed-{alloc.id}",
                device_ts=datetime.utcnow() - timedelta(hours=6)))
    db.flush()

    # quality: batch A with open rework, batch B accepted
    insp_a = QualityInspection(
        order_id=order.id, batch_code="B-118", stage="batch", task_id=tasks[1].id,
        allocation_id=allocs[5].id if len(allocs) > 5 else None,
        member_id=ids["Lakshmi Devi"], inspected_qty=90, accepted_qty=84, rejected_qty=6,
        defect_type="stitch_quality", severity="major",
        checklist=[{"item": "Seam strength", "result": "fail", "note": "6 pieces reopened"},
                   {"item": "Measurement tolerance", "result": "pass"},
                   {"item": "Loose threads", "result": "pass"}],
        inspector="Kavya Gowda", status="rework",
        note="6 pieces need re-stitching on the left sleeve seam.",
        created_at=datetime.utcnow() - timedelta(days=2))
    db.add(insp_a)
    db.flush()
    db.add(ReworkRecord(inspection_id=insp_a.id, order_id=order.id, member_id=ids["Lakshmi Devi"],
                        quantity=6, reason="Left sleeve seam reopened — re-stitch and recheck",
                        status="open", due_date=today + timedelta(days=2),
                        cost_impact=108.0, deadline_impact_days=0))

    insp_b = QualityInspection(
        order_id=order.id, batch_code="B-119", stage="mid", task_id=tasks[0].id,
        allocation_id=allocs[0].id, member_id=ids["Rukmini B"],
        inspected_qty=120, accepted_qty=118, rejected_qty=2, defect_type="fabric_shade",
        severity="minor",
        checklist=[{"item": "Shade consistency", "result": "pass"},
                   {"item": "Cut dimensions", "result": "pass"}],
        inspector="Rukmini B", status="accepted",
        note="2 pieces from a different dye lot set aside.",
        created_at=datetime.utcnow() - timedelta(days=1))
    db.add(insp_b)

    # agent trace for the intake + quote + allocation work already done
    traces = [
        ("Order & Quote Agent", 1, "Voice note captured", "Leader recorded the buyer's call in Kannada (0:48).", "speech_stt"),
        ("Order & Quote Agent", 2, "Requirements extracted", "Quantity 1,000, deadline 12 days, offer ₹2,00,000 detected; size, colour and packing captured as specs.", "extraction"),
        ("Order & Quote Agent", 3, "Gaps flagged", "Inspection standard was missing and was confirmed by the leader.", "validation"),
        ("Order & Quote Agent", 4, "Cost sheet prepared", "Six cost lines created from the rate card and category benchmarks.", "costing"),
        ("Order & Quote Agent", 5, "Viability warning raised", "Offer covered costs but sat ₹13,400 below the group-approved 12% margin.", "costing"),
        ("Allocation Agent", 1, "Member profiles loaded", "15 profiles, skills, capacity and committed workload retrieved.", "database"),
        ("Allocation Agent", 2, "Constraints checked", "Skill eligibility, availability and deadline windows applied.", "rules"),
        ("Allocation Agent", 3, "Plan generated", "Three tasks split across 14 members by capacity share.", "allocation_service"),
        ("Allocation Agent", 4, "Assignments explained", "A written reason stored for every assignment.", "allocation_service"),
        ("Production Agent", 1, "Progress compared to plan", "Reported quantities imported from member devices.", "database"),
        ("Production Agent", 2, "Exception detected", "Vijayalakshmi reported unavailability for 4 days with 145 units open.", "risk"),
        ("Production Agent", 3, "Recovery options prepared", "Awaiting leader decision — no plan has been changed yet.", "recovery"),
    ]
    for agent, step, title, detail, tool in traces:
        db.add(AgentTrace(order_id=order.id, agent=agent, step=step, title=title,
                          detail=detail, tool=tool,
                          status="waiting" if title.startswith("Recovery") else "done",
                          created_at=datetime.utcnow() - timedelta(days=4) + timedelta(hours=step)))

    # ------------------------------------------------------- intake order (B)
    intake = Order(group_id=group.id, code="UNN-2026-015",
                   title="Millet snack packets — 400 packets",
                   buyer_name="Sanjeevini Stores", buyer_phone="9741122334",
                   product_category="food", quantity=400, unit="packets",
                   deadline=today + timedelta(days=7), offered_price=14000,
                   channel="voice", status="intake", created_by=ids["Kavya Gowda"],
                   buyer_offer_notes="Buyer wants 100g packets, shelf life 45 days, ₹35 per packet.",
                   created_at=datetime.utcnow() - timedelta(hours=9))
    db.add(intake)
    db.flush()
    db.add(OrderRequirement(
        order_id=intake.id, product_type="Millet snack packets (100 g)",
        specs={"weight": "100 g", "shelf_life": "45 days", "packing": "printed pouch"},
        quality_requirements="Weight check, seal integrity, batch labelling, FSSAI number on label",
        material_requirements="Millet, jaggery, printed pouches",
        packaging="Printed pouch, 24 per carton", delivery_location="Sanjeevini Stores, Bengaluru",
        extracted_from="voice", confidence=0.75, missing_fields=["offered_price_confirmed"],
        confirmed_by=None))
    intake_tasks = _tasks(db, intake, "food", today)
    for task in intake_tasks:
        task.status = "pending"
    db.add(AgentTrace(order_id=intake.id, agent="Order & Quote Agent", step=1,
                      title="Voice note captured",
                      detail="Leader recorded the buyer's requirement in Kannada (0:32).",
                      tool="speech_stt", status="done"))
    db.add(AgentTrace(order_id=intake.id, agent="Order & Quote Agent", step=2,
                      title="Requirements extracted",
                      detail="400 packets, ₹35 per packet, 7-day deadline, FSSAI labelling noted.",
                      tool="extraction", status="done"))

    # ----------------------------------------------------------- notifications
    notify(db, ids["Kavya Gowda"], "Recovery needed on UNN-2026-014",
           "Vijayalakshmi is unavailable for 4 days with 145 stitched units open. "
           "Feasible options are ready for your approval.", "approval", order.id,
           f"/app/orders/{order.id}")
    notify(db, ids["Kavya Gowda"], "New order waiting for a quote",
           "Millet snack packets from Sanjeevini Stores — costing has not been run yet.",
           "info", intake.id, f"/app/orders/{intake.id}")
    notify(db, ids["Kavya Gowda"], "Rework open on batch B-118",
           "6 pieces need re-stitching before the finishing stage closes.", "alert", order.id,
           f"/app/orders/{order.id}")
    notify(db, ids["Lakshmi Devi"], "6 pieces need rework",
           "Batch B-118: left sleeve seam reopened. Re-stitch by " +
           (today + timedelta(days=2)).strftime("%d %b") + ".", "alert", order.id,
           "/me")
    notify(db, ids["Vijayalakshmi"], "Your unavailability is recorded",
           "The leader will confirm a recovery plan. No penalty is applied.", "info",
           order.id, "/me")
    notify(db, ids["Bhagya"], "Finishing work waiting",
           "Your finishing allocation for UNN-2026-014 can start once stitching batches arrive.",
           "info", order.id, "/me")

    _audit_history(db, group, ids)

    db.commit()
