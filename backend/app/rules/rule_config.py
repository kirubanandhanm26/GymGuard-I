"""Configurable business rules for GymGuard's rule-based churn & retention engine."""

from __future__ import annotations

from dataclasses import dataclass


@dataclass(frozen=True)
class RuleConfig:
    # Attendance inactivity thresholds (days since last check-in, excluding active freeze)
    inactive_warning_days: int = 7        # Potential inactive member
    inactive_high_risk_days: int = 14     # Strong churn signal

    # Membership expiry windows
    expiry_reminder_days: int = 7         # Generate renewal reminder within N days
    expiry_watchlist_days: int = 14       # Early risk score increase window
    grace_period_days: int = 14           # Days after expiry before marked non-renewed

    # Attendance trend thresholds (compare last 30d vs previous 30d)
    decline_moderate_pct: float = 25.0    # >= 25% drop adds medium risk points
    decline_severe_pct: float = 50.0      # >= 50% drop adds high risk points
    growth_bonus_pct: float = 20.0        # >= 20% increase lowers risk slightly

    # Score bands (0 to 100 points mapped to probability 0.0 to 1.0)
    high_risk_score_min: int = 60
    medium_risk_score_min: int = 30

    # Point weights for transparent scoring
    weight_inactive_warning: int = 22
    weight_inactive_high: int = 38
    weight_decline_moderate: int = 18
    weight_decline_severe: int = 28
    weight_expiry_soon: int = 20
    weight_expiry_watchlist: int = 10
    weight_expired: int = 32
    weight_overdue_payment: int = 18
    weight_low_frequency: int = 12
    bonus_loyalty_renewal: int = -12
    bonus_steady_growth: int = -10


def build_rule_config_from_settings(settings: dict | None = None) -> RuleConfig:
    """Create a RuleConfig overriding defaults from gym settings stored in MongoDB."""
    s = settings or {}
    inactivity = int(s.get("inactivityThresholdDays") or 7)
    expiry_warn = int(s.get("expiryWarningDays") or 7)
    grace = int(s.get("gracePeriodDays") or 14)
    return RuleConfig(
        inactive_warning_days=max(3, inactivity),
        inactive_high_risk_days=max(inactivity + 7, 14),
        expiry_reminder_days=max(3, expiry_warn),
        expiry_watchlist_days=max(expiry_warn + 7, 14),
        grace_period_days=max(0, grace),
    )
