"""Alerts, consent-safe reminders, and staff follow-up routes."""

from flask import Blueprint, g, jsonify, request

from app.database import get_db, strip_mongo_id, strip_mongo_ids
from app.models.schemas import make_id
from app.services.prediction_service import sync_alerts_and_reminders
from app.utils.auth_utils import require_auth
from app.utils.date_utils import is_valid_iso_date, now_iso, today_iso
from app.utils.validators import (
    VALID_CHANNELS,
    VALID_FOLLOW_UP_STATUSES,
    VALID_REMINDER_STATUSES,
    safe_str,
)

alerts_bp = Blueprint("alerts", __name__)


@alerts_bp.get("/api/alerts")
@require_auth
def list_alerts():
    db = get_db()
    include_resolved = request.args.get("includeResolved") == "true"
    all_alerts = sorted(
        strip_mongo_ids(list(db.alerts.find({}))),
        key=lambda a: a.get("createdAt", ""),
        reverse=True,
    )
    visible = all_alerts if include_resolved else [a for a in all_alerts if not a.get("resolved")]
    return jsonify({
        "alerts": visible,
        "unreadCount": sum(1 for a in all_alerts if not a.get("read") and not a.get("resolved")),
        "resolvedCount": sum(1 for a in all_alerts if a.get("resolved")),
    })


@alerts_bp.post("/api/alerts/sync")
@require_auth
def sync_alerts():
    db = get_db()
    return jsonify(sync_alerts_and_reminders(db, today_iso()))


@alerts_bp.put("/api/alerts/<alert_id>")
@require_auth
def update_alert(alert_id: str):
    db = get_db()
    alert = db.alerts.find_one({"id": alert_id})
    if not alert:
        return jsonify({"error": "Alert not found."}), 404

    body = request.get_json(silent=True) or {}
    updates: dict = {}
    if isinstance(body.get("read"), bool):
        updates["read"] = body["read"]
    if isinstance(body.get("resolved"), bool):
        updates["resolved"] = body["resolved"]
        if body["resolved"]:
            updates["read"] = True
            updates["resolvedAt"] = now_iso()
            updates["resolvedBy"] = g.current_user["email"]
        else:
            updates["resolvedAt"] = None
            updates["resolvedBy"] = None

    if updates:
        db.alerts.update_one({"id": alert_id}, {"$set": updates})
    updated = strip_mongo_id(db.alerts.find_one({"id": alert_id}))
    return jsonify({"alert": updated})


@alerts_bp.get("/api/reminders")
@require_auth
def list_reminders():
    db = get_db()
    reminders = sorted(
        strip_mongo_ids(list(db.reminders.find({}))),
        key=lambda r: r.get("updatedAt", ""),
        reverse=True,
    )
    return jsonify({"reminders": reminders})


@alerts_bp.put("/api/reminders/<reminder_id>")
@require_auth
def update_reminder(reminder_id: str):
    db = get_db()
    rem = db.reminders.find_one({"id": reminder_id})
    if not rem:
        return jsonify({"error": "Reminder not found."}), 404

    body = request.get_json(silent=True) or {}
    updates: dict = {"updatedAt": now_iso()}
    next_status = body.get("status")
    if next_status in VALID_REMINDER_STATUSES:
        if next_status in ("Sent", "Completed") and not rem.get("consentVerified", False):
            return jsonify({
                "error": "Cannot mark direct reminder sent without verified member contact consent."
            }), 400
        updates["status"] = next_status
        if next_status == "Retrying":
            max_retries = int(rem.get("maxRetries", 3))
            updates["retryCount"] = min(max_retries, int(rem.get("retryCount", 0)) + 1)

    if isinstance(body.get("outcomeNote"), str):
        updates["outcomeNote"] = body["outcomeNote"].strip()

    db.reminders.update_one({"id": reminder_id}, {"$set": updates})
    updated = strip_mongo_id(db.reminders.find_one({"id": reminder_id}))
    return jsonify({"reminder": updated})


@alerts_bp.get("/api/follow-ups")
@require_auth
def list_follow_ups():
    db = get_db()
    follow_ups = sorted(
        strip_mongo_ids(list(db.followUps.find({}))),
        key=lambda f: f.get("updatedAt", ""),
        reverse=True,
    )
    return jsonify({"followUps": follow_ups})


@alerts_bp.post("/api/follow-ups")
@require_auth
def create_follow_up():
    db = get_db()
    body = request.get_json(silent=True) or {}
    member_id = safe_str(body.get("memberId"))
    member = db.members.find_one({"id": member_id})
    if not member:
        return jsonify({"error": "Member not found."}), 404

    status = body.get("status") if body.get("status") in VALID_FOLLOW_UP_STATUSES else "Contacted"
    channel = body.get("channel") if body.get("channel") in VALID_CHANNELS else member.get("preferredChannel", "Email")
    contact_date = body.get("contactDate") if is_valid_iso_date(body.get("contactDate")) else today_iso()
    now = now_iso()

    follow_up = {
        "id": make_id("flw"),
        "memberId": member["id"],
        "memberCode": member["memberCode"],
        "memberName": member["fullName"],
        "assignedTo": safe_str(body.get("assignedTo")) or g.current_user["name"],
        "channel": channel,
        "contactDate": contact_date,
        "notes": safe_str(body.get("notes")),
        "status": status,
        "outcome": safe_str(body.get("outcome")) or None,
        "createdAt": now,
        "updatedAt": now,
    }
    db.followUps.insert_one(dict(follow_up))
    return jsonify({"followUp": strip_mongo_id(follow_up)}), 201


@alerts_bp.put("/api/follow-ups/<follow_up_id>")
@require_auth
def update_follow_up(follow_up_id: str):
    db = get_db()
    existing = db.followUps.find_one({"id": follow_up_id})
    if not existing:
        return jsonify({"error": "Follow-up record not found."}), 404

    body = request.get_json(silent=True) or {}
    updates: dict = {"updatedAt": now_iso()}
    if body.get("status") in VALID_FOLLOW_UP_STATUSES:
        updates["status"] = body["status"]
    if isinstance(body.get("notes"), str):
        updates["notes"] = body["notes"].strip()
    if isinstance(body.get("outcome"), str):
        updates["outcome"] = body["outcome"].strip()

    db.followUps.update_one({"id": follow_up_id}, {"$set": updates})
    updated = strip_mongo_id(db.followUps.find_one({"id": follow_up_id}))
    return jsonify({"followUp": updated})
