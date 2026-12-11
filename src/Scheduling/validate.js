import { buildRouteTimeline } from "./timeline.js";
import { paidMinutes } from "./crew.js";

/**
 * Lay out and check a whole week's draft (solver output or hand-edited).
 *
 * draft: { routes: { [crewDayId]: [{ jobId, pinnedStart }] }, unassigned: [jobId] }
 * Returns { timelines: { [crewDayId]: timeline }, violations, byJob, metrics }.
 */
export function validateSchedule({ draft, jobsById, crewDays, equipment, settings }) {
    const timelines = {};
    const violations = [];
    for (const crewDay of crewDays) {
        const items = (draft.routes[crewDay.id] ?? []).filter((item) => jobsById[item.jobId]);
        const timeline = buildRouteTimeline({ crewDay, items, jobsById, settings });
        timelines[crewDay.id] = timeline;
        violations.push(...timeline.violations);
    }

    const crewDaysByDate = groupBy(crewDays, (cd) => cd.date);
    for (const [date, dayCrews] of Object.entries(crewDaysByDate)) {
        violations.push(...checkEquipment(date, dayCrews, timelines, jobsById, equipment));
        violations.push(...checkGM(date, dayCrews, timelines, jobsById, settings));
    }

    const labor = weeklyHours(crewDays, timelines, settings);
    violations.push(...labor.violations);

    const byJob = {};
    for (const violation of violations) {
        if (violation.jobId) (byJob[violation.jobId] ??= []).push(violation);
    }

    const allStops = Object.values(timelines).flatMap((t) => t.stops);
    return {
        timelines,
        violations,
        byJob,
        metrics: {
            jobsScheduled: allStops.filter((s) => s.type === "job").length,
            jobsUnassigned: draft.unassigned.length,
            driveMinutes: Object.values(timelines).reduce((sum, t) => sum + t.driveMinutes, 0),
            yardVisits: allStops.filter((s) => s.type === "yard" || s.type === "dump").length,
            paidHours: labor.totalHours,
            hoursByEmployee: labor.byEmployee,
            errors: violations.filter((v) => v.severity === "error").length,
            warnings: violations.filter((v) => v.severity === "warning").length,
        },
    };
}

/**
 * Paid hours per person for the week, plus the weekly limits: over weeklyMaxHours or a lead
 * working more than maxDaysPerLead days is an error; over weeklyTargetHours is a warning.
 */
function weeklyHours(crewDays, timelines, settings) {
    const byEmployee = {};
    const leadDays = {};
    for (const cd of crewDays) {
        const day = timelines[cd.id].day;
        if (day) (leadDays[cd.lead.id] ??= { name: cd.lead.name, days: 0 }).days += 1;
        for (const m of cd.members) {
            const entry = (byEmployee[m.employeeId] ??= { name: m.name, role: m.role, hours: 0, days: 0 });
            const minutes = paidMinutes(m, cd, day);
            entry.hours += minutes / 60;
            if (minutes > 0) entry.days += 1;
        }
    }
    const violations = [];
    const flag = (severity, code, message) => violations.push({ severity, code, message, jobId: null, crewDayId: null, date: null });
    for (const person of Object.values(byEmployee)) {
        if (person.hours > settings.weeklyMaxHours + 1e-9) {
            flag("error", "weekly-hours", `${person.name} works ${person.hours.toFixed(1)} h this week (limit ${settings.weeklyMaxHours} h)`);
        } else if (person.hours > settings.weeklyTargetHours + 1e-9) {
            flag("warning", "weekly-hours", `${person.name} works ${person.hours.toFixed(1)} h this week (target ${settings.weeklyTargetHours} h)`);
        }
    }
    for (const lead of Object.values(leadDays)) {
        if (lead.days > settings.maxDaysPerLead) {
            flag("error", "lead-days", `${lead.name}'s crew is out ${lead.days} days (limit ${settings.maxDaysPerLead})`);
        }
    }
    const totalHours = Object.values(byEmployee).reduce((sum, p) => sum + p.hours, 0);
    return { byEmployee, totalHours, violations };
}

/** Non-shareable equipment may be with at most `quantity` crews on a given day. */
function checkEquipment(date, dayCrews, timelines, jobsById, equipment) {
    const violations = [];
    for (const item of equipment) {
        if (item.shareable) continue;
        const users = dayCrews.filter((cd) =>
            timelines[cd.id].stops.some((s) => s.type === "job" && jobsById[s.jobId].equipment.some((e) => e.id === item.id)),
        );
        if (users.length <= item.quantity) continue;
        for (const cd of users) {
            for (const stop of timelines[cd.id].stops) {
                if (stop.type === "job" && jobsById[stop.jobId].equipment.some((e) => e.id === item.id)) {
                    violations.push({
                        severity: "error", code: "equipment", jobId: stop.jobId, crewDayId: cd.id, date,
                        message: `${item.name} is booked by ${users.length} crews on ${date} (only ${item.quantity} available)`,
                    });
                }
            }
        }
    }
    return violations;
}

/** The GM can only be at one GM-start job at a time, with a travel buffer between them. */
function checkGM(date, dayCrews, timelines, jobsById, settings) {
    const windows = dayCrews
        .flatMap((cd) => timelines[cd.id].stops.map((s) => ({ ...s, crewDayId: cd.id })))
        .filter((s) => s.type === "job" && jobsById[s.jobId].requiresGM)
        .map((s) => ({ ...s, gmEnd: s.start + jobsById[s.jobId].gmMinutes + settings.gmTravelBufferMinutes }))
        .sort((a, b) => a.start - b.start);
    const violations = [];
    for (let i = 1; i < windows.length; i++) {
        if (windows[i].start < windows[i - 1].gmEnd) {
            for (const w of [windows[i - 1], windows[i]]) {
                violations.push({
                    severity: "error", code: "gm", jobId: w.jobId, crewDayId: w.crewDayId, date,
                    message: `GM is double-booked on ${date}: two GM-start jobs are too close together`,
                });
            }
        }
    }
    return violations;
}

function groupBy(items, key) {
    const groups = {};
    for (const item of items) (groups[key(item)] ??= []).push(item);
    return groups;
}
