"""Prediction & alert orchestration service connecting MongoDB data to the rule-based engine."""

from __future__ import annotations

from collections import defaultdict
from pymongo.database import Database

from app.database import strip_mongo_ids
from app.models.schemas import make_id
from app.rules import (
    build_rule_alerts_and_reminders,
    build_rule_config_from_settings,
    evaluate_member_churn_rules,
)
from app.services.auth_service import get_settings, save_evaluation, save_settings
from app.utils.date_utils import now_iso, today_iso


def _group_by_member(docs: list[dict]) -> dict[str, list[dict]]:
    grouped: dict[str, list[dict]] = defaultdict(list)
    for doc in docs:
        mid = doc.get("memberId")
        if mid:
            grouped[mid].append(doc)
    return grouped


def run_rule_engine(db: Database, *, grace_period_days: int | None = None, as_of: str | None = None) -> dict:
    """Recompute every member's status, rule-based churn risk score, and alerts from live MongoDB data."""
    run_date = as_of or today_iso()
    settings = get_settings(db)
    if grace_period_days is not None:
        settings["gracePeriodDays"] = max(0, min(60, int(grace_period_days)))

    cfg = build_rule_config_from_settings(settings)

    members = strip_mongo_ids(list(db.members.find({})))
    memberships = strip_mongo_ids(list(db.memberships.find({})))
    attendance = strip_mongo_ids(list(db.attendance.find({})))

    periods_by_member = _group_by_member(memberships)
    attendance_by_member = _group_by_member(attendance)

    predictions: list[dict] = []
    for member in members:
        pred = evaluate_member_churn_rules(
            member=member,
            periods=periods_by_member.get(member["id"], []),
            attendance=attendance_by_member.get(member["id"], []),
            as_of=run_date,
            cfg=cfg,
        )
        predictions.append(pred)

        # Keep member's stored membershipStatus synced with rule result
        db.members.update_one(
            {"id": member["id"]},
            {"$set": {"membershipStatus": pred["membershipStatus"]}},
        )

        # Persist latest prediction (one document per member)
        db.predictions.replace_one({"memberId": member["id"]}, pred, upsert=True)

    # Sort highest risk first
    predictions.sort(key=lambda p: p["probability"], reverse=True)

    labelled_count = sum(
        1 for p in memberships if p.get("renewalOutcome") in ("Renewed", "Churned", "Cancelled")
    )
    now = now_iso()
    evaluation = {
        "modelMode": "rule_fallback",
        "modelName": "Configurable Rule-Based Churn Engine",
        "gracePeriodDays": cfg.grace_period_days,
        "cutoffDate": run_date,
        "totalLabelledPeriods": labelled_count,
        "trainSize": 0,
        "testSize": 0,
        "positiveRateTrain": 0,
        "positiveRateTest": 0,
        "classWeights": {"negative": 1.0, "positive": 1.0},
        "minimumLabelsRequired": int(settings.get("minimumLabelsForML", 20)),
        "fallbackReason": (
            f"Rule engine active: inactivity warning >= {cfg.inactive_warning_days}d, "
            f"high risk >= {cfg.inactive_high_risk_days}d, "
            f"renewal reminder within {cfg.expiry_reminder_days}d of expiry."
        ),
        "featureWeights": [
            {"feature": "effectiveDaysSinceLastVisit", "label": "Inactivity Days", "weight": cfg.weight_inactive_high},
            {"feature": "attendanceDeclinePct", "label": "Attendance Drop", "weight": cfg.weight_decline_severe},
            {"feature": "daysUntilExpiry", "label": "Expiry Window", "weight": cfg.weight_expiry_soon},
            {"feature": "overduePayment", "label": "Overdue Payment", "weight": cfg.weight_overdue_payment},
            {"feature": "priorRenewalsCount", "label": "Repeat Renewal Bonus", "weight": cfg.bonus_loyalty_renewal},
        ],
        "mlMetrics": None,
        "baselineMetrics": None,
        "evaluatedAt": now,
    }

    settings["lastPredictionRunAt"] = now
    save_settings(db, settings)
    save_evaluation(db, evaluation)

    # Auto-sync logical reminders/alerts if enabled
    if settings.get("reminderAutoSchedule", True):
        sync_alerts_and_reminders(db, run_date)

    return {"evaluation": evaluation, "predictions": predictions, "lastUpdatedAt": now}


def sync_alerts_and_reminders(db: Database, as_of: str | None = None) -> dict:
    """Create at most one logical alert & reminder per eventKey (never duplicates)."""
    run_date = as_of or today_iso()
    settings = get_settings(db)
    cfg = build_rule_config_from_settings(settings)

    members = strip_mongo_ids(list(db.members.find({})))
    predictions = {p["memberId"]: p for p in strip_mongo_ids(list(db.predictions.find({})))}

    alerts_created = 0
    reminders_created = 0

    for member in members:
        pred = predictions.get(member["id"])
        if not pred:
            continue
        new_alerts, new_reminders = build_rule_alerts_and_reminders(member, pred, run_date, cfg)
        for alert in new_alerts:
            existing = db.alerts.find_one({"eventKey": alert["eventKey"]})
            if not existing:
                alert["id"] = make_id("alt")
                db.alerts.insert_one(alert)
                alerts_created += 1
        for reminder in new_reminders:
            existing = db.reminders.find_one({"eventKey": reminder["eventKey"]})
            if not existing:
                reminder["id"] = make_id("rem")
                db.reminders.insert_one(reminder)
                reminders_created += 1

    return {
        "alertsAdded": alerts_created,
        "remindersAdded": reminders_created,
        "syncedAt": now_iso(),
    }
