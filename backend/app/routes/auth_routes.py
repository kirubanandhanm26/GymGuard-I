"""Authentication & RBAC routes: setup-admin, register (staff only), login, logout, me."""

from flask import Blueprint, g, jsonify, request
from pymongo.errors import DuplicateKeyError

from app.database import get_db
from app.models.schemas import make_id
from app.services.auth_service import (
    get_meta_doc,
    is_admin_setup_claimed,
    mark_admin_setup_claimed,
)
from app.utils.auth_utils import (
    extract_bearer_token,
    hash_password,
    require_auth,
    revoke_token,
    sign_jwt,
    timing_safe_match,
    to_safe_user,
    verify_password,
)
from app.utils.date_utils import now_iso
from app.utils.validators import is_valid_email, safe_str
from config import Config

auth_bp = Blueprint("auth", __name__, url_prefix="/api/auth")


@auth_bp.get("/status")
def auth_status():
    db = get_db()
    get_meta_doc(db)
    has_admin = db.users.count_documents({"role": "admin"}) > 0
    return jsonify({
        "needsSetup": not has_admin and not is_admin_setup_claimed(db),
        "envPasscodeConfigured": bool(Config.ADMIN_PASSCODE),
    })


@auth_bp.post("/setup-admin")
def setup_admin():
    db = get_db()
    get_meta_doc(db)
    has_admin = db.users.count_documents({"role": "admin"}) > 0
    if has_admin or is_admin_setup_claimed(db):
        return jsonify({"error": "Workspace owner account has already been set up. Please sign in."}), 409

    body = request.get_json(silent=True) or {}
    if Config.ADMIN_PASSCODE:
        provided = safe_str(body.get("passcode"))
        if not timing_safe_match(provided, Config.ADMIN_PASSCODE):
            return jsonify({"error": "Invalid admin setup passcode."}), 403

    name = safe_str(body.get("name"))
    email = safe_str(body.get("email")).lower()
    password = body.get("password") if isinstance(body.get("password"), str) else ""

    if len(name) < 2:
        return jsonify({"error": "Full name must be at least 2 characters."}), 400
    if not is_valid_email(email):
        return jsonify({"error": "Please provide a valid email address."}), 400
    if len(password) < 8:
        return jsonify({"error": "Password must be at least 8 characters."}), 400

    now = now_iso()
    user = {
        "id": make_id("usr"),
        "name": name,
        "email": email,
        "role": "admin",
        "passwordHash": hash_password(password),
        "authProvider": "local",
        "createdAt": now,
        "lastLoginAt": now,
        "notificationPrefs": {"highRiskAlerts": True, "expiryAlerts": True, "dailySummary": True},
    }
    try:
        db.users.insert_one(user)
    except DuplicateKeyError:
        return jsonify({"error": "An account with this email already exists."}), 409

    mark_admin_setup_claimed(db)
    token = sign_jwt(user)
    return jsonify({"token": token, "user": to_safe_user(user)}), 201


@auth_bp.post("/register")
def register_staff():
    db = get_db()
    get_meta_doc(db)
    body = request.get_json(silent=True) or {}
    name = safe_str(body.get("name"))
    email = safe_str(body.get("email")).lower()
    password = body.get("password") if isinstance(body.get("password"), str) else ""

    if len(name) < 2:
        return jsonify({"error": "Full name must be at least 2 characters."}), 400
    if not is_valid_email(email):
        return jsonify({"error": "Please enter a valid email address."}), 400
    if len(password) < 8:
        return jsonify({"error": "Password must be at least 8 characters."}), 400

    if db.users.find_one({"email": email}):
        return jsonify({"error": "An account with this email already exists."}), 409

    now = now_iso()
    # Public registration ALWAYS assigns 'staff' role (never admin or manager)
    user = {
        "id": make_id("usr"),
        "name": name,
        "email": email,
        "role": "staff",
        "passwordHash": hash_password(password),
        "authProvider": "local",
        "createdAt": now,
        "lastLoginAt": now,
        "notificationPrefs": {"highRiskAlerts": True, "expiryAlerts": True, "dailySummary": False},
    }
    db.users.insert_one(user)
    token = sign_jwt(user)
    return jsonify({"token": token, "user": to_safe_user(user)}), 201


@auth_bp.post("/login")
def login():
    db = get_db()
    get_meta_doc(db)
    body = request.get_json(silent=True) or {}
    email = safe_str(body.get("email")).lower()
    password = body.get("password") if isinstance(body.get("password"), str) else ""

    if not is_valid_email(email) or not password:
        return jsonify({"error": "Email and password are required."}), 400

    user = db.users.find_one({"email": email})
    if not user or not verify_password(password, user.get("passwordHash", "")):
        return jsonify({"error": "Invalid email or password."}), 401

    now = now_iso()
    db.users.update_one({"id": user["id"]}, {"$set": {"lastLoginAt": now}})
    user["lastLoginAt"] = now
    token = sign_jwt(user)
    return jsonify({"token": token, "user": to_safe_user(user)})


@auth_bp.post("/logout")
def logout():
    token = extract_bearer_token()
    if token:
        revoke_token(token)
    return jsonify({"ok": True})


@auth_bp.get("/me")
@require_auth
def me():
    db = get_db()
    user = db.users.find_one({"id": g.current_user["sub"]})
    if not user:
        return jsonify({"error": "Account no longer exists."}), 401
    return jsonify({"user": to_safe_user(user)})
