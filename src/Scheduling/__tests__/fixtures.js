import { DEFAULT_SETTINGS } from "../jobs.js";

export const YARD = { lat: 40, lng: -83 };
export const MONDAY = "2026-12-07";
export const TUESDAY = "2026-12-08";
export const settings = { ...DEFAULT_SETTINGS, yard: YARD };

export function job(id, { east = 1, north = 0, ...fields } = {}) {
    return {
        id,
        customer: { name: id },
        location: { lat: YARD.lat + north / 69, lng: YARD.lng + east / 53 },
        blackouts: [],
        manHours: 4,
        recommendedTeamSize: 2,
        level: 1,
        mulchColor: "brown",
        mulchYards: 5,
        debrisYards: 0,
        requiresGM: false,
        gmMinutes: 30,
        equipment: [],
        earliestDate: null,
        ...fields,
    };
}

export function crewDay(crewId, date = MONDAY, { level = 3, capacity = 10, laborers, start = "07:00", end = "16:00" } = {}) {
    const leadId = `lead-${crewId}`;
    const members = [{ employeeId: leadId, name: crewId, role: "lead", start, end }];
    (laborers ?? [[start, end]]).forEach(([s, e], n) =>
        members.push({ employeeId: `lab-${crewId}-${n}`, name: `L${n}`, role: "laborer", start: s, end: e }),
    );
    return {
        id: `${crewId}-${date}`,
        date,
        lead: { id: leadId, name: crewId, level },
        members,
        trailer: { id: `tr-${crewId}`, name: `${capacity} yd`, capacityYards: capacity },
    };
}

export function byId(jobs) {
    return Object.fromEntries(jobs.map((j) => [j.id, j]));
}

export const items = (...ids) => ids.map((jobId) => ({ jobId, pinnedStart: null }));
