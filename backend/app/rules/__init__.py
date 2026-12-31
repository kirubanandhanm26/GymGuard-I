"""Rule-based churn and retention engine for GymGuard."""

from app.rules.rule_config import RuleConfig, build_rule_config_from_settings
from app.rules.churn_rules import (
    analyze_gym_performance,
    analyze_member_attendance,
    build_rule_alerts_and_reminders,
    classify_member_status,
    evaluate_member_churn_rules,
)

__all__ = [
    "RuleConfig",
    "build_rule_config_from_settings",
    "analyze_gym_performance",
    "analyze_member_attendance",
    "build_rule_alerts_and_reminders",
    "classify_member_status",
    "evaluate_member_churn_rules",
]
