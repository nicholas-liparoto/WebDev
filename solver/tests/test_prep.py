from app import prep
from app.schemas import Blackout

from tests.factories import MONDAY, crew_day, job, settings


def test_full_crew_duration_is_man_hours_over_headcount():
    crew = crew_day("A", laborers=[("07:00", "16:00")])  # lead + 1 laborer
    assert prep.work_duration(8 * 60, 4, crew, 16 * 60) == 120


def test_half_day_laborer_stretches_the_job():
    crew = crew_day("A", laborers=[("07:00", "12:00")])
    # 11:00-12:00 two people (2 man-hours), then the lead alone needs 2 more hours
    assert prep.work_duration(11 * 60, 4, crew, 16 * 60) == 180


def test_job_that_cannot_finish_returns_none():
    crew = crew_day("A")
    assert prep.work_duration(15 * 60, 8, crew, 16 * 60) is None


def test_weekly_and_dated_blackouts():
    blackouts = [
        Blackout(kind="weekly", weekday=1, start="08:00", end="10:00"),  # Mondays
        Blackout(kind="dates", start="2026-12-07T14:00", end="2026-12-07T15:00"),
        Blackout(kind="dates", start="2026-12-09", end="2026-12-09"),  # whole Wednesday
    ]
    assert prep.blackout_intervals(blackouts, MONDAY) == [(480, 600), (840, 900)]
    assert prep.blackout_intervals(blackouts, "2026-12-08") == []
    assert prep.blackout_intervals(blackouts, "2026-12-09") == [(0, 1440)]


def test_allowed_starts_skip_blackouts():
    j = job("j", manHours=2, blackouts=[Blackout(kind="weekly", weekday=1, start="08:00", end="12:00")])
    starts = [s for s, _ in prep.allowed_starts(j, crew_day("A"), settings())]
    assert 7 * 60 in starts  # 07:00-08:00 fits before the blackout
    assert all(not (7 * 60 < s < 12 * 60) for s in starts)


def test_delivery_threshold_and_trailer_yards():
    s = settings()
    assert prep.trailer_yards(job("a", mulchYards=12), s) == 12
    assert prep.trailer_yards(job("b", mulchYards=15), s) == 0
    assert prep.is_delivery(job("b", mulchYards=15), s)


def test_ineligibility_reasons():
    s = settings()
    crew = crew_day("A", level=1, capacity=10)
    assert prep.ineligibility(job("ok"), crew, s, set()) == []
    assert "Needs a level 3 lead" in prep.ineligibility(job("lvl", level=3), crew, s, set())
    assert any("trailer" in r for r in prep.ineligibility(job("big", mulchYards=11), crew, s, set()))
    assert any("equipment" in r for r in prep.ineligibility(job("eq", equipmentIds=["x"]), crew, s, set()))
