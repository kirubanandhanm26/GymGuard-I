"""Unit tests for GymGuard's pure Python rule-based engine, date utils, and CSV validators."""

import os
import sys
import unittest

# Allow running directly from project root or backend/
BACKEND_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
if BACKEND_DIR not in sys.path:
    sys.path.insert(0, BACKEND_DIR)

from app.rules import (
    RuleConfig,
    analyze_gym_performance,
    build_rule_alerts_and_reminders,
    evaluate_member_churn_rules,
)
from app.services.csv_import_service import (
    parse_csv_rows,
    validate_attendance_import_rows,
    validate_member_import_rows,
)


class TestRuleBasedEngine(unittest.TestCase):
    def setUp(self):
        self.cfg = RuleConfig()
        self.as_of = "2026-12-23"

    def _base_member(self, **overrides):
        doc = {
            "id": "mem-1",
            "memberCode": "GG-1001",
            "fullName": "Alex Rivera",
            "plan": "Monthly",
            "joiningDate": "2026-09-01",
            "membershipStartDate": "2026-12-01",
            "membershipExpiryDate": "2027-01-15",
            "paymentStatus": "Paid",
            "contactConsent": True,
            "preferredChannel": "Email",
        }
        doc.update(overrides)
        return doc

    def test_inactive_after_7_days(self):
        member = self._base_member()
        attendance = [{"date": "2026-12-15"}]  # 8 days ago
        pred = evaluate_member_churn_rules(member, [], attendance, self.as_of, self.cfg)
        self.assertEqual(pred["membershipStatus"], "Inactive")
        self.assertEqual(pred["features"]["effectiveDaysSinceLastVisit"], 8)
        self.assertTrue(any(f["label"] == "Potential Inactive Member" for f in pred["contributingFactors"]))

    def test_active_steady_member_is_low_risk(self):
        member = self._base_member()
        attendance = [
            {"date": "2026-12-22"},
            {"date": "2026-12-20"},
            {"date": "2026-12-18"},
            {"date": "2026-12-15"},
            {"date": "2026-12-12"},
            {"date": "2026-12-09"},
        ]
        pred = evaluate_member_churn_rules(member, [], attendance, self.as_of, self.cfg)
        self.assertEqual(pred["membershipStatus"], "Active")
        self.assertEqual(pred["riskCategory"], "Low Risk")

    def test_declining_attendance_and_expiring_soon_is_high_risk(self):
        member = self._base_member(membershipExpiryDate="2026-12-28")  # 5 days left
        # 10 visits in prev 30d window, only 2 visits in last 30d window (most recent 5 days ago)
        attendance = [{"date": f"2026-11-{day:02d}"} for day in range(1, 21, 2)]
        attendance += [{"date": "2026-12-05"}, {"date": "2026-12-18"}]
        pred = evaluate_member_churn_rules(member, [], attendance, self.as_of, self.cfg)
        self.assertEqual(pred["membershipStatus"], "Expiring Soon")
        self.assertEqual(pred["attendancePattern"], "Declining")
        self.assertEqual(pred["riskCategory"], "High Risk")

    def test_future_checkins_ignored_no_leakage(self):
        member = self._base_member()
        attendance = [{"date": "2026-12-01"}, {"date": "2026-12-30"}]  # future visit must be ignored
        pred = evaluate_member_churn_rules(member, [], attendance, self.as_of, self.cfg)
        self.assertEqual(pred["lastVisitDate"], "2026-12-01")
        self.assertEqual(pred["features"]["effectiveDaysSinceLastVisit"], 22)

    def test_approved_freeze_pauses_inactivity_penalty(self):
        member = self._base_member()
        periods = [{
            "status": "Frozen",
            "freezes": [{"startDate": "2026-12-10", "endDate": "2026-12-31"}],
        }]
        attendance = [{"date": "2026-12-09"}]
        pred = evaluate_member_churn_rules(member, periods, attendance, self.as_of, self.cfg)
        self.assertEqual(pred["membershipStatus"], "Frozen")
        self.assertEqual(pred["riskCategory"], "Low Risk")
        self.assertEqual(pred["features"]["effectiveDaysSinceLastVisit"], 0)
        alerts, reminders = build_rule_alerts_and_reminders(member, pred, self.as_of, self.cfg)
        self.assertEqual(alerts, [])
        self.assertEqual(reminders, [])

    def test_expiry_reminder_respects_contact_consent_and_event_key(self):
        member = self._base_member(membershipExpiryDate="2026-12-27", contactConsent=False)
        pred = evaluate_member_churn_rules(member, [], [{"date": "2026-12-22"}], self.as_of, self.cfg)
        alerts, reminders = build_rule_alerts_and_reminders(member, pred, self.as_of, self.cfg)
        self.assertEqual(len(alerts), 1)
        self.assertEqual(alerts[0]["eventKey"], "expiry::mem-1::2026-12-27")
        self.assertEqual(reminders[0]["status"], "Skipped (No Consent)")
        self.assertFalse(reminders[0]["consentVerified"])

    def test_gym_performance_summary(self):
        members = [
            {"membershipStatus": "Active"},
            {"membershipStatus": "Expiring Soon"},
            {"membershipStatus": "Inactive"},
        ]
        preds = [
            {"riskCategory": "Low Risk"},
            {"riskCategory": "Medium Risk"},
            {"riskCategory": "High Risk"},
        ]
        memberships = [
            {"renewalOutcome": "Renewed"},
            {"renewalOutcome": "Renewed"},
            {"renewalOutcome": "Churned"},
        ]
        perf = analyze_gym_performance(members, preds, memberships)
        self.assertEqual(perf["totalMembers"], 3)
        self.assertEqual(perf["highRiskMembers"], 1)
        self.assertEqual(perf["renewalRate"], 66.7)

    def test_csv_import_validation_and_duplicate_protection(self):
        member_csv = (
            "fullName,email,plan,paymentStatus\n"
            "Maya Patel,maya@example.com,Monthly,Paid\n"
            "Dup User,existing@example.com,Yearly,Paid\n"
            "X,bad-email,Monthly,Paid\n"
        )
        rows = parse_csv_rows(member_csv)
        res = validate_member_import_rows(rows, {"existing@example.com"})
        self.assertEqual(len(res["validRows"]), 1)
        self.assertEqual(res["duplicatesSkipped"], 1)
        self.assertEqual(len(res["errors"]), 1)

        att_csv = "memberCode,date,checkInTime\nGG-1001,2026-12-22,08:30\nGG-1001,2026-12-22,09:00\n"
        att_res = validate_attendance_import_rows(parse_csv_rows(att_csv), set())
        self.assertEqual(len(att_res["validRows"]), 1)
        self.assertEqual(att_res["duplicatesSkipped"], 1)

    def test_password_hashing_and_jwt_lifecycle(self):
        from app.utils.auth_utils import (
            hash_password,
            revoke_token,
            sign_jwt,
            verify_jwt,
            verify_password,
        )

        hashed = hash_password("StrongPass!123")
        self.assertTrue(hashed.startswith("scrypt$"))
        self.assertTrue(verify_password("StrongPass!123", hashed))
        self.assertFalse(verify_password("WrongPass!123", hashed))

        user = {"id": "usr-1", "email": "owner@gym.com", "name": "Owner", "role": "admin"}
        token = sign_jwt(user)
        payload = verify_jwt(token)
        self.assertIsNotNone(payload)
        self.assertEqual(payload["role"], "admin")

        # Tampered token must be rejected
        self.assertIsNone(verify_jwt(token + "x"))

        # Revoked token must be rejected after logout
        revoke_token(token)
        self.assertIsNone(verify_jwt(token))


if __name__ == "__main__":
    unittest.main()
