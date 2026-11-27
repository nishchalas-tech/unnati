from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy.orm import Session

from ..database import get_db
from ..models import Member
from ..security import create_token, current_member, hash_pin, verify_pin

router = APIRouter(prefix="/api/auth", tags=["auth"])


class LoginIn(BaseModel):
    phone: str
    pin: str


class PinIn(BaseModel):
    current_pin: str
    new_pin: str


@router.post("/login")
def login(body: LoginIn, db: Session = Depends(get_db)):
    member = db.query(Member).filter(Member.phone == body.phone.strip()).first()
    if not member or not verify_pin(body.pin, member.pin_hash):
        raise HTTPException(401, "Phone number or PIN is incorrect")
    if not member.is_active:
        raise HTTPException(403, "This account is inactive")
    return {
        "token": create_token(member),
        "member": {
            "id": member.id, "name": member.name, "name_kn": member.name_kn,
            "role": member.role, "phone": member.phone, "accent": member.accent,
            "group_id": member.group_id,
        },
    }


@router.get("/me")
def me(member: Member = Depends(current_member), db: Session = Depends(get_db)):
    from ..models import SHGGroup

    group = db.get(SHGGroup, member.group_id)
    return {
        "id": member.id, "name": member.name, "name_kn": member.name_kn,
        "role": member.role, "phone": member.phone, "accent": member.accent,
        "capacity_per_day": member.capacity_per_day, "availability": member.availability,
        "group": {"id": group.id, "name": group.name, "code": group.code,
                  "language": group.language, "district": group.district,
                  "payout_approvals_required": group.payout_approvals_required}
        if group else None,
    }


@router.post("/pin")
def change_pin(body: PinIn, member: Member = Depends(current_member),
               db: Session = Depends(get_db)):
    if not verify_pin(body.current_pin, member.pin_hash):
        raise HTTPException(400, "Current PIN is incorrect")
    if len(body.new_pin) < 4:
        raise HTTPException(400, "PIN must be at least 4 digits")
    member.pin_hash = hash_pin(body.new_pin)
    db.commit()
    return {"ok": True}
