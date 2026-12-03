"""Pure helpers that turn the request into numbers the CP-SAT model can use.

Mirrors src/Scheduling/{time,crew,travel}.js so the browser validator and the solver agree.
"""

import math
from datetime import date, datetime, timedelta

from .schemas import Blackout, CrewDay, Job, LatLng, Settings

NOON = 12 * 60
YARD_SCALE = 10  # yards are modelled in tenths so CP-SAT can use integers


def hhmm(value: str) -> int:
    hours, minutes = value.split(":")
    return int(hours) * 60 + int(minutes)


def js_weekday(day: date) -> int:
    """0 = Sunday ... 6 = Saturday (JavaScript Date#getDay)."""
    return day.isoweekday() % 7


def _parse_bound(value: str, is_end: bool) -> datetime:
    if len(value) == 10:  # whole day; an end date is inclusive
        parsed = datetime.fromisoformat(value)
        return parsed + timedelta(days=1) if is_end else parsed
    return datetime.fromisoformat(value)


def blackout_intervals(blackouts: list[Blackout], day_str: str) -> list[tuple[int, int]]:
    """Blackout windows that fall on `day_str`, as (start, end) minutes since midnight."""
    day = date.fromisoformat(day_str)
    day_start = datetime(day.year, day.month, day.day)
    intervals: list[tuple[int, int]] = []
    for blackout in blackouts:
        if blackout.kind == "weekly":
            if blackout.weekday == js_weekday(day):
                intervals.append((hhmm(blackout.start), hhmm(blackout.end)))
            continue
        start = _parse_bound(blackout.start, is_end=False)
        end = _parse_bound(blackout.end, is_end=True)
        lo = max(0, int((start - day_start).total_seconds() // 60))
        hi = min(24 * 60, int((end - day_start).total_seconds() // 60))
        if lo < hi:
            intervals.append((lo, hi))
    return intervals


def overlaps(start: int, end: int, intervals: list[tuple[int, int]]) -> bool:
    return any(start < b_end and b_start < end for b_start, b_end in intervals)


def is_delivery(job: Job, settings: Settings) -> bool:
    return job.mulchYards > settings.deliveryThresholdYards


def trailer_yards(job: Job, settings: Settings) -> float:
    """Mulch that rides in the crew's trailer (0 when a supplier delivers it)."""
    return 0 if is_delivery(job, settings) else job.mulchYards


def travel_minutes(a: LatLng, b: LatLng, settings: Settings) -> int:
    lat1, lng1, lat2, lng2 = map(math.radians, (a.lat, a.lng, b.lat, b.lng))
    h = math.sin((lat2 - lat1) / 2) ** 2 + math.cos(lat1) * math.cos(lat2) * math.sin((lng2 - lng1) / 2) ** 2
    miles = 2 * 3958.8 * math.asin(math.sqrt(h))
    return math.ceil(miles * settings.roadFactor / settings.avgSpeedMph * 60)


def shift(crew_day: CrewDay) -> tuple[int, int]:
    """The crew leaves the yard when the lead starts and must be back when the lead ends."""
    for member in crew_day.members:
        if member.employeeId == crew_day.lead.id:
            return hhmm(member.start), hhmm(member.end)
    return min(hhmm(m.start) for m in crew_day.members), max(hhmm(m.end) for m in crew_day.members)


def headcount(crew_day: CrewDay) -> int:
    return len(crew_day.members)


def work_duration(start: int, man_hours: float, crew_day: CrewDay, day_end: int) -> int | None:
    """Minutes on site to finish `man_hours`, given who is actually present over time.

    Returns None when the work can't finish before `day_end`.
    """
    spans = [(hhmm(m.start), hhmm(m.end)) for m in crew_day.members]
    boundaries = sorted({t for span in spans for t in span if t > start} | {day_end})
    need = man_hours * 60
    t = start
    while need > 1e-9:
        if t >= day_end:
            return None
        present = sum(1 for s, e in spans if s <= t < e)
        nxt = next((b for b in boundaries if b > t), day_end)
        nxt = min(nxt, day_end)
        if present:
            capacity = present * (nxt - t)
            if capacity >= need:
                t += math.ceil(need / present)
                need = 0
                break
            need -= capacity
        t = nxt
    if t > day_end:
        return None
    return t - start


def allowed_starts(job: Job, crew_day: CrewDay, settings: Settings) -> list[tuple[int, int]]:
    """(start, duration) pairs on the slot grid that fit the shift and avoid customer blackouts."""
    day_start, day_end = shift(crew_day)
    blocked = blackout_intervals(job.blackouts, crew_day.date)
    slot = settings.slotMinutes
    first = math.ceil(day_start / slot) * slot
    result = []
    for start in range(first, day_end, slot):
        duration = work_duration(start, job.manHours, crew_day, day_end)
        if duration is None:
            break  # later starts can only finish later
        if overlaps(start, start + duration, blocked):
            continue
        result.append((start, duration))
    return result


def ineligibility(job: Job, crew_day: CrewDay, settings: Settings, equipment_ids: set[str]) -> list[str]:
    """Reasons this crew-day can't take this job (empty list = eligible)."""
    reasons = []
    capacity = crew_day.trailer.capacityYards
    if job.location is None:
        reasons.append("Customer has no map location")
    if crew_day.lead.level < job.level:
        reasons.append(f"Needs a level {job.level} lead")
    if trailer_yards(job, settings) > capacity:
        reasons.append(f"Needs a trailer of at least {job.mulchYards:g} yd")
    if job.debrisYards > capacity:
        reasons.append("Debris is more than one trailer load")
    if job.earliestDate and crew_day.date < job.earliestDate:
        reasons.append(f"Can't start before {job.earliestDate}")
    if any(e not in equipment_ids for e in job.equipmentIds):
        reasons.append("Uses equipment that isn't in inventory")
    if not reasons and not allowed_starts(job, crew_day, settings):
        reasons.append("No time that day fits crew hours and customer blackouts")
    return reasons
