"""Attendance tracking routes: list/filter, check-in, check-out, irregular attendance."""

from flask import Blueprint, jsonify, request

from app.database import get_db, strip_mongo_id, strip_mongo_ids
from app.models.schemas import make_id
from app.rules import build_rule_config_from_settings
from app.services.auth_service import get_settings
from app.services.prediction_service import run_rule_engine
from app.utils.auth_utils import require_auth
from app.utils.date_utils import add_days, diff_days, is_valid_iso_date, now_time_hhmm, today_iso
from app.utils.validators import safe_str

attendance_bp = Blueprint("attendance", __name__, url_prefix="/api/attendance")


@attendance_bp.get("")
@require_auth
def list_attendance():
    db = get_db()
    search = safe_str(request.args.get("search")).lower()
    date_filter = safe_str(request.args.get("date"))
    range_mode = safe_str(request.args.get("range"), "daily")
    as_of = today_iso()

    members_by_id = {m["id"]: m for m in strip_mongo_ids(list(db.members.find({})))}
    raw_records = strip_mongo_ids(list(db.attendance.find({})))

    enriched = []
    for rec in raw_records:
        mem = members_by_id.get(rec.get("memberId"))
        name = mem["fullName"] if mem else "Unknown"
        code = mem["memberCode"] if mem else "-"
        if search and search not in name.lower() and search not in code.lower():
            continue
        if date_filter:
            if rec.get("date") != date_filter:
                continue
        else:
            days_ago = diff_days(as_of, rec.get("date", as_of))
            if range_mode == "daily" and days_ago > 1:
                continue
            if range_mode == "weekly" and days_ago > 7:
                continue
            if range_mode == "monthly" and days_ago > 30:
                continue
        enriched.append({**rec, "memberName": name, "memberCode": code})

    enriched.sort(key=lambda r: f"{r.get('date', '')}T{r.get('checkInTime', '')}", reverse=True)

    cfg = build_rule_config_from_settings(get_settings(db))
    predictions = strip_mongo_ids(list(db.predictions.find({})))
    irregular_members = []
    for p in predictions:
        f = p.get("features") or {}
        if p.get("membershipStatus") in ("Frozen", "Cancelled"):
            continue
        if (
            f.get("effectiveDaysSinceLastVisit", 0) >= cfg.inactive_warning_days
            or f.get("attendanceDeclinePct", 0) >= cfg.decline_moderate_pct
        ):
            irregular_members.append({
                "memberId": p["memberId"],
                "memberCode": p["memberCode"],
                "memberName": p["memberName"],
                "lastVisitDate": p.get("lastVisitDate"),
                "daysInactive": f.get("effectiveDaysSinceLastVisit", 0),
                "visitsLast30d": f.get("visitsLast30d", 0),
                "declinePct": f.get("attendanceDeclinePct", 0),
                "weeklyAvg": f.get("attendanceFrequencyWeekly", 0),
            })

    trend_days = 30 if range_mode == "monthly" else 14
    trend = [
        {
            "date": add_days(as_of, i - (trend_days - 1))[5:],
            "checkIns": sum(1 for a in raw_records if a.get("date") == add_days(as_of, i - (trend_days - 1))),
        }
        for i in range(trend_days)
    ]

    return jsonify({
        "records": enriched[:120],
        "total": len(enriched),
        "irregularMembers": irregular_members[:15],
        "trend": trend,
    })


@attendance_bp.post("")
@require_auth
def check_in():
    db = get_db()
    body = request.get_json(silent=True) or {}
    member_ref = safe_str(body.get("memberId"))
    if not member_ref:
        return jsonify({"error": "memberId is required."}), 400

    member = db.members.find_one({"id": member_ref})
    if not member:
        # Fallback: lookup by memberCode (case-insensitive exact match)
        for m in db.members.find({}):
            if str(m.get("memberCode", "")).lower() == member_ref.lower():
                member = m
                break
    if not member:
        return jsonify({"error": "Member not found."}), 404

    date_val = body.get("date") if is_valid_iso_date(body.get("date")) else today_iso()
    check_in_time = safe_str(body.get("checkInTime")) or now_time_hhmm()
    check_out_time = safe_str(body.get("checkOutTime")) or None

    record = {
        "id": make_id("att"),
        "memberId": member["id"],
        "date": date_val,
        "checkInTime": check_in_time,
        "checkOutTime": check_out_time,
        "durationMinutes": 60 if check_out_time else None,
        "source": "Desk",
    }
    db.attendance.insert_one(dict(record))
    run_rule_engine(db)

    return jsonify({
        "record": {
            **strip_mongo_id(record),
            "memberName": member["fullName"],
            "memberCode": member["memberCode"],
        }
    }), 201


@attendance_bp.put("/<attendance_id>/checkout")
@require_auth
def check_out(attendance_id: str):
    db = get_db()
    rec = db.attendance.find_one({"id": attendance_id})
    if not rec:
        return jsonify({"error": "Attendance record not found."}), 404

    body = request.get_json(silent=True) or {}
    check_out_time = safe_str(body.get("checkOutTime")) or now_time_hhmm()
    duration = rec.get("durationMinutes")
    try:
        in_h, in_m = map(int, str(rec.get("checkInTime", "00:00")).split(":")[:2])
        out_h, out_m = map(int, check_out_time.split(":")[:2])
        duration = max(15, (out_h * 60 + out_m) - (in_h * 60 + in_m))
    except ValueError:
        pass

    db.attendance.update_one(
        {"id": attendance_id},
        {"$set": {"checkOutTime": check_out_time, "durationMinutes": duration}},
    )
    updated = strip_mongo_id(db.attendance.find_one({"id": attendance_id}))
    return jsonify({"record": updated})
