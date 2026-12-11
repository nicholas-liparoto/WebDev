"""Weekly mulch-route model on OR-Tools CP-SAT.

Each crew-day is one route: a circuit that starts and ends at the yard (node 0) and visits
optional job nodes and optional mid-day yard nodes (dump debris and/or reload mulch).

Trailer rules are encoded on the arcs:
  * a job may directly follow another job only if both use the same mulch color (delivery
    jobs carry no trailer mulch and just pass the current color through),
  * nothing but a yard visit (or the end of the day) may follow a debris job,
  * the running yards since the last yard visit may not exceed the trailer's capacity.

Labor: each route has a departure and a return time. Laborers are paid from departure (or when
they arrive, if later) until the crew is back; the lead also clocks in `leadShopMinutes` before
departure. The lead's day is capped at `maxDayMinutes`, a lead works at most `maxDaysPerLead`
days, and nobody may pass `weeklyMaxHours`. The objective is mostly paid person-minutes, so the
solver fills days, starts early and leaves unneeded crew-days empty.
"""

import time
from collections import defaultdict
from dataclasses import dataclass, field

from ortools.sat.python import cp_model

from . import prep
from .schemas import CrewDay, Job, Route, SolveRequest, SolveResponse, Stop, Unassigned

W_UNASSIGNED = 10_000
W_PAID = 1  # per paid person-minute
W_OVER_TARGET = 3  # extra per minute a person works past weeklyTargetHours
W_DRIVE = 1  # per truck-minute (fuel and wear on top of the crew's paid time)
W_CREW_DAY = 240  # per crew sent out: favours a few full days over many short ones
W_YARD_VISIT = 10
W_TEAM_SIZE = 15
W_EARLY_DELIVERY = 1  # per minute a delivery job starts before noon


@dataclass
class JobNode:
    job: Job
    node: int
    present: cp_model.IntVar
    start: cp_model.IntVar
    end: cp_model.IntVar
    load: cp_model.IntVar
    color: cp_model.IntVar
    trailer_yards: int  # tenths of a yard
    delivery: bool
    debris: bool


@dataclass
class YardNode:
    node: int
    used: cp_model.IntVar
    arrive: cp_model.IntVar
    dump: cp_model.IntVar
    load: cp_model.IntVar


@dataclass
class RouteModel:
    crew_day: CrewDay
    day_start: int
    day_end: int
    empty: cp_model.IntVar
    depart: cp_model.IntVar
    ret: cp_model.IntVar
    jobs: list[JobNode] = field(default_factory=list)
    yards: list[YardNode] = field(default_factory=list)
    arcs: list[tuple[int, int, cp_model.IntVar, int]] = field(default_factory=list)  # (from, to, literal, minutes)


def solve(request: SolveRequest) -> SolveResponse:
    started = time.perf_counter()
    settings = request.settings
    model = cp_model.CpModel()

    equipment = {e.id: e for e in request.equipment}
    colors = {c: i + 1 for i, c in enumerate(sorted({j.mulchColor for j in request.jobs if j.mulchColor}))}
    color_names = {v: k for k, v in colors.items()}
    n_colors = len(colors)

    reasons: dict[str, list[str]] = defaultdict(list)
    eligible: dict[str, list[tuple[CrewDay, list[tuple[int, int]]]]] = defaultdict(list)
    for job in request.jobs:
        for crew_day in request.crewDays:
            why = prep.ineligibility(job, crew_day, settings, set(equipment))
            if why:
                reasons[job.id].extend(why)
            else:
                eligible[job.id].append((crew_day, prep.allowed_starts(job, crew_day, settings)))

    routes: list[RouteModel] = []
    presence_by_job: dict[str, list[cp_model.IntVar]] = defaultdict(list)
    objective = []

    for crew_day in request.crewDays:
        day_start, day_end = prep.shift(crew_day)
        rid = crew_day.id
        shop = settings.leadShopMinutes
        route = RouteModel(
            crew_day, day_start, day_end, model.NewBoolVar(f"empty_{rid}"),
            model.NewIntVar(min(day_start + shop, day_end), day_end, f"depart_{rid}"),
            model.NewIntVar(day_start, day_end, f"return_{rid}"),
        )
        cap = round(crew_day.trailer.capacityYards * prep.YARD_SCALE)
        crew_size = prep.headcount(crew_day)

        for job in request.jobs:
            options = next((starts for cd, starts in eligible[job.id] if cd.id == rid), None)
            if not options:
                continue
            node = len(route.jobs) + 1
            tag = f"{job.id}_{rid}"
            present = model.NewBoolVar(f"x_{tag}")
            idx = model.NewIntVar(0, len(options) - 1, f"idx_{tag}")
            start = model.NewIntVar(day_start, day_end, f"s_{tag}")
            duration = model.NewIntVar(0, day_end - day_start, f"d_{tag}")
            model.AddElement(idx, [s for s, _ in options], start)
            model.AddElement(idx, [d for _, d in options], duration)
            end = model.NewIntVar(day_start, day_end, f"e_{tag}")
            model.Add(end == start + duration)
            delivery = prep.is_delivery(job, settings)
            ty = round(prep.trailer_yards(job, settings) * prep.YARD_SCALE)
            if delivery or not job.mulchColor:
                color = model.NewIntVar(0, n_colors, f"c_{tag}")
            else:
                color = model.NewConstant(colors[job.mulchColor])
            jn = JobNode(job, node, present, start, end, model.NewIntVar(ty, cap, f"l_{tag}"), color,
                         ty, delivery, job.debrisYards > 0)
            route.jobs.append(jn)
            presence_by_job[job.id].append(present)
            model.AddImplication(present, route.empty.Not())

            objective.append(present * (W_TEAM_SIZE * abs(crew_size - job.recommendedTeamSize)))
            if delivery:
                early = model.NewIntVar(0, prep.NOON, f"early_{tag}")
                model.Add(early >= prep.NOON - start)
                objective.append(W_EARLY_DELIVERY * early)

        n_yards = min(settings.maxYardVisitsPerDay, len(route.jobs))
        for k in range(n_yards):
            node = len(route.jobs) + 1 + k
            yard = YardNode(
                node,
                model.NewBoolVar(f"yu_{rid}_{k}"),
                model.NewIntVar(day_start, day_end, f"ya_{rid}_{k}"),
                model.NewIntVar(0, settings.dumpMinutes, f"yd_{rid}_{k}"),
                model.NewIntVar(0, settings.loadMinutes, f"yl_{rid}_{k}"),
            )
            if route.yards:
                model.AddImplication(yard.used, route.yards[-1].used)  # break symmetry
            route.yards.append(yard)
            objective.append(W_YARD_VISIT * yard.used)

        _add_arcs(model, route, settings, cap, colors)
        if not route.jobs:
            model.Add(route.empty == 1)
        routes.append(route)
        for _, _, lit, minutes in route.arcs:
            if minutes:
                objective.append(W_DRIVE * minutes * lit)

    # each job at most once; unassigned jobs are heavily penalised
    scheduled = []
    for job in request.jobs:
        if presence_by_job[job.id]:
            model.AddAtMostOne(presence_by_job[job.id])
            objective.append(W_UNASSIGNED * (1 - sum(presence_by_job[job.id])))
            scheduled.extend((x, job.manHours) for x in presence_by_job[job.id])
        else:
            objective.append(W_UNASSIGNED)
    for route in routes:
        objective.append(W_CREW_DAY * route.empty.Not())

    _add_day_constraints(model, routes, equipment, settings)
    objective.extend(_add_labor(model, routes, settings))
    solver, status = _solve_in_two_passes(model, scheduled, sum(objective), settings)
    status_name = solver.StatusName(status)

    if status not in (cp_model.OPTIMAL, cp_model.FEASIBLE):
        return SolveResponse(
            status=status_name,
            objective=None,
            routes=[],
            unassigned=[Unassigned(jobId=j.id, reasons=["Solver found no schedule within the time limit"])
                        for j in request.jobs],
            metrics={"solveSeconds": round(time.perf_counter() - started, 2)},
        )

    out_routes = [_extract_route(solver, r, settings, color_names) for r in routes if not solver.Value(r.empty)]
    assigned = {s.jobId for r in out_routes for s in r.stops if s.type == "job"}
    hours = paid_hours(out_routes, request.crewDays)
    unassigned = []
    for job in request.jobs:
        if job.id in assigned:
            continue
        if eligible[job.id]:
            why = ["No room this week once crew hours, trailer trips, GM and equipment limits are applied"]
        else:
            why = _summarize_reasons(reasons[job.id], len(request.crewDays))
        unassigned.append(Unassigned(jobId=job.id, reasons=why))

    return SolveResponse(
        status=status_name,
        objective=solver.ObjectiveValue(),
        routes=out_routes,
        unassigned=unassigned,
        metrics={
            "jobsScheduled": len(assigned),
            "jobsUnassigned": len(unassigned),
            "driveMinutes": sum(r.driveMinutes for r in out_routes),
            "yardVisits": sum(1 for r in out_routes for s in r.stops if s.type in ("yard", "dump")),
            "solveSeconds": round(time.perf_counter() - started, 2),
            "bestBound": solver.BestObjectiveBound(),
            "paidHours": round(sum(hours.values()), 1),
            "maxPersonHours": round(max(hours.values(), default=0), 1),
            "hoursByEmployee": {k: round(v, 2) for k, v in hours.items()},
        },
    )


def _solve_in_two_passes(model, scheduled, objective, settings):
    """Pass 1 fits as much work as possible; pass 2 keeps that many jobs and minimises the full cost.

    Searching the full cost from scratch wastes the time limit trading labor minutes before it
    has found room for the big jobs. Pass 2 starts from pass 1's schedule (as a hint), so it can
    only improve on it.
    """
    # Pass 1 may use most of the budget, but stops as soon as every job fits (that's provably
    # optimal), which is the usual case; pass 2 gets whatever is left, and at least 30%.
    started = time.perf_counter()
    presence = [x for x, _ in scheduled]
    solver = cp_model.CpSolver()
    solver.parameters.num_workers = settings.workers
    solver.parameters.max_time_in_seconds = settings.timeLimitSeconds * 0.7
    # big jobs first: small ones can usually be squeezed in around them, not the other way round
    model.Maximize(sum(x * (100 + round(man_hours * 10)) for x, man_hours in scheduled))
    status = solver.Solve(model)
    if status not in (cp_model.OPTIMAL, cp_model.FEASIBLE):
        return solver, status

    count = sum(solver.Value(x) for x in presence)
    proto_vars = model.Proto().variables
    hints = [(model.GetIntVarFromProtoIndex(i), solver.Value(model.GetIntVarFromProtoIndex(i)))
             for i in range(len(proto_vars))]
    model.ClearHints()
    for var, value in hints:
        model.AddHint(var, value)
    model.Add(sum(presence) >= count)
    model.Minimize(objective)

    solver = cp_model.CpSolver()
    solver.parameters.num_workers = settings.workers
    remaining = settings.timeLimitSeconds - (time.perf_counter() - started)
    solver.parameters.max_time_in_seconds = max(remaining, settings.timeLimitSeconds * 0.3)
    return solver, solver.Solve(model)


def paid_hours(routes: list[Route], crew_days: list[CrewDay]) -> dict[str, float]:
    """Paid hours per employee id for the week, from the laid-out routes."""
    by_id = {cd.id: cd for cd in crew_days}
    totals: dict[str, float] = defaultdict(float)
    for route in routes:
        cd = by_id[route.crewDayId]
        for m in cd.members:
            if m.employeeId == cd.lead.id:
                minutes = route.clockOut - route.clockIn
            else:
                minutes = max(0, min(route.clockOut, prep.hhmm(m.end)) - max(route.depart, prep.hhmm(m.start)))
            totals[m.employeeId] += minutes / 60
    return dict(totals)


def _summarize_reasons(per_crew_day: list[str], total: int) -> list[str]:
    """'Needs a level 3 lead (15 of 19 crew-days)', most common first."""
    counts: dict[str, int] = defaultdict(int)
    for reason in per_crew_day:
        counts[reason] += 1
    ordered = sorted(counts.items(), key=lambda item: (-item[1], item[0]))
    return [reason if n == total else f"{reason} ({n} of {total} crew-days)" for reason, n in ordered]


def _add_arcs(model: cp_model.CpModel, route: RouteModel, settings, cap: int, colors: dict[str, int]) -> None:
    yard_loc = settings.yard
    load_min, dump_min = settings.loadMinutes, settings.dumpMinutes

    def arc(frm: int, to: int, minutes: int) -> cp_model.IntVar:
        lit = model.NewBoolVar(f"a_{route.crew_day.id}_{frm}_{to}")
        route.arcs.append((frm, to, lit, minutes))
        return lit

    route.arcs.append((0, 0, route.empty, 0))
    for jn in route.jobs:
        route.arcs.append((jn.node, jn.node, jn.present.Not(), 0))
    for yard in route.yards:
        route.arcs.append((yard.node, yard.node, yard.used.Not(), 0))

    for j in route.jobs:
        to_job = prep.travel_minutes(yard_loc, j.job.location, settings)
        # leave the yard at the start of the day (the morning load is always made)
        lit = arc(0, j.node, to_job)
        model.Add(j.start >= route.depart + to_job).OnlyEnforceIf(lit)
        model.Add(j.load == j.trailer_yards).OnlyEnforceIf(lit)
        if j.delivery:
            model.Add(j.color == 0).OnlyEnforceIf(lit)

        # back to the yard at the end of the day (dump debris before the crew clocks out)
        lit = arc(j.node, 0, to_job)
        model.Add(route.ret >= j.end + to_job + (dump_min if j.debris else 0)).OnlyEnforceIf(lit)

        for y in route.yards:
            lit = arc(j.node, y.node, to_job)
            model.Add(y.arrive >= j.end + to_job).OnlyEnforceIf(lit)
            model.Add(y.dump == (dump_min if j.debris else 0)).OnlyEnforceIf(lit)

            lit = arc(y.node, j.node, to_job)
            model.Add(j.start >= y.arrive + y.dump + y.load + to_job).OnlyEnforceIf(lit)
            model.Add(y.load == (load_min if j.trailer_yards > 0 else 0)).OnlyEnforceIf(lit)
            model.Add(j.load == j.trailer_yards).OnlyEnforceIf(lit)
            if j.delivery:
                model.Add(j.color == 0).OnlyEnforceIf(lit)

    for i in route.jobs:
        if i.debris:
            continue  # debris must be the last stop before a dump
        for j in route.jobs:
            if i is j or i.trailer_yards + j.trailer_yards > cap:
                continue
            i_fixed = not (i.delivery or not i.job.mulchColor)
            j_fixed = not (j.delivery or not j.job.mulchColor)
            if i_fixed and j_fixed and i.job.mulchColor != j.job.mulchColor:
                continue
            minutes = prep.travel_minutes(i.job.location, j.job.location, settings)
            if minutes > settings.maxLinkMinutes:
                continue
            lit = arc(i.node, j.node, minutes)
            model.Add(j.start >= i.end + minutes).OnlyEnforceIf(lit)
            model.Add(j.load == i.load + j.trailer_yards).OnlyEnforceIf(lit)
            if not j_fixed:
                model.Add(j.color == i.color).OnlyEnforceIf(lit)
            elif not i_fixed:
                # previous stop (e.g. a delivery job) passed a color through; it must match j or be empty
                model.AddLinearExpressionInDomain(
                    i.color, cp_model.Domain.FromValues([0, colors[j.job.mulchColor]])
                ).OnlyEnforceIf(lit)

    model.AddCircuit([(frm, to, lit) for frm, to, lit, _ in route.arcs])


def _add_day_constraints(model, routes: list[RouteModel], equipment, settings) -> None:
    by_day: dict[str, list[RouteModel]] = defaultdict(list)
    for route in routes:
        by_day[route.crew_day.date].append(route)

    for day, day_routes in by_day.items():
        # the GM can only start one job at a time (plus a travel buffer to the next start)
        gm_intervals = []
        for route in day_routes:
            for jn in route.jobs:
                if jn.job.requiresGM:
                    size = jn.job.gmMinutes + settings.gmTravelBufferMinutes
                    gm_intervals.append(model.NewOptionalFixedSizeIntervalVar(
                        jn.start, size, jn.present, f"gm_{jn.job.id}_{route.crew_day.id}"))
        if len(gm_intervals) > 1:
            model.AddNoOverlap(gm_intervals)

        # equipment can't be split between more crews than there are units that day
        for eq in equipment.values():
            if eq.shareable:
                continue
            uses = []
            for route in day_routes:
                needing = [jn.present for jn in route.jobs if eq.id in jn.job.equipmentIds]
                if not needing:
                    continue
                used = model.NewBoolVar(f"eq_{eq.id}_{route.crew_day.id}")
                for present in needing:
                    model.AddImplication(present, used)
                uses.append(used)
            if len(uses) > eq.quantity:
                model.Add(sum(uses) <= eq.quantity)


def _add_labor(model, routes: list[RouteModel], settings) -> list:
    """Paid time per person, day-length and days-per-lead limits, weekly hour limits.

    Returns objective terms. Paid-time variables are lower-bounded, and the objective pushes them
    down to the true value, so the weekly hard limit is never understated.
    """
    shop = settings.leadShopMinutes
    terms = []
    paid_by_person: dict[str, list] = defaultdict(list)
    days_by_lead: dict[str, list] = defaultdict(list)
    for route in routes:
        cd, used = route.crew_day, route.empty.Not()
        rid = cd.id
        # an empty route has a fixed (unused) departure so the solver doesn't wander
        model.Add(route.depart == min(route.day_start + shop, route.day_end)).OnlyEnforceIf(route.empty)
        model.Add(route.ret == route.depart).OnlyEnforceIf(route.empty)
        model.Add(route.ret >= route.depart)
        model.Add(route.ret - route.depart + shop <= settings.maxDayMinutes).OnlyEnforceIf(used)
        days_by_lead[cd.lead.id].append(used)

        for m in cd.members:
            start, end = prep.hhmm(m.start), prep.hhmm(m.end)
            paid = model.NewIntVar(0, settings.maxDayMinutes, f"paid_{rid}_{m.employeeId}")
            if m.employeeId == cd.lead.id:
                model.Add(paid >= route.ret - route.depart + shop).OnlyEnforceIf(used)
            else:
                on = model.NewIntVar(0, 24 * 60, f"on_{rid}_{m.employeeId}")
                off = model.NewIntVar(0, 24 * 60, f"off_{rid}_{m.employeeId}")
                model.AddMaxEquality(on, [route.depart, start])
                model.AddMinEquality(off, [route.ret, end])
                model.Add(paid >= off - on).OnlyEnforceIf(used)
            paid_by_person[m.employeeId].append(paid)
            terms.append(W_PAID * paid)

    for lead_days in days_by_lead.values():
        if len(lead_days) > settings.maxDaysPerLead:
            model.Add(sum(lead_days) <= settings.maxDaysPerLead)

    target, limit = round(settings.weeklyTargetHours * 60), round(settings.weeklyMaxHours * 60)
    for person, paid in paid_by_person.items():
        total = sum(paid)
        model.Add(total <= limit)
        over = model.NewIntVar(0, limit, f"over_{person}")
        model.Add(over >= total - target)
        terms.append(W_OVER_TARGET * over)
    return terms


def _extract_route(solver: cp_model.CpSolver, route: RouteModel, settings, color_names) -> Route:
    successor = {frm: to for frm, to, lit, _ in route.arcs if frm != to and solver.Value(lit)}
    drive = sum(minutes for frm, to, lit, minutes in route.arcs if frm != to and solver.Value(lit))
    jobs = {jn.node: jn for jn in route.jobs}
    yards = {y.node: y for y in route.yards}

    sequence = []
    node = successor.get(0)
    while node not in (None, 0):
        sequence.append(node)
        node = successor.get(node)

    def color_of(jn: JobNode) -> str | None:
        return jn.job.mulchColor if not jn.delivery else None

    def next_load(position: int) -> tuple[float, str | None]:
        """Yards and color needed from position up to the next yard visit."""
        yards_total, colour = 0.0, None
        for n in sequence[position:]:
            if n in yards:
                break
            jn = jobs[n]
            yards_total += prep.trailer_yards(jn.job, settings)
            colour = colour or color_of(jn)
        return yards_total, colour

    stops: list[Stop] = []
    first_yards, first_color = next_load(0)
    depart = solver.Value(route.depart)
    stops.append(Stop(type="load", start=depart - settings.leadShopMinutes, end=depart,
                      yards=first_yards, color=first_color, actions=["load"] if first_yards else []))
    for position, n in enumerate(sequence):
        if n in jobs:
            jn = jobs[n]
            stops.append(Stop(type="job", jobId=jn.job.id, start=solver.Value(jn.start), end=solver.Value(jn.end),
                              color=jn.job.mulchColor, yards=jn.job.mulchYards))
        else:
            y = yards[n]
            dump, load = solver.Value(y.dump), solver.Value(y.load)
            # report the earliest arrival; the model only bounds it from below
            prev = jobs[sequence[position - 1]]
            arrive = solver.Value(prev.end) + prep.travel_minutes(prev.job.location, settings.yard, settings)
            yards_total, colour = next_load(position + 1)
            actions = (["dump"] if dump else []) + (["load"] if load else [])
            stops.append(Stop(type="yard", start=arrive, end=arrive + dump + load,
                              yards=yards_total or None, color=colour, actions=actions))
    last = jobs.get(sequence[-1]) if sequence else None
    if last and last.debris:
        back = solver.Value(last.end) + prep.travel_minutes(last.job.location, settings.yard, settings)
        stops.append(Stop(type="dump", start=back, end=back + settings.dumpMinutes, actions=["dump"]))

    return Route(crewDayId=route.crew_day.id, date=route.crew_day.date, stops=stops, driveMinutes=drive,
                 clockIn=depart - settings.leadShopMinutes, depart=depart, clockOut=_return_time(stops, jobs, sequence, settings))


def _return_time(stops: list[Stop], jobs: dict, sequence: list[int], settings) -> int:
    """Earliest time the crew is back at the shop (the model only bounds it from below)."""
    if not sequence:
        return stops[0].end
    if stops[-1].type == "dump":
        return stops[-1].end
    last = jobs[sequence[-1]]
    return stops[-1].end + prep.travel_minutes(last.job.location, settings.yard, settings)
