"""Report generation routes."""

from flask import Blueprint, jsonify, request

from app.database import get_db, strip_mongo_ids
from app.utils.auth_utils import require_auth
from app.utils.validators import safe_str

reports_bp = Blueprint("reports", __name__, url_prefix="/api/reports")


@reports_bp.get("/<report_type>")
@require_auth
def get_report(report_type: str):
    db = get_db()
    start_date = safe_str(request.args.get("startDate"))
    end_date = safe_str(request.args.get("endDate"))

    def in_range(value: str) -> bool:
        clean = str(value or "")[:10]
        if start_date and clean < start_date:
            return False
        if end_date and clean > end_date:
            return False
        return True

    members = strip_mongo_ids(list(db.members.find({})))
    member_by_id = {m["id"]: m for m in members}

    if report_type == "registrations":
        rows = [
            {
                "memberCode": m["memberCode"],
                "fullName": m["fullName"],
                "plan": m["plan"],
                "joiningDate": m["joiningDate"],
                "status": m["membershipStatus"],
                "paymentStatus": m["paymentStatus"],
            }
            for m in members if in_range(m.get("joiningDate", ""))
        ]
        return jsonify({
            "title": "Member Registration Report",
            "rows": rows,
            "columns": ["memberCode", "fullName", "plan", "joiningDate", "status", "paymentStatus"],
        })

    if report_type == "attendance":
        attendance = strip_mongo_ids(list(db.attendance.find({})))
        rows = []
        for a in attendance:
            if not in_range(a.get("date", "")):
                continue
            m = member_by_id.get(a.get("memberId"))
            rows.append({
                "memberCode": m["memberCode"] if m else "-",
                "fullName": m["fullName"] if m else "Unknown",
                "date": a.get("date"),
                "checkInTime": a.get("checkInTime"),
                "checkOutTime": a.get("checkOutTime") or "-",
                "durationMinutes": a.get("durationMinutes") or "-",
            })
        return jsonify({
            "title": "Attendance Report",
            "rows": rows[:200],
            "columns": ["memberCode", "fullName", "date", "checkInTime", "checkOutTime", "durationMinutes"],
        })

    if report_type == "memberships":
        memberships = strip_mongo_ids(list(db.memberships.find({})))
        rows = []
        for p in memberships:
            if not in_range(p.get("startDate", "")):
                continue
            m = member_by_id.get(p.get("memberId"))
            rows.append({
                "memberCode": m["memberCode"] if m else "-",
                "fullName": m["fullName"] if m else "Unknown",
                "plan": p.get("plan"),
                "startDate": p.get("startDate"),
                "endDate": p.get("endDate"),
                "paymentStatus": p.get("paymentStatus"),
                "outcome": p.get("renewalOutcome"),
            })
        return jsonify({
            "title": "Membership Report",
            "rows": rows,
            "columns": ["memberCode", "fullName", "plan", "startDate", "endDate", "paymentStatus", "outcome"],
        })

    if report_type == "expiry":
        rows = [
            {
                "memberCode": m["memberCode"],
                "fullName": m["fullName"],
                "plan": m["plan"],
                "expiryDate": m["membershipExpiryDate"],
                "status": m["membershipStatus"],
                "paymentStatus": m["paymentStatus"],
            }
            for m in members if in_range(m.get("membershipExpiryDate", ""))
        ]
        return jsonify({
            "title": "Membership Expiry Report",
            "rows": rows,
            "columns": ["memberCode", "fullName", "plan", "expiryDate", "status", "paymentStatus"],
        })

    if report_type == "churn":
        preds = strip_mongo_ids(list(db.predictions.find({})))
        rows = [
            {
                "memberCode": p["memberCode"],
                "memberName": p["memberName"],
                "riskCategory": p["riskCategory"],
                "probability": f"{round(p.get('probability', 0) * 100)}%",
                "attendancePattern": p.get("attendancePattern"),
                "daysInactive": (p.get("features") or {}).get("effectiveDaysSinceLastVisit", 0),
                "expiryDate": p.get("membershipExpiryDate"),
            }
            for p in preds
        ]
        return jsonify({
            "title": "Rule-Based Churn Report",
            "rows": rows,
            "columns": ["memberCode", "memberName", "riskCategory", "probability", "attendancePattern", "daysInactive", "expiryDate"],
        })

    if report_type in ("retention", "followups"):
        follow_ups = strip_mongo_ids(list(db.followUps.find({})))
        filtered = [f for f in follow_ups if in_range(f.get("contactDate", ""))]
        if report_type == "retention":
            rows = [
                {
                    "memberCode": f["memberCode"],
                    "memberName": f["memberName"],
                    "contactDate": f["contactDate"],
                    "channel": f["channel"],
                    "status": f["status"],
                    "assignedTo": f["assignedTo"],
                }
                for f in filtered
            ]
            return jsonify({
                "title": "Member Retention Report",
                "rows": rows,
                "columns": ["memberCode", "memberName", "contactDate", "channel", "status", "assignedTo"],
            })
        rows = [
            {
                "memberCode": f["memberCode"],
                "memberName": f["memberName"],
                "assignedTo": f["assignedTo"],
                "status": f["status"],
                "contactDate": f["contactDate"],
                "notes": f.get("notes", ""),
            }
            for f in filtered
        ]
        return jsonify({
            "title": "Staff Follow-up Report",
            "rows": rows,
            "columns": ["memberCode", "memberName", "assignedTo", "status", "contactDate", "notes"],
        })

    return jsonify({"error": "Unknown report type."}), 400
