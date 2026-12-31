"""Member CRUD and CSV import routes."""

from flask import Blueprint, jsonify, request
from pymongo.errors import DuplicateKeyError

from app.database import get_db, strip_mongo_id, strip_mongo_ids
from app.models.schemas import build_member_doc, build_membership_period_doc, make_id
from app.services.auth_service import get_settings, next_member_code
from app.services.csv_import_service import (
    parse_csv_rows,
    validate_attendance_import_rows,
    validate_member_import_rows,
)
from app.services.prediction_service import run_rule_engine
from app.utils.auth_utils import require_auth, require_role
from app.utils.date_utils import add_days, is_valid_iso_date, now_iso, today_iso
from app.utils.validators import (
    VALID_CHANNELS,
    VALID_GENDERS,
    VALID_PAYMENT_STATUSES,
    VALID_PLANS,
    is_valid_email,
    plan_duration_days,
    safe_int,
    safe_str,
)

members_bp = Blueprint("members", __name__)


@members_bp.get("/api/members")
@require_auth
def list_members():
    db = get_db()
    search = safe_str(request.args.get("search")).lower()
    status_filter = safe_str(request.args.get("status"))
    plan_filter = safe_str(request.args.get("plan"))
    risk_filter = safe_str(request.args.get("risk"))

    predictions_by_member = {
        p["memberId"]: p for p in strip_mongo_ids(list(db.predictions.find({})))
    }
    members = strip_mongo_ids(list(db.members.find({})))

    items = []
    for member in members:
        pred = predictions_by_member.get(member["id"])
        if search:
            haystack = " ".join([
                member.get("fullName", ""),
                member.get("memberCode", ""),
                member.get("email", ""),
                member.get("phone", ""),
            ]).lower()
            if search not in haystack:
                continue
        if status_filter and status_filter != "All" and member.get("membershipStatus") != status_filter:
            continue
        if plan_filter and plan_filter != "All" and member.get("plan") != plan_filter:
            continue
        if risk_filter and risk_filter != "All" and (not pred or pred.get("riskCategory") != risk_filter):
            continue
        items.append({**member, "prediction": pred})

    items.sort(key=lambda m: (m.get("prediction") or {}).get("probability", 0), reverse=True)
    return jsonify({"members": items, "total": len(items)})


@members_bp.get("/api/members/<member_id>")
@require_auth
def get_member_detail(member_id: str):
    db = get_db()
    member = strip_mongo_id(db.members.find_one({"id": member_id}))
    if not member:
        return jsonify({"error": "Member not found."}), 404

    periods = sorted(
        strip_mongo_ids(list(db.memberships.find({"memberId": member_id}))),
        key=lambda p: p.get("startDate", ""),
        reverse=True,
    )
    attendance = sorted(
        strip_mongo_ids(list(db.attendance.find({"memberId": member_id}))),
        key=lambda a: a.get("date", ""),
        reverse=True,
    )[:40]
    prediction = strip_mongo_id(db.predictions.find_one({"memberId": member_id}))
    follow_ups = sorted(
        strip_mongo_ids(list(db.followUps.find({"memberId": member_id}))),
        key=lambda f: f.get("updatedAt", ""),
        reverse=True,
    )
    alerts = sorted(
        strip_mongo_ids(list(db.alerts.find({"memberId": member_id}))),
        key=lambda a: a.get("createdAt", ""),
        reverse=True,
    )

    return jsonify({
        "member": member,
        "periods": periods,
        "attendance": attendance,
        "prediction": prediction,
        "followUps": follow_ups,
        "alerts": alerts,
    })


@members_bp.post("/api/members")
@require_auth
@require_role("admin", "manager", "staff")
def create_member():
    db = get_db()
    body = request.get_json(silent=True) or {}

    full_name = safe_str(body.get("fullName"))
    email = safe_str(body.get("email")).lower()
    phone = safe_str(body.get("phone"))
    plan = safe_str(body.get("plan"))

    if len(full_name) < 2:
        return jsonify({"error": "Full name is required."}), 400
    if not is_valid_email(email):
        return jsonify({"error": "A valid email address is required."}), 400
    if plan not in VALID_PLANS:
        return jsonify({"error": "Invalid membership plan."}), 400
    if db.members.find_one({"email": email}):
        return jsonify({"error": "A member with this email already exists."}), 409

    start_date = body.get("membershipStartDate") if is_valid_iso_date(body.get("membershipStartDate")) else today_iso()
    expiry_date = (
        body.get("membershipExpiryDate")
        if is_valid_iso_date(body.get("membershipExpiryDate"))
        else add_days(start_date, plan_duration_days(plan))
    )
    joining_date = body.get("joiningDate") if is_valid_iso_date(body.get("joiningDate")) else start_date
    payment_status = body.get("paymentStatus") if body.get("paymentStatus") in VALID_PAYMENT_STATUSES else "Paid"
    gender = body.get("gender") if body.get("gender") in VALID_GENDERS else "Prefer not to say"
    channel = body.get("preferredChannel") if body.get("preferredChannel") in VALID_CHANNELS else "Email"

    member = build_member_doc(
        member_code=next_member_code(db),
        full_name=full_name,
        email=email,
        phone=phone,
        age=safe_int(body.get("age"), 28, 14, 100),
        gender=gender,
        address=safe_str(body.get("address")),
        plan=plan,
        start_date=start_date,
        expiry_date=expiry_date,
        joining_date=joining_date,
        payment_status=payment_status,
        emergency_contact=safe_str(body.get("emergencyContact")),
        notes=safe_str(body.get("notes")),
        contact_consent=body.get("contactConsent") is not False,
        preferred_channel=channel,
    )
    settings = get_settings(db)
    period = build_membership_period_doc(
        member_id=member["id"],
        plan=plan,
        price=settings["planPrices"].get(plan, 49),
        start_date=start_date,
        end_date=expiry_date,
        payment_status=payment_status,
    )

    try:
        db.members.insert_one(dict(member))
    except DuplicateKeyError:
        return jsonify({"error": "A member with this email already exists."}), 409
    db.memberships.insert_one(dict(period))

    run_rule_engine(db)
    fresh = strip_mongo_id(db.members.find_one({"id": member["id"]}))
    return jsonify({"member": fresh, "period": strip_mongo_id(period)}), 201


@members_bp.put("/api/members/<member_id>")
@require_auth
@require_role("admin", "manager", "staff")
def update_member(member_id: str):
    db = get_db()
    existing = db.members.find_one({"id": member_id})
    if not existing:
        return jsonify({"error": "Member not found."}), 404

    body = request.get_json(silent=True) or {}
    updates: dict = {"updatedAt": now_iso()}

    if isinstance(body.get("fullName"), str) and len(body["fullName"].strip()) >= 2:
        updates["fullName"] = body["fullName"].strip()
    if isinstance(body.get("email"), str) and is_valid_email(body["email"]):
        next_email = body["email"].strip().lower()
        conflict = db.members.find_one({"email": next_email, "id": {"$ne": member_id}})
        if conflict:
            return jsonify({"error": "Another member already uses that email."}), 409
        updates["email"] = next_email
    if isinstance(body.get("phone"), str):
        updates["phone"] = body["phone"].strip()
    if body.get("age") is not None:
        updates["age"] = safe_int(body.get("age"), existing.get("age", 28), 14, 100)
    if body.get("gender") in VALID_GENDERS:
        updates["gender"] = body["gender"]
    if isinstance(body.get("address"), str):
        updates["address"] = body["address"].strip()
    if isinstance(body.get("emergencyContact"), str):
        updates["emergencyContact"] = body["emergencyContact"].strip()
    if isinstance(body.get("notes"), str):
        updates["notes"] = body["notes"].strip()
    if isinstance(body.get("contactConsent"), bool):
        updates["contactConsent"] = body["contactConsent"]
    if body.get("preferredChannel") in VALID_CHANNELS:
        updates["preferredChannel"] = body["preferredChannel"]
    if body.get("paymentStatus") in VALID_PAYMENT_STATUSES:
        updates["paymentStatus"] = body["paymentStatus"]
        latest = db.memberships.find_one({"memberId": member_id}, sort=[("endDate", -1)])
        if latest:
            db.memberships.update_one(
                {"id": latest["id"]},
                {"$set": {"paymentStatus": body["paymentStatus"]}},
            )

    db.members.update_one({"id": member_id}, {"$set": updates})
    run_rule_engine(db)
    updated = strip_mongo_id(db.members.find_one({"id": member_id}))
    return jsonify({"member": updated})


@members_bp.delete("/api/members/<member_id>")
@require_auth
@require_role("admin", "manager")
def delete_member(member_id: str):
    db = get_db()
    result = db.members.delete_one({"id": member_id})
    if result.deleted_count == 0:
        return jsonify({"error": "Member not found."}), 404

    db.memberships.delete_many({"memberId": member_id})
    db.attendance.delete_many({"memberId": member_id})
    db.predictions.delete_many({"memberId": member_id})
    db.alerts.delete_many({"memberId": member_id})
    db.followUps.delete_many({"memberId": member_id})
    db.reminders.delete_many({"memberId": member_id})
    return jsonify({"ok": True})


@members_bp.post("/api/import")
@require_auth
@require_role("admin", "manager")
def import_csv():
    db = get_db()
    body = request.get_json(silent=True) or {}
    kind = "attendance" if body.get("kind") == "attendance" else "members"
    csv_text = body.get("csvText") if isinstance(body.get("csvText"), str) else ""
    if not csv_text.strip():
        return jsonify({"error": "CSV content is empty."}), 400

    rows = parse_csv_rows(csv_text)
    if not rows:
        return jsonify({"error": "CSV requires a header row and at least one data row."}), 400

    if kind == "members":
        existing_emails = {
            str(m.get("email", "")).lower()
            for m in db.members.find({}, {"email": 1, "_id": 0})
        }
        summary = validate_member_import_rows(rows, existing_emails)
        settings = get_settings(db)
        for r in summary["validRows"]:
            member = build_member_doc(
                member_code=next_member_code(db),
                full_name=r["fullName"],
                email=r["email"],
                phone=r["phone"],
                age=r["age"],
                gender=r["gender"],
                address="",
                plan=r["plan"],
                start_date=r["membershipStartDate"],
                expiry_date=r["membershipExpiryDate"],
                payment_status=r["paymentStatus"],
                notes="Imported via CSV",
                contact_consent=r["contactConsent"],
            )
            period = build_membership_period_doc(
                member_id=member["id"],
                plan=r["plan"],
                price=settings["planPrices"].get(r["plan"], 49),
                start_date=r["membershipStartDate"],
                end_date=r["membershipExpiryDate"],
                payment_status=r["paymentStatus"],
            )
            db.members.insert_one(member)
            db.memberships.insert_one(period)

        if summary["validRows"]:
            run_rule_engine(db)
        return jsonify({
            "imported": len(summary["validRows"]),
            "duplicatesSkipped": summary["duplicatesSkipped"],
            "errors": summary["errors"],
        })

    # Attendance import
    members = strip_mongo_ids(list(db.members.find({}, {"id": 1, "memberCode": 1, "email": 1, "_id": 0})))
    code_by_id = {m["id"]: m.get("memberCode", m["id"]).lower() for m in members}
    existing_keys = {
        f"{code_by_id.get(a.get('memberId'), a.get('memberId'))}::{a.get('date')}"
        for a in db.attendance.find({}, {"memberId": 1, "date": 1, "_id": 0})
    }
    summary = validate_attendance_import_rows(rows, existing_keys)
    errors = list(summary["errors"])
    imported = 0

    for r in summary["validRows"]:
        ref = r["memberCodeOrEmail"].lower()
        target = next(
            (
                m for m in members
                if m.get("memberCode", "").lower() == ref
                or m.get("email", "").lower() == ref
                or m.get("id", "").lower() == ref
            ),
            None,
        )
        if not target:
            errors.append({"rowNumber": 0, "reason": f"Member '{r['memberCodeOrEmail']}' not found."})
            continue
        db.attendance.insert_one({
            "id": make_id("att"),
            "memberId": target["id"],
            "date": r["date"],
            "checkInTime": r["checkInTime"],
            "checkOutTime": r["checkOutTime"],
            "durationMinutes": 60 if r["checkOutTime"] else None,
            "source": "Import",
        })
        imported += 1

    if imported:
        run_rule_engine(db)
    return jsonify({
        "imported": imported,
        "duplicatesSkipped": summary["duplicatesSkipped"],
        "errors": errors,
    })
