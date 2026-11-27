"""
UNNATI — data model.

The schema mirrors the 20 core entities defined in the project master document
(SHG group and members -> order and cost -> production -> quality ->
earnings and payment -> outcomes and accountability) plus a small number of
supporting tables (notifications, agent traces, recovery plans, challenges,
sync events, rate cards) that the operational workflow needs.

Design rule from the blueprint: version history is preserved. An approved
allocation plan, quote or payout is never silently overwritten - a new version
row is appended and the old one stays auditable.
"""
from datetime import datetime, date

from sqlalchemy import (
    Boolean,
    Column,
    Date,
    DateTime,
    Float,
    ForeignKey,
    Integer,
    JSON,
    String,
    Text,
    UniqueConstraint,
)
from sqlalchemy.orm import declarative_base, relationship

Base = declarative_base()


def now():
    return datetime.utcnow()


# ---------------------------------------------------------------- foundation
class SHGGroup(Base):
    __tablename__ = "shg_groups"
    id = Column(Integer, primary_key=True)
    name = Column(String, nullable=False)
    code = Column(String, unique=True, nullable=False)
    village = Column(String)
    district = Column(String)
    state = Column(String)
    language = Column(String, default="kn")          # Kannada-first MVP
    currency = Column(String, default="INR")
    default_margin_pct = Column(Float, default=12.0)
    payout_approvals_required = Column(Integer, default=2)
    buyer_share_consent = Column(Boolean, default=False)
    created_at = Column(DateTime, default=now)

    members = relationship("Member", back_populates="group")


class Member(Base):
    __tablename__ = "members"
    id = Column(Integer, primary_key=True)
    group_id = Column(Integer, ForeignKey("shg_groups.id"), nullable=False)
    name = Column(String, nullable=False)
    name_kn = Column(String)
    phone = Column(String, unique=True, nullable=False)
    pin_hash = Column(String, nullable=False)
    role = Column(String, default="member")          # leader | member | facilitator
    capacity_per_day = Column(Integer, default=40)   # units she can produce in a day
    availability = Column(String, default="available")  # available | partial | unavailable
    joined_on = Column(Date, default=date.today)
    is_active = Column(Boolean, default=True)
    accent = Column(String, default="teal")
    share_consent = Column(Boolean, default=True)
    created_at = Column(DateTime, default=now)

    group = relationship("SHGGroup", back_populates="members")
    skills = relationship("MemberSkill", back_populates="member", cascade="all, delete-orphan")


class MemberSkill(Base):
    __tablename__ = "member_skills"
    id = Column(Integer, primary_key=True)
    member_id = Column(Integer, ForeignKey("members.id"), nullable=False)
    skill_code = Column(String, nullable=False)      # stitching | cutting | finishing ...
    proficiency = Column(Integer, default=3)         # 1..5
    units_per_day = Column(Integer, default=40)
    certified_on = Column(Date)
    member = relationship("Member", back_populates="skills")


class MemberAvailability(Base):
    __tablename__ = "member_availability"
    id = Column(Integer, primary_key=True)
    member_id = Column(Integer, ForeignKey("members.id"), nullable=False)
    day = Column(Date, nullable=False)
    status = Column(String, default="available")     # available | partial | unavailable
    capacity_units = Column(Integer, default=40)
    note = Column(String)


# --------------------------------------------------------------- order + cost
class Order(Base):
    __tablename__ = "orders"
    id = Column(Integer, primary_key=True)
    group_id = Column(Integer, ForeignKey("shg_groups.id"), nullable=False)
    code = Column(String, unique=True, nullable=False)
    buyer_name = Column(String)
    buyer_phone = Column(String)
    title = Column(String)
    product_category = Column(String)                # garments | food | handicrafts | packaged
    quantity = Column(Integer, default=0)
    unit = Column(String, default="units")
    deadline = Column(Date)
    offered_price = Column(Float, default=0)
    channel = Column(String, default="text")         # voice | text | document | assisted
    status = Column(String, default="intake")
    # intake -> quoted -> accepted -> allocated -> in_production -> quality
    # -> earnings -> payout_approved -> paid -> delivered | cancelled
    buyer_offer_notes = Column(Text)
    created_by = Column(Integer, ForeignKey("members.id"))
    created_at = Column(DateTime, default=now)
    updated_at = Column(DateTime, default=now, onupdate=now)

    group = relationship("SHGGroup")
    requirements = relationship("OrderRequirement", back_populates="order",
                                cascade="all, delete-orphan")
    quotes = relationship("Quote", back_populates="order", cascade="all, delete-orphan")
    tasks = relationship("Task", back_populates="order", cascade="all, delete-orphan")


class OrderRequirement(Base):
    __tablename__ = "order_requirements"
    id = Column(Integer, primary_key=True)
    order_id = Column(Integer, ForeignKey("orders.id"), nullable=False)
    product_type = Column(String)
    specs = Column(JSON, default=dict)               # structured specification
    quality_requirements = Column(Text)
    material_requirements = Column(Text)
    packaging = Column(String)
    delivery_location = Column(String)
    extracted_from = Column(String, default="text")
    confidence = Column(Float, default=1.0)
    missing_fields = Column(JSON, default=list)
    confirmed_by = Column(Integer, ForeignKey("members.id"))
    confirmed_at = Column(DateTime)
    order = relationship("Order", back_populates="requirements")


class Quote(Base):
    __tablename__ = "quotes"
    id = Column(Integer, primary_key=True)
    order_id = Column(Integer, ForeignKey("orders.id"), nullable=False)
    version = Column(Integer, default=1)
    status = Column(String, default="draft")         # draft|recommended|accepted|revised|declined
    materials = Column(Float, default=0)
    labour = Column(Float, default=0)
    packaging = Column(Float, default=0)
    transport = Column(Float, default=0)
    overhead = Column(Float, default=0)
    contingency = Column(Float, default=0)
    margin_pct = Column(Float, default=12.0)
    total_cost = Column(Float, default=0)
    viable_price = Column(Float, default=0)
    offered_price = Column(Float, default=0)
    surplus = Column(Float, default=0)
    effective_margin_pct = Column(Float, default=0)
    recommendation = Column(String)                  # viable | thin | unviable
    warning = Column(Text)
    rationale = Column(JSON, default=list)
    notes = Column(Text)
    created_by = Column(Integer, ForeignKey("members.id"))
    approved_by = Column(Integer, ForeignKey("members.id"))
    approved_at = Column(DateTime)
    created_at = Column(DateTime, default=now)
    order = relationship("Order", back_populates="quotes")


class CostRecord(Base):
    __tablename__ = "cost_records"
    id = Column(Integer, primary_key=True)
    order_id = Column(Integer, ForeignKey("orders.id"), nullable=False)
    quote_id = Column(Integer, ForeignKey("quotes.id"))
    component = Column(String, nullable=False)       # materials|labour|...
    label = Column(String)
    amount = Column(Float, default=0)
    status = Column(String, default="estimated")     # estimated|entered|verified|approved
    source = Column(String)
    verified_by = Column(Integer, ForeignKey("members.id"))
    updated_at = Column(DateTime, default=now, onupdate=now)


class RateCard(Base):
    __tablename__ = "rate_cards"
    id = Column(Integer, primary_key=True)
    group_id = Column(Integer, ForeignKey("shg_groups.id"), nullable=False)
    skill_code = Column(String, nullable=False)
    label = Column(String)
    rate_per_unit = Column(Float, nullable=False)
    version = Column(Integer, default=1)
    approved_on = Column(Date, default=date.today)
    approved_by = Column(Integer, ForeignKey("members.id"))


# ----------------------------------------------------------------- production
class Task(Base):
    __tablename__ = "tasks"
    id = Column(Integer, primary_key=True)
    order_id = Column(Integer, ForeignKey("orders.id"), nullable=False)
    name = Column(String, nullable=False)
    name_kn = Column(String)
    sequence = Column(Integer, default=1)
    skill_code = Column(String)
    quantity = Column(Integer, default=0)
    rate_per_unit = Column(Float, default=0)
    depends_on_task_id = Column(Integer, ForeignKey("tasks.id"))
    planned_start = Column(Date)
    planned_end = Column(Date)
    status = Column(String, default="pending")       # pending|allocated|in_progress|completed
    notes = Column(Text)
    order = relationship("Order", back_populates="tasks")


class TaskAllocation(Base):
    __tablename__ = "task_allocations"
    id = Column(Integer, primary_key=True)
    task_id = Column(Integer, ForeignKey("tasks.id"), nullable=False)
    member_id = Column(Integer, ForeignKey("members.id"), nullable=False)
    order_id = Column(Integer, ForeignKey("orders.id"), nullable=False)
    quantity = Column(Integer, default=0)
    rate_per_unit = Column(Float, default=0)
    expected_completion = Column(Date)
    plan_version = Column(Integer, default=1)
    status = Column(String, default="proposed")      # proposed|approved|completed|reassigned
    created_at = Column(DateTime, default=now)


class AllocationExplanation(Base):
    __tablename__ = "allocation_explanations"
    id = Column(Integer, primary_key=True)
    allocation_id = Column(Integer, ForeignKey("task_allocations.id"), nullable=False)
    member_id = Column(Integer, nullable=False)
    reasons = Column(JSON, default=list)
    factors = Column(JSON, default=dict)
    fairness_note = Column(String)
    alternatives = Column(JSON, default=list)
    created_at = Column(DateTime, default=now)


class ProductionUpdate(Base):
    __tablename__ = "production_updates"
    id = Column(Integer, primary_key=True)
    order_id = Column(Integer, ForeignKey("orders.id"), nullable=False)
    allocation_id = Column(Integer, ForeignKey("task_allocations.id"))
    member_id = Column(Integer, ForeignKey("members.id"), nullable=False)
    completed_qty = Column(Integer, default=0)
    pending_qty = Column(Integer, default=0)
    status = Column(String, default="in_progress")   # in_progress|paused|blocked|completed
    expected_completion = Column(Date)
    exception_type = Column(String)                  # unavailable|material_shortage|difficulty|delay
    exception_note = Column(Text)
    client_uuid = Column(String, unique=True)        # idempotency for offline sync
    device_ts = Column(DateTime)
    synced_at = Column(DateTime, default=now)
    conflicts_with = Column(Integer)
    resolved = Column(Boolean, default=False)
    created_at = Column(DateTime, default=now)


class SyncEvent(Base):
    __tablename__ = "sync_events"
    id = Column(Integer, primary_key=True)
    member_id = Column(Integer, ForeignKey("members.id"))
    client_uuid = Column(String, index=True)         # log, may repeat across retries
    outcome = Column(String)                         # accepted|duplicate|conflict
    detail = Column(JSON, default=dict)
    created_at = Column(DateTime, default=now)


class RecoveryPlan(Base):
    __tablename__ = "recovery_plans"
    id = Column(Integer, primary_key=True)
    order_id = Column(Integer, ForeignKey("orders.id"), nullable=False)
    update_id = Column(Integer, ForeignKey("production_updates.id"))
    trigger = Column(String)
    version = Column(Integer, default=1)
    options = Column(JSON, default=list)
    chosen_option_id = Column(String)
    status = Column(String, default="proposed")      # proposed|approved|rejected|superseded
    impact = Column(JSON, default=dict)
    approved_by = Column(Integer, ForeignKey("members.id"))
    approved_at = Column(DateTime)
    note = Column(Text)
    created_at = Column(DateTime, default=now)


class AgentTrace(Base):
    __tablename__ = "agent_traces"
    id = Column(Integer, primary_key=True)
    order_id = Column(Integer, ForeignKey("orders.id"))
    agent = Column(String)
    step = Column(Integer, default=1)
    title = Column(String)
    detail = Column(Text)
    tool = Column(String)
    status = Column(String, default="done")          # done|waiting|info
    run_id = Column(String)
    created_at = Column(DateTime, default=now)


# -------------------------------------------------------------------- quality
class QualityInspection(Base):
    __tablename__ = "quality_inspections"
    id = Column(Integer, primary_key=True)
    order_id = Column(Integer, ForeignKey("orders.id"), nullable=False)
    batch_code = Column(String, nullable=False)
    stage = Column(String, default="batch")          # material|mid|batch|final
    task_id = Column(Integer, ForeignKey("tasks.id"))
    allocation_id = Column(Integer, ForeignKey("task_allocations.id"))
    member_id = Column(Integer, ForeignKey("members.id"))
    inspected_qty = Column(Integer, default=0)
    accepted_qty = Column(Integer, default=0)
    rejected_qty = Column(Integer, default=0)
    defect_type = Column(String)
    severity = Column(String, default="minor")       # minor|major|critical
    checklist = Column(JSON, default=list)
    inspector = Column(String)
    status = Column(String, default="recorded")      # recorded|rework|accepted|rejected
    note = Column(Text)
    created_at = Column(DateTime, default=now)


class ReworkRecord(Base):
    __tablename__ = "rework_records"
    id = Column(Integer, primary_key=True)
    inspection_id = Column(Integer, ForeignKey("quality_inspections.id"), nullable=False)
    order_id = Column(Integer, ForeignKey("orders.id"), nullable=False)
    member_id = Column(Integer, ForeignKey("members.id"))
    quantity = Column(Integer, default=0)
    reason = Column(String)
    status = Column(String, default="open")          # open|in_progress|completed|closed
    due_date = Column(Date)
    cost_impact = Column(Float, default=0)
    deadline_impact_days = Column(Integer, default=0)
    reinspected_qty = Column(Integer, default=0)
    accepted_after = Column(Integer, default=0)
    closed_at = Column(DateTime)
    created_at = Column(DateTime, default=now)


class MaterialTransaction(Base):
    __tablename__ = "material_transactions"
    id = Column(Integer, primary_key=True)
    order_id = Column(Integer, ForeignKey("orders.id"), nullable=False)
    item = Column(String)
    quantity = Column(Float, default=0)
    unit = Column(String, default="unit")
    rate = Column(Float, default=0)
    amount = Column(Float, default=0)
    kind = Column(String, default="issue")           # purchase|issue|return|wastage
    day = Column(Date, default=date.today)
    recorded_by = Column(Integer, ForeignKey("members.id"))


# --------------------------------------------------------- earnings + payment
class MemberEarning(Base):
    __tablename__ = "member_earnings"
    id = Column(Integer, primary_key=True)
    order_id = Column(Integer, ForeignKey("orders.id"), nullable=False)
    member_id = Column(Integer, ForeignKey("members.id"), nullable=False)
    accepted_qty = Column(Integer, default=0)
    rejected_qty = Column(Integer, default=0)
    rate = Column(Float, default=0)
    base_earnings = Column(Float, default=0)
    bonus = Column(Float, default=0)
    adjustment = Column(Float, default=0)
    adjustment_reason = Column(String)
    proposed_earnings = Column(Float, default=0)
    status = Column(String, default="calculated")
    # calculated|proposed|approved|paid|failed|partial
    version = Column(Integer, default=1)
    lines = Column(JSON, default=list)
    calculated_at = Column(DateTime, default=now)


class PayoutApproval(Base):
    __tablename__ = "payout_approvals"
    id = Column(Integer, primary_key=True)
    order_id = Column(Integer, ForeignKey("orders.id"), nullable=False)
    earning_id = Column(Integer, ForeignKey("member_earnings.id"))
    approver_id = Column(Integer, ForeignKey("members.id"), nullable=False)
    decision = Column(String, default="approved")    # approved|held|rejected
    comment = Column(String)
    created_at = Column(DateTime, default=now)


class PaymentTransaction(Base):
    __tablename__ = "payment_transactions"
    id = Column(Integer, primary_key=True)
    order_id = Column(Integer, ForeignKey("orders.id"), nullable=False)
    earning_id = Column(Integer, ForeignKey("member_earnings.id"), nullable=False)
    amount = Column(Float, default=0)
    mode = Column(String, default="upi_sandbox")
    status = Column(String, default="paid")          # paid|failed|partial
    reference = Column(String)
    failure_reason = Column(String)
    paid_amount = Column(Float, default=0)
    sandbox = Column(Boolean, default=True)
    paid_at = Column(DateTime, default=now)


class DeliveryRecord(Base):
    __tablename__ = "delivery_records"
    id = Column(Integer, primary_key=True)
    order_id = Column(Integer, ForeignKey("orders.id"), nullable=False, unique=True)
    delivered_qty = Column(Integer, default=0)
    accepted_qty = Column(Integer, default=0)
    rejected_qty = Column(Integer, default=0)
    delivery_date = Column(Date)
    deadline = Column(Date)
    on_time = Column(Boolean, default=True)
    buyer_confirmed = Column(Boolean, default=False)
    quality_outcome = Column(String)
    rework_count = Column(Integer, default=0)
    notes = Column(Text)
    share_token = Column(String, unique=True)
    shared_with = Column(JSON, default=list)          # [{party, date, scope}]
    recorded_by = Column(Integer, ForeignKey("members.id"))
    created_at = Column(DateTime, default=now)


# ------------------------------------------- accountability + collaboration
class AuditLog(Base):
    __tablename__ = "audit_logs"
    id = Column(Integer, primary_key=True)
    group_id = Column(Integer, ForeignKey("shg_groups.id"))
    order_id = Column(Integer, ForeignKey("orders.id"))
    actor_id = Column(Integer, ForeignKey("members.id"))
    actor_name = Column(String)
    action = Column(String, nullable=False)
    entity_type = Column(String)
    entity_id = Column(Integer)
    detail = Column(JSON, default=dict)
    created_at = Column(DateTime, default=now)


class Notification(Base):
    __tablename__ = "notifications"
    id = Column(Integer, primary_key=True)
    member_id = Column(Integer, ForeignKey("members.id"), nullable=False)
    title = Column(String, nullable=False)
    body = Column(Text)
    kind = Column(String, default="info")             # info|approval|alert|success
    order_id = Column(Integer, ForeignKey("orders.id"))
    link = Column(String)
    is_read = Column(Boolean, default=False)
    created_at = Column(DateTime, default=now)


class Challenge(Base):
    __tablename__ = "challenges"
    id = Column(Integer, primary_key=True)
    kind = Column(String, default="allocation")       # allocation|earning|quantity
    target_id = Column(Integer, nullable=False)
    order_id = Column(Integer, ForeignKey("orders.id"))
    member_id = Column(Integer, ForeignKey("members.id"), nullable=False)
    reason = Column(Text)
    status = Column(String, default="open")           # open|answered|accepted|rejected
    response = Column(Text)
    responded_by = Column(Integer, ForeignKey("members.id"))
    created_at = Column(DateTime, default=now)
    responded_at = Column(DateTime)


class PassbookQuery(Base):
    __tablename__ = "passbook_queries"
    id = Column(Integer, primary_key=True)
    earning_id = Column(Integer, ForeignKey("member_earnings.id"), nullable=False)
    member_id = Column(Integer, ForeignKey("members.id"), nullable=False)
    topic = Column(String)                            # quantity|rate|bonus|adjustment|other
    message = Column(Text)
    status = Column(String, default="open")           # open|answered
    reply = Column(Text)
    created_at = Column(DateTime, default=now)
    replied_at = Column(DateTime)
