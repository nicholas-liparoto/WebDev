// Immutable operations on a schedule draft:
// { weekStart, routes: { [crewDayId]: [{ jobId, pinnedStart }] }, unassigned: [jobId], reasons: { [jobId]: string[] } }

export function emptyDraft(weekStart, crewDays, jobs) {
    return {
        weekStart,
        routes: Object.fromEntries(crewDays.map((cd) => [cd.id, []])),
        unassigned: jobs.map((j) => j.id),
        reasons: {},
    };
}

/** Turn a solver response into a draft. Solver start times become pins so they're kept. */
export function draftFromSolver(weekStart, crewDays, solverResult) {
    const routes = Object.fromEntries(crewDays.map((cd) => [cd.id, []]));
    for (const route of solverResult.routes) {
        routes[route.crewDayId] = route.stops
            .filter((s) => s.type === "job")
            .map((s) => ({ jobId: s.jobId, pinnedStart: s.start }));
    }
    return {
        weekStart,
        routes,
        unassigned: solverResult.unassigned.map((u) => u.jobId),
        reasons: Object.fromEntries(solverResult.unassigned.map((u) => [u.jobId, u.reasons])),
    };
}

export function locateJob(draft, jobId) {
    for (const [crewDayId, items] of Object.entries(draft.routes)) {
        const index = items.findIndex((item) => item.jobId === jobId);
        if (index >= 0) return { crewDayId, index, item: items[index] };
    }
    return null;
}

function without(draft, jobId) {
    return {
        ...draft,
        routes: Object.fromEntries(
            Object.entries(draft.routes).map(([id, items]) => [id, items.filter((item) => item.jobId !== jobId)]),
        ),
        unassigned: draft.unassigned.filter((id) => id !== jobId),
    };
}

/**
 * Move a job onto a crew-day.
 * index: position in that crew's route (default: end). pinnedStart: earliest start, or null to let it flow.
 */
export function moveJob(draft, jobId, { crewDayId, index, pinnedStart = null }) {
    const next = without(draft, jobId);
    const items = [...(next.routes[crewDayId] ?? [])];
    const at = index === undefined ? items.length : Math.max(0, Math.min(index, items.length));
    items.splice(at, 0, { jobId, pinnedStart });
    const reasons = { ...next.reasons };
    delete reasons[jobId];
    return { ...next, routes: { ...next.routes, [crewDayId]: items }, reasons };
}

export function unassignJob(draft, jobId) {
    const next = without(draft, jobId);
    return { ...next, unassigned: [...next.unassigned, jobId] };
}

/** Drop the pins on one crew's route so jobs flow back-to-back from the morning. */
export function clearPins(draft, crewDayId) {
    return {
        ...draft,
        routes: {
            ...draft.routes,
            [crewDayId]: draft.routes[crewDayId].map((item) => ({ ...item, pinnedStart: null })),
        },
    };
}

/** Index to insert at so the job lands in time order among the route's current stops. */
export function indexForTime(timeline, jobId, minutes) {
    const jobStops = timeline.stops.filter((s) => s.type === "job" && s.jobId !== jobId);
    const index = jobStops.findIndex((s) => s.start > minutes);
    return index === -1 ? jobStops.length : index;
}
