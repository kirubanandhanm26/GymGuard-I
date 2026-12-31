"""Dashboard summary and chart routes."""

from flask import Blueprint, jsonify
from app.database import get_db
from app.services.dashboard_service import build_dashboard_payload
from app.utils.auth_utils import require_auth

dashboard_bp = Blueprint("dashboard", __name__)


@dashboard_bp.get("/api/dashboard")
@require_auth
def get_dashboard():
    db = get_db()
    return jsonify(build_dashboard_payload(db))
