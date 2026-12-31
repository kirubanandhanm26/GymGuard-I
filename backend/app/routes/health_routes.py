"""Health check blueprint."""

from flask import Blueprint, jsonify
from app.database import get_db, get_storage_status
from app.services.auth_service import get_evaluation, get_settings

health_bp = Blueprint("health", __name__)


@health_bp.get("/api/health")
def health_check():
    status = get_storage_status()
    members_count = 0
    last_run = None
    model_mode = "rule_fallback"
    try:
        db = get_db()
        status = get_storage_status()
        members_count = db.members.count_documents({})
        last_run = get_settings(db).get("lastPredictionRunAt")
        ev = get_evaluation(db)
        if ev:
            model_mode = ev.get("modelMode", "rule_fallback")
    except RuntimeError:
        pass

    return jsonify({
        "status": "ok",
        "service": "GymGuard Flask API",
        **status,
        "membersCount": members_count,
        "predictionsUpdatedAt": last_run,
        "modelMode": model_mode,
    })
