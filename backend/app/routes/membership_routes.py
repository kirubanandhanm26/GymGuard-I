"""Membership period management routes: list, assign, freeze, cancel, renew."""

from flask import Blueprint, g, jsonify, request

from app.database import get_db, strip_mongo_id, strip_mongo_ids
from app.models.schemas import build_membership_period_doc, make_id
from app.services.auth_service import get_settings
from app.services.prediction_service import run_rule_engine
from app.utils.auth_utils import require_auth, require_role
from app.utils.date_utils import add_days, diff_days, is_valid_iso_date, now_iso, today_iso
from app.utils.validators import VALID_PAYMENT_STATUSES, VALID_PLANS, plan_duration_days, safe_str

memberships_bp = Blueprint("memberships", __name__, url_prefix="/api/memberships")


@memberships_bp.get("")
@require_auth
def list_memberships():
    db = get_db()
    as_of = today_iso()
    members_by_id = {m["id"]: m for m in strip_mongo_ids(list(db.members.find({})))}
    periods = sorted(
        strip_mongo_ids(list(db.memberships.find({}))),
        key=lambda p: p.get("startDate", ""),
        reverse=True,
    )
    settings = get_settings(db)

    enriched = []
    for p in periods:
        mem = members_by_id.get(p.get("memberId"))
        enriched.append({
            **p,
            "memberName": mem["fullName"] if mem else "Unknown",
            "memberCode": mem["memberCode"] if mem else "-",
            "memberStatus": mem["membershipStatus"] if mem else "Inactive",
            "daysUntilExpiry": diff_days(p.get("endDate", as_of), as_of),
        })

    return jsonify({
        "memberships": enriched,
        "planPrices": settings["planPrices"],
        "gracePeriodDays": settings["gracePeriodDays"],
    })


@memberships_bp.post("")
@require_auth
@require_role("admin", "manager")
def assign_membership():
    db = get_db()
    body = request.get_json(silent=True) or {}
    member_id = safe_str(body.get("memberId"))
    plan = safe_str(body.get("plan"))
    member = db.members.find_one({"id": member_id})
    if not member:
        return jsonify({"error": "Member not found."}), 404
    if plan not in VALID_PLANS:
        return jsonify({"error": "Invalid plan."}), 400

    start_date = body.get("startDate") if is_valid_iso_date(body.get("startDate")) else today_iso()
    end_date = add_days(start_date, plan_duration_days(plan))
    payment_status = body.get("paymentStatus") if body.get("paymentStatus") in VALID_PAYMENT_STATUSES else "Paid"
    settings = get_settings(db)

    period = build_membership_period_doc(
        member_id=member["id"],
        plan=plan,
        price=settings["planPrices"].get(plan, 49),
        start_date=start_date,
        end_date=end_date,
        payment_status=payment_status,
    )
    db.memberships.insert_one(dict(period))
    db.members.update_one(
        {"id": member["id"]},
        {"$set": {
            "plan": plan,
            "membershipStartDate": start_date,
            "membershipExpiryDate": end_date,
            "paymentStatus": payment_status,
            "updatedAt": now_iso(),
        }},
    )
    run_rule_engine(db)
    return jsonify({"membership": strip_mongo_id(period)}), 201


@memberships_bp.post("/<period_id>/freeze")
@require_auth
@require_role("admin", "manager", "staff")
def freeze_membership(period_id: str):
    db = get_db()
    period = db.memberships.find_one({"id": period_id})
    if not period:
        return jsonify({"error": "Membership period not found."}), 404

    body = request.get_json(silent=True) or {}
    start_date = body.get("startDate") if is_valid_iso_date(body.get("startDate")) else today_iso()
    end_date = body.get("endDate") if is_valid_iso_date(body.get("endDate")) else add_days(start_date, 14)
    reason = safe_str(body.get("reason"), "Member requested pause")

    if end_date < start_date:
        return jsonify({"error": "Freeze end date must be on or after start date."}), 400

    freeze_days = diff_days(end_date, start_date) + 1
    freeze_entry = {
        "id": make_id("frz"),
        "startDate": start_date,
        "endDate": end_date,
        "reason": reason,
        "createdAt": now_iso(),
    }
    new_end_date = add_days(period["endDate"], freeze_days)

    db.memberships.update_one(
        {"id": period_id},
        {
            "$push": {"freezes": freeze_entry},
            "$set": {"endDate": new_end_date, "status": "Frozen"},
        },
    )
    db.members.update_one(
        {"id": period["memberId"]},
        {"$set": {"membershipExpiryDate": new_end_date, "updatedAt": now_iso()}},
    )
    run_rule_engine(db)
    updated = strip_mongo_id(db.memberships.find_one({"id": period_id}))
    return jsonify({"membership": updated})


@memberships_bp.post("/<period_id>/cancel")
@require_auth
@require_role("admin", "manager")
def cancel_membership(period_id: str):
    db = get_db()
    period = db.memberships.find_one({"id": period_id})
    if not period:
        return jsonify({"error": "Membership period not found."}), 404

    body = request.get_json(silent=True) or {}
    reason = safe_str(body.get("reason"), "Cancelled by member")

    db.memberships.update_one(
        {"id": period_id},
        {"$set": {
            "status": "Cancelled",
            "renewalOutcome": "Cancelled",
            "cancelledDate": today_iso(),
            "cancellationReason": reason,
        }},
    )
    run_rule_engine(db)
    updated = strip_mongo_id(db.memberships.find_one({"id": period_id}))
    return jsonify({"membership": updated})


@memberships_bp.post("/<period_id>/renew")
@require_auth
@require_role("admin", "manager", "staff")
def renew_membership(period_id: str):
    db = get_db()
    old_period = db.memberships.find_one({"id": period_id})
    if not old_period:
        return jsonify({"error": "Membership period not found."}), 404

    body = request.get_json(silent=True) or {}
    plan = body.get("plan") if body.get("plan") in VALID_PLANS else old_period["plan"]
    as_of = today_iso()
    now = now_iso()

    db.memberships.update_one(
        {"id": period_id},
        {"$set": {
            "status": "Completed",
            "renewalOutcome": "Renewed",
            "renewedDate": as_of,
        }},
    )

    new_start = add_days(old_period["endDate"], 1) if old_period["endDate"] > as_of else as_of
    new_end = add_days(new_start, plan_duration_days(plan))
    settings = get_settings(db)
    new_period = build_membership_period_doc(
        member_id=old_period["memberId"],
        plan=plan,
        price=settings["planPrices"].get(plan, 49),
        start_date=new_start,
        end_date=new_end,
        payment_status="Paid",
    )
    db.memberships.insert_one(dict(new_period))
    db.members.update_one(
        {"id": old_period["memberId"]},
        {"$set": {
            "plan": plan,
            "membershipStartDate": new_start,
            "membershipExpiryDate": new_end,
            "paymentStatus": "Paid",
            "updatedAt": now,
        }},
    )
    # Resolve open expiry/churn alerts for that member
    db.alerts.update_many(
        {"memberId": old_period["memberId"], "resolved": False},
        {"$set": {
            "resolved": True,
            "read": True,
            "resolvedAt": now,
            "resolvedBy": g.current_user["email"],
        }},
    )
    run_rule_engine(db)
    refreshed_old = strip_mongo_id(db.memberships.find_one({"id": period_id}))
    return jsonify({"oldPeriod": refreshed_old, "newPeriod": strip_mongo_id(new_period)}), 201
