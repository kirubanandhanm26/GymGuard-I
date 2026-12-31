"""CSV parsing and validation service for member and attendance imports."""

from __future__ import annotations

import csv
import io

from app.utils.date_utils import add_days, is_valid_iso_date, today_iso
from app.utils.validators import (
    VALID_GENDERS,
    VALID_PAYMENT_STATUSES,
    VALID_PLANS,
    is_valid_email,
    plan_duration_days,
    safe_int,
)


def parse_csv_rows(csv_text: str) -> list[dict]:
    reader = csv.DictReader(io.StringIO(csv_text.strip()))
    return [
        {str(k).strip().lower(): (v or "").strip() for k, v in row.items() if k is not None}
        for row in reader
    ]


def validate_member_import_rows(rows: list[dict], existing_emails: set[str]) -> dict:
    valid_rows: list[dict] = []
    errors: list[dict] = []
    duplicates_skipped = 0
    seen_emails = set(existing_emails)

    for idx, row in enumerate(rows, start=2):
        full_name = row.get("fullname") or row.get("full_name") or row.get("name") or ""
        email = (row.get("email") or "").lower()
        plan = row.get("plan") or row.get("membershipplan") or "Monthly"
        phone = row.get("phone") or row.get("phonenumber") or ""
        age = safe_int(row.get("age"), 28, 14, 100)
        gender = row.get("gender") or "Prefer not to say"
        start_date = row.get("membershipstartdate") or row.get("startdate") or today_iso()
        expiry_date = row.get("membershipexpirydate") or row.get("expirydate") or ""
        payment_status = row.get("paymentstatus") or "Paid"
        consent_raw = (row.get("contactconsent") or "true").lower()

        if len(full_name) < 2:
            errors.append({"rowNumber": idx, "reason": "Full name must be at least 2 characters."})
            continue
        if not is_valid_email(email):
            errors.append({"rowNumber": idx, "reason": f"Invalid email: '{email}'."})
            continue
        if email in seen_emails:
            duplicates_skipped += 1
            continue
        if plan not in VALID_PLANS:
            errors.append({"rowNumber": idx, "reason": f"Invalid plan '{plan}'."})
            continue
        if not is_valid_iso_date(start_date):
            start_date = today_iso()
        if not is_valid_iso_date(expiry_date):
            expiry_date = add_days(start_date, plan_duration_days(plan))
        if payment_status not in VALID_PAYMENT_STATUSES:
            payment_status = "Paid"
        if gender not in VALID_GENDERS:
            gender = "Prefer not to say"

        seen_emails.add(email)
        valid_rows.append({
            "fullName": full_name,
            "email": email,
            "phone": phone,
            "age": age,
            "gender": gender,
            "plan": plan,
            "membershipStartDate": start_date,
            "membershipExpiryDate": expiry_date,
            "paymentStatus": payment_status,
            "contactConsent": consent_raw not in ("false", "0", "no", "n"),
        })

    return {"validRows": valid_rows, "duplicatesSkipped": duplicates_skipped, "errors": errors}


def validate_attendance_import_rows(rows: list[dict], existing_keys: set[str]) -> dict:
    valid_rows: list[dict] = []
    errors: list[dict] = []
    duplicates_skipped = 0
    seen_keys = set(existing_keys)

    for idx, row in enumerate(rows, start=2):
        ref = row.get("membercode") or row.get("member_code") or row.get("email") or row.get("memberid") or ""
        date_val = row.get("date") or ""
        check_in = row.get("checkintime") or row.get("check_in_time") or "09:00"
        check_out = row.get("checkouttime") or row.get("check_out_time") or ""

        if not ref:
            errors.append({"rowNumber": idx, "reason": "Missing memberCode or email."})
            continue
        if not is_valid_iso_date(date_val):
            errors.append({"rowNumber": idx, "reason": f"Invalid date '{date_val}' (use YYYY-MM-DD)."})
            continue

        key = f"{ref.lower()}::{date_val}"
        if key in seen_keys:
            duplicates_skipped += 1
            continue

        seen_keys.add(key)
        valid_rows.append({
            "memberCodeOrEmail": ref,
            "date": date_val,
            "checkInTime": check_in,
            "checkOutTime": check_out or None,
        })

    return {"validRows": valid_rows, "duplicatesSkipped": duplicates_skipped, "errors": errors}
