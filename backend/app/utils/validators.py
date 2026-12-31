"""Input validation helpers to keep MongoDB queries safe and clean."""

from __future__ import annotations

import re

EMAIL_RE = re.compile(r"^[^\s@]+@[^\s@]+\.[^\s@]{2,}$")

VALID_PLANS = ("Monthly", "Quarterly", "Half-yearly", "Yearly")
PLAN_DURATIONS_DAYS = {
    "Monthly": 30,
    "Quarterly": 90,
    "Half-yearly": 180,
    "Yearly": 365,
}
VALID_PAYMENT_STATUSES = ("Paid", "Pending", "Overdue")
VALID_GENDERS = ("Male", "Female", "Other", "Prefer not to say")
VALID_CHANNELS = ("Email", "SMS", "Phone Call", "WhatsApp")
VALID_ROLES = ("admin", "manager", "staff")
VALID_FOLLOW_UP_STATUSES = (
    "Not Contacted",
    "Contacted",
    "Follow-up Required",
    "Renewal in Progress",
    "Renewed",
    "Not Interested",
)
VALID_REMINDER_STATUSES = (
    "Scheduled",
    "Sent",
    "Retrying",
    "Skipped (No Consent)",
    "Completed",
    "Failed",
)


def is_valid_email(value: object) -> bool:
    return isinstance(value, str) and bool(EMAIL_RE.match(value.strip().lower()))


def safe_str(value: object, default: str = "") -> str:
    """Force scalar string to avoid MongoDB operator dicts like {'$gt': ''}."""
    if isinstance(value, str):
        return value.strip()
    return default


def safe_int(value: object, default: int, min_val: int, max_val: int) -> int:
    try:
        num = int(round(float(value)))  # type: ignore[arg-type]
    except (TypeError, ValueError):
        return default
    return max(min_val, min(max_val, num))


def plan_duration_days(plan: str) -> int:
    return PLAN_DURATIONS_DAYS.get(plan, 30)
