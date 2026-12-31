"""Default document builders matching the existing GymGuard React frontend types."""

from __future__ import annotations

import uuid
from app.utils.date_utils import add_days, now_iso, today_iso
from app.utils.validators import plan_duration_days


def make_id(prefix: str) -> str:
    return f"{prefix}-{uuid.uuid4().hex[:8]}"


def default_settings() -> dict:
    return {
        "gymName": "GymGuard Fitness",
        "branchLocation": "Main Branch",
        "contactEmail": "admin@gymguard.local",
        "contactPhone": "",
        "openingHours": "05:30 – 22:00",
        "gracePeriodDays": 14,
        "expiryWarningDays": 7,
        "inactivityThresholdDays": 7,
        "minimumLabelsForML": 20,
        "planPrices": {
            "Monthly": 49,
            "Quarterly": 135,
            "Half-yearly": 255,
            "Yearly": 480,
        },
        "reminderAutoSchedule": True,
        "lastPredictionRunAt": None,
    }


def build_member_doc(
    *,
    member_code: str,
    full_name: str,
    email: str,
    phone: str,
    age: int,
    gender: str,
    address: str,
    plan: str,
    start_date: str | None = None,
    expiry_date: str | None = None,
    payment_status: str = "Paid",
    emergency_contact: str = "",
    notes: str = "",
    contact_consent: bool = True,
    preferred_channel: str = "Email",
    joining_date: str | None = None,
) -> dict:
    now = now_iso()
    s_date = start_date or today_iso()
    e_date = expiry_date or add_days(s_date, plan_duration_days(plan))
    return {
        "id": make_id("mem"),
        "memberCode": member_code,
        "fullName": full_name,
        "email": email.lower(),
        "phone": phone,
        "age": age,
        "gender": gender,
        "address": address,
        "joiningDate": joining_date or s_date,
        "plan": plan,
        "membershipStartDate": s_date,
        "membershipExpiryDate": e_date,
        "paymentStatus": payment_status,
        "membershipStatus": "Active",
        "emergencyContact": emergency_contact,
        "notes": notes,
        "contactConsent": contact_consent,
        "preferredChannel": preferred_channel,
        "createdAt": now,
        "updatedAt": now,
    }


def build_membership_period_doc(
    *,
    member_id: str,
    plan: str,
    price: int,
    start_date: str,
    end_date: str,
    payment_status: str = "Paid",
) -> dict:
    return {
        "id": make_id("per"),
        "memberId": member_id,
        "plan": plan,
        "price": price,
        "startDate": start_date,
        "endDate": end_date,
        "paymentStatus": payment_status,
        "status": "Active",
        "renewalOutcome": "Pending",
        "freezes": [],
        "createdAt": now_iso(),
    }
