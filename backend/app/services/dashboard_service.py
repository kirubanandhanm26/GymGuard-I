"""Dashboard aggregation service matching the React DashboardPage payload contract."""

from __future__ import annotations

from pymongo.database import Database

from app.database import strip_mongo_ids
from app.rules import analyze_gym_performance
from app.services.auth_service import get_evaluation, get_settings
from app.utils.date_utils import add_days, diff_days, recent_month_windows, today_iso
from app.utils.validators import VALID_PLANS


def build_dashboard_payload(db: Database) -> dict:
    as_of = today_iso()
    members = strip_mongo_ids(list(db.members.find({})))
    memberships = strip_mongo_ids(list(db.memberships.find({})))
    attendance = strip_mongo_ids(list(db.attendance.find({})))
    predictions = sorted(
        strip_mongo_ids(list(db.predictions.find({}))),
        key=lambda p: p.get("probability", 0),
        reverse=True,
    )
    alerts = strip_mongo_ids(list(db.alerts.find({"resolved": False})))
    follow_ups = sorted(
        strip_mongo_ids(list(db.followUps.find({}))),
        key=lambda f: f.get("updatedAt", ""),
        reverse=True,
    )

    perf = analyze_gym_performance(members, predictions, memberships)
    settings = get_settings(db)
    evaluation = get_evaluation(db)
    member_by_id = {m["id"]: m for m in members}

    today_attendance = sum(1 for a in attendance if a.get("date") == as_of)
    labelled_count = sum(
        1 for p in memberships if p.get("renewalOutcome") in ("Renewed", "Churned", "Cancelled")
    )

    months = recent_month_windows(6)
    monthly_registrations = [
        {
            "month": m["label"],
            "registrations": sum(1 for mem in members if str(mem.get("joiningDate", "")).startswith(m["key"])),
        }
        for m in months
    ]
    monthly_attendance = [
        {
            "month": m["label"],
            "checkIns": sum(1 for a in attendance if str(a.get("date", "")).startswith(m["key"])),
        }
        for m in months
    ]
    daily_attendance = [
        {
            "date": add_days(as_of, i - 13)[5:],
            "checkIns": sum(1 for a in attendance if a.get("date") == add_days(as_of, i - 13)),
        }
        for i in range(14)
    ]
    plan_distribution = [
        {"name": plan, "value": sum(1 for mem in members if mem.get("plan") == plan)}
        for plan in VALID_PLANS
    ]
    status_names = ("Active", "Expiring Soon", "Inactive", "Expired", "Frozen", "Cancelled")
    status_distribution = [
        {"name": name, "value": count}
        for name in status_names
        if (count := sum(1 for mem in members if mem.get("membershipStatus") == name)) > 0
    ]
    risk_distribution = [
        {"name": "Low Risk", "value": sum(1 for p in predictions if p.get("riskCategory") == "Low Risk")},
        {"name": "Medium Risk", "value": sum(1 for p in predictions if p.get("riskCategory") == "Medium Risk")},
        {"name": "High Risk", "value": sum(1 for p in predictions if p.get("riskCategory") == "High Risk")},
    ]
    renewal_trends = [
        {
            "month": m["label"],
            "renewed": sum(
                1 for p in memberships
                if str(p.get("endDate", "")).startswith(m["key"]) and p.get("renewalOutcome") == "Renewed"
            ),
            "churned": sum(
                1 for p in memberships
                if str(p.get("endDate", "")).startswith(m["key"]) and p.get("renewalOutcome") in ("Churned", "Cancelled")
            ),
        }
        for m in months
    ]

    recent_registrations = sorted(
        members, key=lambda m: m.get("joiningDate", ""), reverse=True
    )[:6]
    recent_attendance = []
    for a in sorted(
        attendance,
        key=lambda x: f"{x.get('date', '')}T{x.get('checkInTime', '')}",
        reverse=True,
    )[:6]:
        mem = member_by_id.get(a.get("memberId"))
        recent_attendance.append({
            **a,
            "memberName": mem["fullName"] if mem else "Unknown",
            "memberCode": mem["memberCode"] if mem else "-",
        })

    upcoming_expiry = sorted(
        [
            m for m in members
            if 0 <= diff_days(m.get("membershipExpiryDate", as_of), as_of) <= 21
            and m.get("membershipStatus") != "Cancelled"
        ],
        key=lambda m: m.get("membershipExpiryDate", ""),
    )[:6]
    high_risk_members = [p for p in predictions if p.get("riskCategory") == "High Risk"][:6]

    return {
        "summary": {
            "totalMembers": perf["totalMembers"],
            "activeMembers": perf["activeMembers"],
            "inactiveMembers": perf["inactiveMembers"],
            "expiredMembers": perf["expiredMembers"],
            "frozenMembers": perf["frozenMembers"],
            "expiringSoonMembers": perf["expiringSoonMembers"],
            "todayAttendance": today_attendance,
            "highChurnRisk": perf["highRiskMembers"],
            "renewalRate": perf["renewalRate"],
            "labelledOutcomesCount": labelled_count,
            "modelMode": evaluation.get("modelMode", "rule_fallback") if evaluation else "rule_fallback",
            "lastPredictionRunAt": settings.get("lastPredictionRunAt"),
            "healthStatus": perf["healthStatus"],
        },
        "charts": {
            "monthlyRegistrations": monthly_registrations,
            "monthlyAttendance": monthly_attendance,
            "dailyAttendance": daily_attendance,
            "planDistribution": plan_distribution,
            "statusDistribution": status_distribution,
            "riskDistribution": risk_distribution,
            "renewalTrends": renewal_trends,
        },
        "lists": {
            "recentRegistrations": recent_registrations,
            "recentAttendance": recent_attendance,
            "upcomingExpiry": upcoming_expiry,
            "highRiskMembers": high_risk_members,
            "recentAlerts": alerts[:6],
            "recentFollowUps": follow_ups[:6],
        },
    }
