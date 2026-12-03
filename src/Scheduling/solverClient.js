// Client for the local OR-Tools solver service (solver/). Request shape: solver/app/schemas.py.

const SOLVER_URL = import.meta.env?.VITE_SOLVER_URL ?? "http://localhost:8000";

export function buildSolveRequest({ weekStart, jobs, crewDays, equipment, settings }) {
    return {
        weekStart,
        settings,
        jobs: jobs.map((job) => ({
            id: job.id,
            customerName: job.customer?.name ?? "",
            location: job.location,
            blackouts: job.blackouts ?? [],
            manHours: job.manHours,
            recommendedTeamSize: job.recommendedTeamSize,
            level: job.level,
            mulchColor: job.mulchColor,
            mulchYards: job.mulchYards,
            debrisYards: job.debrisYards,
            requiresGM: job.requiresGM,
            gmMinutes: job.gmMinutes,
            equipmentIds: job.equipment.map((e) => e.id),
            earliestDate: job.earliestDate,
        })),
        crewDays: crewDays.map((cd) => ({
            id: cd.id,
            date: cd.date,
            lead: cd.lead,
            members: cd.members,
            trailer: cd.trailer,
        })),
        equipment: equipment.map(({ id, name, quantity, shareable }) => ({ id, name, quantity, shareable })),
    };
}

export async function solveWeek(request) {
    let response;
    try {
        response = await fetch(`${SOLVER_URL}/solve`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(request),
        });
    } catch {
        throw new Error(`Can't reach the solver at ${SOLVER_URL}. Is it running? (see solver/README.md)`);
    }
    if (!response.ok) {
        const detail = await response.text();
        throw new Error(`Solver error ${response.status}: ${detail.slice(0, 300)}`);
    }
    return response.json();
}
