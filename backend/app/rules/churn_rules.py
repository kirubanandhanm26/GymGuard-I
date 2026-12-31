"""Pure, deterministic rule-based engine for GymGuard.

No AI model training is needed. Every rule is plain Python logic returning
readable explanations that the existing React UI renders directly.
"""

from __future__ import annotations

from app.rules.rule_config import RuleConfig
from app.utils.date_utils import add_days, diff_days, now_iso


def is_date_inside_freeze(date_str: str, freezes: list[dict]) -> bool:
    """Return True if a YYYY-MM-DD date falls inside any approved freeze window."""
    for frz in freezes:
        start = frz.get("startDate", "")
        end = frz.get("endDate", "")
        if start and end and start <= date_str <= end:
            return True
    return False


def get_member_freezes(periods: list[dict]) -> list[dict]:
    all_freezes: list[dict] = []
    for period in periods:
        all_freezes.extend(period.get("freezes", []))
    return all_freezes


def count_effective_inactive_days(last_visit: str | None, as_of: str, freezes: list[dict], join_date: str) -> tuple[int, int]:
    """Return (raw_days_since_last_visit, effective_days_excluding_freeze)."""
    ref_date = last_visit or join_date
    raw_days = max(0, diff_days(as_of, ref_date))
    if raw_days == 0 or not freezes:
        return raw_days, raw_days

    active_gap = 0
    for offset in range(1, raw_days + 1):
        check_day = add_days(ref_date, offset)
        if not is_date_inside_freeze(check_day, freezes):
            active_gap += 1
    return raw_days, active_gap


def classify_member_status(
    member: dict,
    periods: list[dict],
    last_visit: str | None,
    as_of: str,
    cfg: RuleConfig,
) -> str:
    """Determine membership status using explicit expiry, freeze, cancellation, and inactivity rules."""
    sorted_periods = sorted(periods, key=lambda p: p.get("endDate", ""), reverse=True)
    latest = sorted_periods[0] if sorted_periods else None
    if latest and latest.get("status") == "Cancelled":
        return "Cancelled"

    freezes = get_member_freezes(periods)
    if is_date_inside_freeze(as_of, freezes):
        return "Frozen"

    expiry = member.get("membershipExpiryDate") or as_of
    days_until_expiry = diff_days(expiry, as_of)

    if days_until_expiry < 0:
        return "Expired"
    if days_until_expiry <= cfg.expiry_reminder_days:
        return "Expiring Soon"

    _, effective_inactive = count_effective_inactive_days(
        last_visit=last_visit,
        as_of=as_of,
        freezes=freezes,
        join_date=member.get("joiningDate") or member.get("membershipStartDate") or as_of,
    )
    if effective_inactive >= cfg.inactive_warning_days:
        return "Inactive"

    return "Active"


def analyze_member_attendance(
    member: dict,
    periods: list[dict],
    attendance: list[dict],
    as_of: str,
    cfg: RuleConfig,
) -> dict:
    """Calculate attendance frequency, recency, and trend using only visits on or before as_of."""
    # Ignore any future-dated check-ins to keep evaluation leak-free
    valid_dates = sorted({a["date"] for a in attendance if a.get("date") and a["date"] <= as_of})
    last_visit = valid_dates[-1] if valid_dates else None
    freezes = get_member_freezes(periods)
    is_frozen = is_date_inside_freeze(as_of, freezes)

    join_date = member.get("joiningDate") or member.get("membershipStartDate") or as_of
    raw_inactive, eff_inactive = count_effective_inactive_days(last_visit, as_of, freezes, join_date)

    d14 = add_days(as_of, -13)
    d30 = add_days(as_of, -29)
    d60 = add_days(as_of, -59)
    prev30_end = add_days(as_of, -30)

    visits_14 = sum(1 for d in valid_dates if d >= d14)
    visits_30 = sum(1 for d in valid_dates if d >= d30)
    visits_prev_30 = sum(1 for d in valid_dates if d60 <= d <= prev30_end)
    visits_60 = visits_30 + visits_prev_30

    if visits_prev_30 > 0:
        decline_pct = round(((visits_prev_30 - visits_30) / visits_prev_30) * 100.0, 1)
    else:
        decline_pct = 0.0

    # Average days between recent visits
    gaps = [diff_days(valid_dates[i], valid_dates[i - 1]) for i in range(1, len(valid_dates))]
    avg_gap = round(sum(gaps) / len(gaps), 1) if gaps else float(eff_inactive)

    tenure_days = max(0, diff_days(as_of, join_date))
    days_until_expiry = diff_days(member.get("membershipExpiryDate") or as_of, as_of)
    membership_duration = max(
        1,
        diff_days(member.get("membershipExpiryDate") or as_of, member.get("membershipStartDate") or as_of),
    )
    prior_renewals = sum(1 for p in periods if p.get("renewalOutcome") == "Renewed")

    if is_frozen:
        pattern = "Frozen"
    elif tenure_days <= 14 and len(valid_dates) <= 3:
        pattern = "New"
    elif eff_inactive >= cfg.inactive_high_risk_days:
        pattern = "Inactive"
    elif decline_pct >= cfg.decline_moderate_pct:
        pattern = "Declining"
    elif decline_pct <= -cfg.growth_bonus_pct:
        pattern = "Growing"
    else:
        pattern = "Steady"

    return {
        "lastVisitDate": last_visit,
        "attendancePattern": pattern,
        "features": {
            "daysSinceLastVisit": raw_inactive,
            "effectiveDaysSinceLastVisit": eff_inactive,
            "visitsLast14d": visits_14,
            "visitsLast30d": visits_30,
            "visitsPrev30d": visits_prev_30,
            "visitsLast60d": visits_60,
            "attendanceFrequencyWeekly": round(visits_30 / 4.285, 2),
            "attendanceDeclinePct": decline_pct,
            "daysUntilExpiry": days_until_expiry,
            "membershipDurationDays": membership_duration,
            "tenureDays": tenure_days,
            "priorRenewalsCount": prior_renewals,
            "freezeCount": len(freezes),
            "isCurrentlyFrozen": is_frozen,
            "avgDaysBetweenVisits": avg_gap,
            "overduePayment": 1 if member.get("paymentStatus") == "Overdue" else 0,
        },
    }


def evaluate_member_churn_rules(
    member: dict,
    periods: list[dict],
    attendance: list[dict],
    as_of: str,
    cfg: RuleConfig,
) -> dict:
    """Apply transparent business rules to classify churn risk and generate actionable advice."""
    analysis = analyze_member_attendance(member, periods, attendance, as_of, cfg)
    f = analysis["features"]
    status = classify_member_status(member, periods, analysis["lastVisitDate"], as_of, cfg)

    score = 0
    factors: list[dict] = []

    # Rule 1: Frozen or Cancelled shortcut
    if status == "Frozen":
        factors.append({
            "feature": "freezeCount",
            "label": "Membership Frozen",
            "impact": "protective",
            "valueDisplay": "Paused",
            "explanation": "Inactivity penalties are paused while this approved freeze is active.",
        })
        score = 10
    elif status == "Cancelled":
        factors.append({
            "feature": "membershipStatus",
            "label": "Membership Cancelled",
            "impact": "high",
            "valueDisplay": "Cancelled",
            "explanation": "This membership has already been cancelled.",
        })
        score = 95
    else:
        # Rule 2: Inactivity rule (default 7 days warning, 14 days high risk)
        eff_gap = f["effectiveDaysSinceLastVisit"]
        if eff_gap >= cfg.inactive_high_risk_days:
            score += cfg.weight_inactive_high
            factors.append({
                "feature": "effectiveDaysSinceLastVisit",
                "label": "Extended Inactivity",
                "impact": "high",
                "valueDisplay": f"{eff_gap} days",
                "explanation": f"No check-in for {eff_gap} active days (threshold: {cfg.inactive_high_risk_days} days).",
            })
        elif eff_gap >= cfg.inactive_warning_days:
            score += cfg.weight_inactive_warning
            factors.append({
                "feature": "effectiveDaysSinceLastVisit",
                "label": "Potential Inactive Member",
                "impact": "medium",
                "valueDisplay": f"{eff_gap} days",
                "explanation": f"No check-in for {eff_gap} days (warning threshold: {cfg.inactive_warning_days} days).",
            })

        # Rule 3: Attendance decline rule
        decline = f["attendanceDeclinePct"]
        if decline >= cfg.decline_severe_pct:
            score += cfg.weight_decline_severe
            factors.append({
                "feature": "attendanceDeclinePct",
                "label": "Sharp Attendance Drop",
                "impact": "high",
                "valueDisplay": f"-{decline:.0f}%",
                "explanation": f"Visits dropped from {f['visitsPrev30d']} to {f['visitsLast30d']} over 30 days.",
            })
        elif decline >= cfg.decline_moderate_pct:
            score += cfg.weight_decline_moderate
            factors.append({
                "feature": "attendanceDeclinePct",
                "label": "Declining Attendance",
                "impact": "medium",
                "valueDisplay": f"-{decline:.0f}%",
                "explanation": f"Visits fell from {f['visitsPrev30d']} to {f['visitsLast30d']} in the last 30 days.",
            })
        elif decline <= -cfg.growth_bonus_pct and f["visitsLast30d"] >= 4:
            score += cfg.bonus_steady_growth
            factors.append({
                "feature": "attendanceDeclinePct",
                "label": "Improving Attendance",
                "impact": "protective",
                "valueDisplay": f"+{abs(decline):.0f}%",
                "explanation": f"Monthly check-ins grew from {f['visitsPrev30d']} to {f['visitsLast30d']}.",
            })

        # Rule 4: Membership expiry & renewal window rule
        days_left = f["daysUntilExpiry"]
        if days_left < 0:
            score += cfg.weight_expired
            factors.append({
                "feature": "daysUntilExpiry",
                "label": "Membership Expired",
                "impact": "high",
                "valueDisplay": f"{abs(days_left)}d ago",
                "explanation": f"Plan expired {abs(days_left)} day(s) ago (grace window: {cfg.grace_period_days}d).",
            })
        elif days_left <= cfg.expiry_reminder_days:
            score += cfg.weight_expiry_soon
            factors.append({
                "feature": "daysUntilExpiry",
                "label": "Expiring Soon",
                "impact": "high",
                "valueDisplay": f"{days_left} days",
                "explanation": f"Renewal reminder triggered within {cfg.expiry_reminder_days} days of expiry.",
            })
        elif days_left <= cfg.expiry_watchlist_days:
            score += cfg.weight_expiry_watchlist
            factors.append({
                "feature": "daysUntilExpiry",
                "label": "Approaching Expiry",
                "impact": "medium",
                "valueDisplay": f"{days_left} days",
                "explanation": f"Plan expires in {days_left} days.",
            })

        # Rule 5: Overdue payment rule
        if f["overduePayment"] == 1:
            score += cfg.weight_overdue_payment
            factors.append({
                "feature": "overduePayment",
                "label": "Overdue Payment",
                "impact": "high",
                "valueDisplay": "Overdue",
                "explanation": "Unpaid renewal balance increases churn risk.",
            })

        # Rule 6: Low monthly frequency rule (skip brand-new members)
        if f["tenureDays"] > 21 and f["visitsLast30d"] < 4:
            score += cfg.weight_low_frequency
            factors.append({
                "feature": "visitsLast30d",
                "label": "Low Visit Frequency",
                "impact": "low",
                "valueDisplay": f"{f['visitsLast30d']} / mo",
                "explanation": "Fewer than 4 gym visits in the past 30 days.",
            })

        # Rule 7: Loyalty bonus for prior renewals
        if f["priorRenewalsCount"] >= 2:
            score += cfg.bonus_loyalty_renewal
            factors.append({
                "feature": "priorRenewalsCount",
                "label": "Repeat Renewer",
                "impact": "protective",
                "valueDisplay": f"{f['priorRenewalsCount']} renewals",
                "explanation": "History of multiple renewals reduces churn likelihood.",
            })

    # Clamp score 0..100 and convert to 0.0..1.0 probability for dashboard charts
    clamped = max(0, min(100, score))
    probability = round(clamped / 100.0, 2)

    if clamped >= cfg.high_risk_score_min:
        risk_category = "High Risk"
    elif clamped >= cfg.medium_risk_score_min:
        risk_category = "Medium Risk"
    else:
        risk_category = "Low Risk"

    if not factors:
        factors.append({
            "feature": "visitsLast30d",
            "label": "Consistent Engagement",
            "impact": "protective",
            "valueDisplay": f"{f['visitsLast30d']} / mo",
            "explanation": "Regular check-ins and active membership status.",
        })

    # Actionable staff suggestion & contact consent guard
    if status == "Frozen":
        suggested_action = "Check in gently near freeze end date to welcome the member back."
    elif status == "Cancelled":
        suggested_action = "Record cancellation reason for gym performance review."
    elif risk_category == "High Risk" and 0 <= f["daysUntilExpiry"] <= cfg.expiry_reminder_days:
        suggested_action = "Priority renewal outreach: call or message with a flexible renewal offer."
    elif risk_category == "High Risk":
        suggested_action = "Schedule a supportive check-in and offer a complimentary trainer session."
    elif risk_category == "Medium Risk":
        suggested_action = "Send a friendly engagement tip and remind them about upcoming classes."
    else:
        suggested_action = "No urgent intervention needed; continue regular membership experience."

    if member.get("contactConsent", True):
        consent_note = f"Opted in for {member.get('preferredChannel', 'Email')} outreach."
    else:
        consent_note = "Do not send automated reminders — member opted out of direct contact."

    return {
        "memberId": member["id"],
        "memberCode": member["memberCode"],
        "memberName": member["fullName"],
        "asOfDate": as_of,
        "plan": member["plan"],
        "membershipStatus": status,
        "membershipExpiryDate": member["membershipExpiryDate"],
        "lastVisitDate": analysis["lastVisitDate"],
        "attendancePattern": analysis["attendancePattern"],
        "probability": probability,
        "riskScore": clamped,
        "riskCategory": risk_category,
        "modelMode": "rule_fallback",
        "features": f,
        "contributingFactors": factors,
        "suggestedAction": suggested_action,
        "consentNote": consent_note,
        "updatedAt": now_iso(),
    }


def analyze_gym_performance(members: list[dict], predictions: list[dict], memberships: list[dict]) -> dict:
    """Summarize gym retention & engagement KPIs from current records."""
    total = len(members)
    active = sum(1 for m in members if m.get("membershipStatus") == "Active")
    expiring_soon = sum(1 for m in members if m.get("membershipStatus") == "Expiring Soon")
    inactive = sum(1 for m in members if m.get("membershipStatus") == "Inactive")
    expired = sum(1 for m in members if m.get("membershipStatus") == "Expired")
    frozen = sum(1 for m in members if m.get("membershipStatus") == "Frozen")
    high_risk = sum(1 for p in predictions if p.get("riskCategory") == "High Risk")

    closed = [
        p for p in memberships
        if p.get("renewalOutcome") in ("Renewed", "Churned", "Cancelled")
    ]
    renewed = sum(1 for p in closed if p.get("renewalOutcome") == "Renewed")
    renewal_rate = round((renewed / len(closed)) * 100.0, 1) if closed else None

    return {
        "totalMembers": total,
        "activeMembers": active,
        "expiringSoonMembers": expiring_soon,
        "inactiveMembers": inactive,
        "expiredMembers": expired,
        "frozenMembers": frozen,
        "highRiskMembers": high_risk,
        "renewalRate": renewal_rate,
        "healthStatus": (
            "Strong"
            if total > 0 and (high_risk / total) < 0.2
            else ("Watch" if total > 0 and (high_risk / total) < 0.4 else "Needs Attention")
        ),
    }


def build_rule_alerts_and_reminders(
    member: dict,
    prediction: dict,
    as_of: str,
    cfg: RuleConfig,
) -> tuple[list[dict], list[dict]]:
    """Create logical one-per-event alerts and consent-aware renewal/inactivity reminders."""
    alerts: list[dict] = []
    reminders: list[dict] = []
    month_tag = as_of[:7]
    status = prediction["membershipStatus"]
    days_left = prediction["features"]["daysUntilExpiry"]
    consent = bool(member.get("contactConsent", True))
    channel = member.get("preferredChannel", "Email")
    now = now_iso()

    if status == "Frozen" or status == "Cancelled":
        return alerts, reminders

    # Renewal reminder rule (within expiry_reminder_days)
    if 0 <= days_left <= cfg.expiry_reminder_days:
        event_key = f"expiry::{member['id']}::{member['membershipExpiryDate']}"
        alerts.append({
            "eventKey": event_key,
            "memberId": member["id"],
            "memberCode": member["memberCode"],
            "memberName": member["fullName"],
            "alertType": "Membership Expiring Soon",
            "description": f"{member['plan']} plan expires in {days_left} day(s) on {member['membershipExpiryDate']}.",
            "riskLevel": "High Risk" if days_left <= 3 else "Medium Risk",
            "createdAt": now,
            "read": False,
            "resolved": False,
        })
        reminders.append({
            "eventKey": event_key,
            "memberId": member["id"],
            "memberCode": member["memberCode"],
            "memberName": member["fullName"],
            "triggerType": "Renewal Reminder",
            "channel": channel,
            "scheduledFor": as_of,
            "messagePreview": f"Hi {member['fullName']}, your {member['plan']} membership expires on {member['membershipExpiryDate']}. Renew early to keep your routine going!",
            "status": "Scheduled" if consent else "Skipped (No Consent)",
            "retryCount": 0,
            "maxRetries": 3,
            "consentVerified": consent,
            "outcomeNote": None if consent else "Blocked automatically because contact consent is off.",
            "updatedAt": now,
        })

    # High churn risk / inactivity alert rule
    if prediction["riskCategory"] == "High Risk":
        event_key = f"highrisk::{member['id']}::{month_tag}"
        eff_gap = prediction["features"]["effectiveDaysSinceLastVisit"]
        alerts.append({
            "eventKey": event_key,
            "memberId": member["id"],
            "memberCode": member["memberCode"],
            "memberName": member["fullName"],
            "alertType": "High Churn Risk",
            "description": f"Score {prediction['riskScore']}/100 ({eff_gap} active days inactive). {prediction['suggestedAction']}",
            "riskLevel": "High Risk",
            "createdAt": now,
            "read": False,
            "resolved": False,
        })
        reminders.append({
            "eventKey": event_key,
            "memberId": member["id"],
            "memberCode": member["memberCode"],
            "memberName": member["fullName"],
            "triggerType": "Inactivity Check-In",
            "channel": channel,
            "scheduledFor": as_of,
            "messagePreview": f"Hi {member['fullName']}, we haven't seen you at the gym in a bit! Let us know if you'd like to book a quick refresh session.",
            "status": "Scheduled" if consent else "Skipped (No Consent)",
            "retryCount": 0,
            "maxRetries": 3,
            "consentVerified": consent,
            "outcomeNote": None if consent else "Blocked automatically because contact consent is off.",
            "updatedAt": now,
        })

    return alerts, reminders
