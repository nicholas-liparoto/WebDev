from app.model import solve
from app.schemas import Blackout

from tests.factories import MONDAY, TUESDAY, crew_day, job, request


def route_for(result, crew_day_id):
    return next(r for r in result.routes if r.crewDayId == crew_day_id)


def kinds(route):
    """Compact view of a route, e.g. ['load', 'B', 'A', 'dump']."""
    return [s.jobId if s.type == "job" else s.type for s in route.stops]


def placement(result):
    return {s.jobId: (r.crewDayId, s) for r in result.routes for s in r.stops if s.type == "job"}


def test_user_example_non_debris_job_goes_first_on_shared_load():
    result = solve(request(
        [job("debris", mulchYards=5, debrisYards=3, east=1), job("clean", mulchYards=5, east=1.5)],
        [crew_day("A")],
    ))
    assert kinds(route_for(result, f"A-{MONDAY}")) == ["load", "clean", "debris", "dump"]


def test_same_color_pair_shares_one_load():
    result = solve(request([job("a", mulchYards=5), job("b", mulchYards=5, east=2)], [crew_day("A")]))
    route = route_for(result, f"A-{MONDAY}")
    assert [s.type for s in route.stops] == ["load", "job", "job"]
    assert route.stops[0].yards == 10


def test_color_change_requires_a_yard_reload():
    result = solve(request(
        [job("brown", mulchYards=4), job("black", mulchYards=4, mulchColor="black", east=2)],
        [crew_day("A")],
    ))
    route = route_for(result, f"A-{MONDAY}")
    assert [s.type for s in route.stops] == ["load", "job", "yard", "job"]
    assert route.stops[2].actions == ["load"]


def test_over_capacity_requires_a_reload():
    result = solve(request([job("a", mulchYards=6), job("b", mulchYards=6, east=2)], [crew_day("A")]))
    assert [s.type for s in route_for(result, f"A-{MONDAY}").stops] == ["load", "job", "yard", "job"]


def test_delivery_job_skips_trailer_and_prefers_afternoon():
    result = solve(request(
        [job("a", mulchYards=5, manHours=2), job("b", mulchYards=5, east=2, manHours=2),
         job("big", mulchYards=20, east=3, manHours=4)],
        [crew_day("A")],
    ))
    route = route_for(result, f"A-{MONDAY}")
    assert [s.type for s in route.stops].count("yard") == 0  # 5 + 5 fits; delivery doesn't use the trailer
    big = next(s for s in route.stops if s.jobId == "big")
    assert big.start >= 12 * 60


def test_eleven_yards_only_fits_the_twelve_yard_trailer():
    result = solve(request([job("j", mulchYards=11)], [crew_day("small", capacity=10), crew_day("big", capacity=12)]))
    assert placement(result)["j"][0] == f"big-{MONDAY}"


def test_gm_is_never_double_booked():
    jobs = [job("g1", requiresGM=True, gmMinutes=30), job("g2", requiresGM=True, gmMinutes=30, north=1)]
    result = solve(request(jobs, [crew_day("A"), crew_day("B")]))
    starts = sorted(s.start for _, s in placement(result).values())
    assert len(starts) == 2
    assert starts[1] - starts[0] >= 30 + 15


def test_non_shareable_equipment_stays_with_one_crew_per_day():
    jobs = [job(f"e{i}", manHours=6, equipmentIds=["skid"], east=i) for i in range(3)]
    result = solve(request(jobs, [crew_day("A"), crew_day("B")],
                           equipment=[{"id": "skid", "quantity": 1, "shareable": False}]))
    crews = {crew for crew, _ in placement(result).values()}
    assert len(crews) == 1


def test_customer_blackout_moves_job_to_another_day():
    blocked = job("j", blackouts=[Blackout(kind="weekly", weekday=1, start="00:00", end="23:59")])
    result = solve(request([blocked], [crew_day("A", MONDAY), crew_day("A", TUESDAY)]))
    assert placement(result)["j"][0] == f"A-{TUESDAY}"


def test_under_qualified_lead_leaves_job_unassigned_with_reason():
    result = solve(request([job("hard", level=3)], [crew_day("A", level=1)]))
    assert result.unassigned[0].jobId == "hard"
    assert "Needs a level 3 lead" in result.unassigned[0].reasons


def test_debris_job_is_always_followed_by_a_dump():
    jobs = [job(f"d{i}", debrisYards=2, mulchYards=3, manHours=1.5, east=i) for i in range(3)]
    result = solve(request(jobs, [crew_day("A")]))
    stops = route_for(result, f"A-{MONDAY}").stops
    for current, following in zip(stops, stops[1:] + [None]):
        if current.type == "job":
            assert following is not None and (following.type == "dump" or "dump" in following.actions)


def test_team_size_preference_picks_matching_crew():
    small = job("small", recommendedTeamSize=2)
    result = solve(request([small], [crew_day("pair"), crew_day("five", laborers=[("07:00", "16:00")] * 4)]))
    assert placement(result)["small"][0] == f"pair-{MONDAY}"


def test_realistic_week_schedules_most_jobs_quickly():
    """~40 jobs over 19 crew-days, like scripts/seed.mjs produces."""
    import random

    rng = random.Random(7)
    days = ["2026-12-07", "2026-12-08", "2026-12-09", "2026-12-10", "2026-12-11"]
    crews = [
        crew_day(name, d, level=level, capacity=cap, laborers=[("07:00", "15:30")] * size, end="15:30")
        for d in days
        for name, level, cap, size in [("J", 3, 10, 3), ("C", 2, 12, 2), ("R", 2, 10, 2), ("M", 1, 12, 2)]
        if not (name == "M" and d == days[-1])
    ]
    jobs = []
    for i in range(40):
        yards = 18 if i % 13 == 5 else rng.randint(2, 9)
        jobs.append(job(
            f"j{i}", east=rng.uniform(-10, 10), north=rng.uniform(-10, 10),
            mulchYards=yards, debrisYards=rng.choice([0, 0, 0, 3]),
            mulchColor=rng.choice(["brown", "brown", "black", "red"]),
            manHours=round(yards * 0.8 + 1.5, 1), level=rng.choice([1, 1, 2, 3]),
            requiresGM=(i % 6 == 0),
        ))
    result = solve(request(jobs, crews, timeLimitSeconds=30, workers=8))
    assert result.status in ("OPTIMAL", "FEASIBLE")
    assert result.metrics["jobsScheduled"] >= 36
