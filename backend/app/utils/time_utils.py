from datetime import date, datetime, time, timedelta, timezone
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError


def safe_zoneinfo(tz_name: str | None) -> ZoneInfo:
    if not tz_name:
        return ZoneInfo("UTC")
    try:
        return ZoneInfo(tz_name)
    except ZoneInfoNotFoundError:
        return ZoneInfo("UTC")


def utc_now() -> datetime:
    return datetime.now(timezone.utc)


def ymd_in_tz(dt: datetime, tz_name: str | None) -> str:
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(safe_zoneinfo(tz_name)).date().isoformat()


def local_date_in_tz(dt: datetime, tz_name: str | None) -> date:
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(safe_zoneinfo(tz_name)).date()


def zoned_to_utc(ymd: str | date, hhmm: str, tz_name: str | None) -> datetime:
    """Convert a wall-clock date + time in an IANA timezone to a UTC datetime."""
    d = date.fromisoformat(ymd) if isinstance(ymd, str) else ymd
    parts = hhmm.split(":")
    hh = int(parts[0])
    mm = int(parts[1]) if len(parts) > 1 else 0
    ss = int(parts[2]) if len(parts) > 2 else 0
    local_dt = datetime.combine(d, time(hh, mm, ss), tzinfo=safe_zoneinfo(tz_name))
    return local_dt.astimezone(timezone.utc)


def dow_js(d: date) -> int:
    """Return weekday matching JavaScript Date.getUTCDay(): Sunday=0 .. Saturday=6."""
    return (d.weekday() + 1) % 7


def add_days_ymd(ymd: str, days: int) -> str:
    return (date.fromisoformat(ymd) + timedelta(days=days)).isoformat()


def diff_days_ymd(a: str | date, b: str | date) -> int:
    da = date.fromisoformat(a) if isinstance(a, str) else a
    db = date.fromisoformat(b) if isinstance(b, str) else b
    return (da - db).days
