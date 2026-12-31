"""Settings, profile preferences, and admin user role management routes."""

from flask import Blueprint, g, jsonify, request

from app.database import get_db, get_storage_status
from app.services.auth_service import get_settings, save_settings
from app.services.prediction_service import run_rule_engine
from app.utils.auth_utils import require_auth, require_role, to_safe_user
from app.utils.validators import VALID_ROLES, safe_int, safe_str

settings_bp = Blueprint("settings", __name__)


@settings_bp.get("/api/settings")
@require_auth
def read_settings():
    db = get_db()
    user = db.users.find_one({"id": g.current_user["sub"]})
    return jsonify({
        "settings": get_settings(db),
        "currentUser": to_safe_user(user) if user else None,
        **get_storage_status(),
    })


@settings_bp.put("/api/settings")
@require_auth
@require_role("admin", "manager")
def update_settings():
    db = get_db()
    settings = get_settings(db)
    body = request.get_json(silent=True) or {}

    if isinstance(body.get("gymName"), str) and body["gymName"].strip():
        settings["gymName"] = body["gymName"].strip()
    if isinstance(body.get("branchLocation"), str):
        settings["branchLocation"] = body["branchLocation"].strip()
    if isinstance(body.get("contactEmail"), str):
        settings["contactEmail"] = body["contactEmail"].strip()
    if isinstance(body.get("contactPhone"), str):
        settings["contactPhone"] = body["contactPhone"].strip()
    if isinstance(body.get("openingHours"), str):
        settings["openingHours"] = body["openingHours"].strip()
    if body.get("gracePeriodDays") is not None:
        settings["gracePeriodDays"] = safe_int(body["gracePeriodDays"], settings["gracePeriodDays"], 0, 60)
    if body.get("expiryWarningDays") is not None:
        settings["expiryWarningDays"] = safe_int(body["expiryWarningDays"], settings["expiryWarningDays"], 3, 45)
    if body.get("inactivityThresholdDays") is not None:
        settings["inactivityThresholdDays"] = safe_int(body["inactivityThresholdDays"], settings["inactivityThresholdDays"], 3, 60)
    if isinstance(body.get("reminderAutoSchedule"), bool):
        settings["reminderAutoSchedule"] = body["reminderAutoSchedule"]

    save_settings(db, settings)
    # Re-evaluate rule thresholds immediately when settings change
    run_rule_engine(db)
    return jsonify({"settings": get_settings(db)})


@settings_bp.put("/api/settings/profile")
@require_auth
def update_profile():
    db = get_db()
    user = db.users.find_one({"id": g.current_user["sub"]})
    if not user:
        return jsonify({"error": "User not found."}), 404

    body = request.get_json(silent=True) or {}
    updates: dict = {}
    name = safe_str(body.get("name"))
    if len(name) >= 2:
        updates["name"] = name
    prefs = body.get("notificationPrefs")
    if isinstance(prefs, dict):
        updates["notificationPrefs"] = {
            "highRiskAlerts": bool(prefs.get("highRiskAlerts", True)),
            "expiryAlerts": bool(prefs.get("expiryAlerts", True)),
            "dailySummary": bool(prefs.get("dailySummary", False)),
        }
    if updates:
        db.users.update_one({"id": user["id"]}, {"$set": updates})
    fresh = db.users.find_one({"id": user["id"]})
    return jsonify({"user": to_safe_user(fresh)})


@settings_bp.get("/api/users")
@require_auth
@require_role("admin")
def list_users():
    db = get_db()
    users = [to_safe_user(u) for u in db.users.find({})]
    return jsonify({"users": users})


@settings_bp.put("/api/users/<target_id>/role")
@require_auth
@require_role("admin")
def update_user_role(target_id: str):
    db = get_db()
    target = db.users.find_one({"id": target_id})
    if not target:
        return jsonify({"error": "User not found."}), 404

    body = request.get_json(silent=True) or {}
    role = safe_str(body.get("role"))
    if role not in VALID_ROLES:
        return jsonify({"error": "Invalid role."}), 400
    if target_id == g.current_user["sub"] and role != "admin":
        return jsonify({"error": "You cannot demote your own administrator account."}), 400

    db.users.update_one({"id": target_id}, {"$set": {"role": role}})
    fresh = db.users.find_one({"id": target_id})
    return jsonify({"user": to_safe_user(fresh)})


@settings_bp.post("/api/settings/reset-demo")
@require_auth
@require_role("admin")
def reset_demo_disabled():
    return jsonify({
        "error": "Sample dummy data seeding is disabled in the Flask backend. Add real members via Members or CSV Import."
    }), 400
