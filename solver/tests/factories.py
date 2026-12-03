"""Small builders for solver test scenarios. Coordinates are ~1 mile apart around (40, -83)."""

from app.schemas import CrewDay, Equipment, Job, Lead, LatLng, Member, Settings, SolveRequest, Trailer

YARD = LatLng(lat=40.0, lng=-83.0)
MONDAY = "2026-12-07"
TUESDAY = "2026-12-08"


def settings(**overrides) -> Settings:
    base = dict(yard=YARD, timeLimitSeconds=10, workers=4)
    base.update(overrides)
    return Settings(**base)


def job(job_id: str, *, east: float = 1, north: float = 0, **fields) -> Job:
    """`east`/`north` are rough miles from the yard."""
    base = dict(
        id=job_id,
        location=LatLng(lat=YARD.lat + north / 69, lng=YARD.lng + east / 53),
        manHours=4,
        recommendedTeamSize=2,
        level=1,
        mulchColor="brown",
        mulchYards=5,
        debrisYards=0,
    )
    base.update(fields)
    return Job(**base)


def crew_day(crew_id: str, date: str = MONDAY, *, level: int = 3, capacity: float = 10,
             laborers: list[tuple[str, str]] | None = None, start: str = "07:00", end: str = "16:00") -> CrewDay:
    lead_id = f"lead-{crew_id}"
    members = [Member(employeeId=lead_id, role="lead", start=start, end=end)]
    for n, (s, e) in enumerate(laborers if laborers is not None else [(start, end)]):
        members.append(Member(employeeId=f"lab-{crew_id}-{n}", start=s, end=e))
    return CrewDay(
        id=f"{crew_id}-{date}",
        date=date,
        lead=Lead(id=lead_id, level=level),
        members=members,
        trailer=Trailer(id=f"tr-{crew_id}", capacityYards=capacity),
    )


def request(jobs, crew_days, equipment=(), **setting_overrides) -> SolveRequest:
    return SolveRequest(
        weekStart=MONDAY,
        settings=settings(**setting_overrides),
        jobs=list(jobs),
        crewDays=list(crew_days),
        equipment=[e if isinstance(e, Equipment) else Equipment(**e) for e in equipment],
    )
