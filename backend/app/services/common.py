"""Cross-cutting helpers: audit log, notifications, agent trace."""
from __future__ import annotations

from typing import Any

from sqlalchemy.orm import Session

from ..models import AgentTrace, AuditLog, Member, Notification


def audit(db: Session, actor: Member | None, action: str, entity_type: str | None = None,
          entity_id: int | None = None, order_id: int | None = None,
          group_id: int | None = None, detail: dict[str, Any] | None = None):
    db.add(AuditLog(
        group_id=group_id or (actor.group_id if actor else None),
        order_id=order_id, actor_id=actor.id if actor else None,
        actor_name=actor.name if actor else "system",
        action=action, entity_type=entity_type, entity_id=entity_id,
        detail=detail or {}))


def notify(db: Session, member_id: int | None, title: str, body: str = "", kind: str = "info",
           order_id: int | None = None, link: str | None = None):
    if not member_id:
        return
    db.add(Notification(member_id=member_id, title=title, body=body, kind=kind,
                        order_id=order_id, link=link))


def notify_leaders(db: Session, group_id: int, title: str, body: str = "", kind: str = "approval",
                   order_id: int | None = None, link: str | None = None):
    leaders = db.query(Member).filter(Member.group_id == group_id,
                                      Member.role.in_(("leader", "facilitator"))).all()
    for leader in leaders:
        notify(db, leader.id, title, body, kind, order_id, link)


def trace(db: Session, order_id: int, agent: str, step: int, title: str, detail: str = "",
          tool: str | None = None, status: str = "done", run_id: str | None = None):
    db.add(AgentTrace(order_id=order_id, agent=agent, step=step, title=title,
                      detail=detail, tool=tool, status=status, run_id=run_id))


def money(value) -> float:
    try:
        return round(float(value or 0), 2)
    except (TypeError, ValueError):
        return 0.0
