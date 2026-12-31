"""Rule-based churn analysis and prediction routes."""

from flask import Blueprint, jsonify, request

from app.database import get_db, strip_mongo_id, strip_mongo_ids
from app.services.auth_service import get_evaluation, get_settings
from app.services.prediction_service import run_rule_engine
from app.utils.auth_utils import require_auth, require_role
from app.utils.validators import safe_int, safe_str

predictions_bp = Blueprint("predictions", __name__, url_prefix="/api/predictions")


@predictions_bp.get("")
@require_auth
def list_predictions():
    db = get_db()
    risk_filter = safe_str(request.args.get("risk"), "All")
    search = safe_str(request.args.get("search")).lower()

    all_preds = sorted(
        strip_mongo_ids(list(db.predictions.find({}))),
        key=lambda p: p.get("probability", 0),
        reverse=True,
    )
    filtered = []
    for p in all_preds:
        if risk_filter != "All" and p.get("riskCategory") != risk_filter:
            continue
        if search and search not in p.get("memberName", "").lower() and search not in p.get("memberCode", "").lower():
            continue
        filtered.append(p)

    settings = get_settings(db)
    summary = {
        "totalAnalyzed": len(all_preds),
        "lowRisk": sum(1 for p in all_preds if p.get("riskCategory") == "Low Risk"),
        "mediumRisk": sum(1 for p in all_preds if p.get("riskCategory") == "Medium Risk"),
        "highRisk": sum(1 for p in all_preds if p.get("riskCategory") == "High Risk"),
        "decliningAttendance": sum(1 for p in all_preds if p.get("attendancePattern") == "Declining"),
        "approachingExpiry": sum(
            1 for p in all_preds
            if 0 <= (p.get("features") or {}).get("daysUntilExpiry", 999) <= 14
        ),
        "lastUpdatedAt": settings.get("lastPredictionRunAt"),
    }

    return jsonify({
        "summary": summary,
        "evaluation": get_evaluation(db),
        "predictions": filtered,
    })


@predictions_bp.post("/run")
@require_auth
@require_role("admin", "manager", "staff")
def run_predictions():
    db = get_db()
    body = request.get_json(silent=True) or {}
    grace_raw = body.get("gracePeriodDays")
    grace = safe_int(grace_raw, 14, 0, 60) if grace_raw is not None else None

    result = run_rule_engine(db, grace_period_days=grace)
    return jsonify({
        "evaluation": result["evaluation"],
        "totalAnalyzed": len(result["predictions"]),
        "lastUpdatedAt": result["lastUpdatedAt"],
    })


@predictions_bp.get("/<member_id>")
@require_auth
def get_member_prediction(member_id: str):
    db = get_db()
    pred = strip_mongo_id(db.predictions.find_one({"memberId": member_id}))
    if not pred:
        return jsonify({"error": "Prediction not found for member."}), 404
    return jsonify({"prediction": pred})
