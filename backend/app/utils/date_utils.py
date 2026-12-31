"""Date arithmetic helpers using ISO YYYY-MM-DD strings (UTC)."""

from __future__ import annotations

from datetime import datetime, timedelta, timezone
import re

ISO_DATE_RE = re.compile(r"^\d{4}-\d{2}-\d{2}$")


def today_iso() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%d")


def now_iso() -> str:
    return datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")


def now_time_hhmm() -> str:
    return datetime.now(timezone.utc).strftime("%H:%M")


def parse_iso_date(value: str) -> datetime:
    clean = (value or "")[:10]
    return datetime.strptime(clean, "%Y-%m-%d").replace(tzinfo=timezone.utc)


def is_valid_iso_date(value: object) -> bool:
    if not isinstance(value, str) or not ISO_DATE_RE.match(value.strip()):
        return False
    try:
        parse_iso_date(value.strip())
        return True
    except ValueError:
        return False


def add_days(date_str: str, days: int) -> str:
    dt = parse_iso_date(date_str) + timedelta(days=int(days))
    return dt.strftime("%Y-%m-%d")


def diff_days(later_date: str, earlier_date: str) -> int:
    """Return whole-day difference (later_date - earlier_date)."""
    delta = parse_iso_date(later_date) - parse_iso_date(earlier_date)
    return delta.days


def recent_month_windows(count: int = 6) -> list[dict]:
    """Return the last `count` calendar months (oldest first) as {key, label}."""
    now = datetime.now(timezone.utc)
    months = []
    for offset in range(count - 1, -1, -1):
        year = now.year
        month = now.month - offset
        while month <= 0:
            month += 12
            year -= 1
        dt = datetime(year, month, 1, tzinfo=timezone.utc)
        months.append({
            "key": dt.strftime("%Y-%m"),
            "label": dt.strftime("%b"),
        })
    return months
