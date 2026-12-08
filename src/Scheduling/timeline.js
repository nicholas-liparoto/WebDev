import { headcount, shift, workDuration } from "./crew.js";
import { isDelivery, trailerYards, travelMinutes } from "./jobs.js";
import { NOON, blackoutIntervals, formatMinutes, overlaps, toHHMM } from "./time.js";
import { planLoads } from "./trailer.js";

/**
 * Lay out one crew-day: yard loads/dumps, travel, and job times, for an order of jobs that
 * may have been edited by hand. Unlike the solver, this never refuses a schedule; it reports
 * problems as violations so the dispatcher can decide.
 *
 * items: [{ jobId, pinnedStart, reloadBefore }]  pinnedStart (minutes) is the earliest the job may
 * start; reloadBefore forces a yard visit (reload) right before the job.
 * Returns { stops, violations, driveMinutes, endOfDay, day } where day = { clockIn, depart, clockOut }
 * (the lead's shop prep, leaving the shop, back at the shop) or null when the crew has no jobs.
 */
export function buildRouteTimeline({ crewDay, items, jobsById, settings }) {
    const [dayStart, dayEnd] = shift(crewDay);
    const capacity = crewDay.trailer.capacityYards;
    const yard = settings.yard;
    const violations = [];
    const flag = (severity, code, message, jobId = null) =>
        violations.push({ severity, code, message, jobId, crewDayId: crewDay.id, date: crewDay.date });

    const jobs = items.map((item) => ({
        ...jobsById[item.jobId],
        pinnedStart: item.pinnedStart ?? null,
        reloadBefore: Boolean(item.reloadBefore),
    }));
    const loads = planLoads(jobs, capacity, settings);
    const stops = [];
    let driveMinutes = 0;
    // the lead preps at the shop first; the morning load is part of that
    let t = dayStart + settings.leadShopMinutes;
    let position = yard;

    const drive = (to) => {
        const minutes = travelMinutes(position, to, settings);
        driveMinutes += minutes;
        position = to;
        return minutes;
    };

    loads.forEach((load, index) => {
        if (index === 0) {
            stops.push({ type: "load", start: t - settings.leadShopMinutes, end: t, yards: load.yards, color: load.color, actions: load.yards ? ["load"] : [] });
        } else {
            const arrive = t + drive(yard);
            const dump = loads[index - 1].endsWithDebris ? settings.dumpMinutes : 0;
            const reload = load.yards > 0 ? settings.loadMinutes : 0;
            stops.push({
                type: "yard", start: arrive, end: arrive + dump + reload,
                yards: load.yards || null, color: load.color,
                actions: [...(dump ? ["dump"] : []), ...(reload ? ["load"] : [])],
            });
            t = arrive + dump + reload;
        }
        for (const job of load.jobs) {
            const placed = placeJob(job, t + drive(job.location), crewDay, dayEnd, settings);
            stops.push({ type: "job", jobId: job.id, start: placed.start, end: placed.end, color: job.mulchColor, yards: job.mulchYards });
            t = placed.end;
            checkJob(job, placed, crewDay, capacity, settings, flag);
        }
    });

    let endOfDay = t;
    let day = null;
    if (jobs.length) {
        endOfDay = t + drive(yard);
        if (loads.at(-1).endsWithDebris) {
            stops.push({ type: "dump", start: endOfDay, end: endOfDay + settings.dumpMinutes, actions: ["dump"] });
            endOfDay += settings.dumpMinutes;
        }
        if (endOfDay > dayEnd) {
            flag("error", "late-return", `Crew gets back to the yard at ${formatMinutes(endOfDay)}, after the lead's shift ends (${formatMinutes(dayEnd)})`);
        }
        // leave just in time for the first job (a pinned first job means a later departure)
        const firstJob = stops.find((s) => s.type === "job");
        const depart = firstJob.start - travelMinutes(yard, jobsById[firstJob.jobId].location, settings);
        day = { clockIn: depart - settings.leadShopMinutes, depart, clockOut: endOfDay };
        Object.assign(stops[0], { start: day.clockIn, end: depart });
        const length = day.clockOut - day.clockIn;
        if (length > settings.maxDayMinutes) {
            flag("error", "long-day", `${crewDay.lead.name}'s day is ${toHHMM(length)} h, over the ${settings.maxDayMinutes / 60} h limit`);
        }
    }

    return { stops, violations, driveMinutes, endOfDay, day };
}

/** Earliest start at or after `arrive` (and any pin) that fits the crew and avoids blackouts. */
function placeJob(job, arrive, crewDay, dayEnd, settings) {
    const earliest = Math.max(arrive, job.pinnedStart ?? 0);
    const blocked = blackoutIntervals(job.blackouts, crewDay.date);
    const slot = settings.slotMinutes;
    const candidates = [earliest];
    for (let s = Math.ceil(earliest / slot) * slot; s < dayEnd; s += slot) {
        if (s !== earliest) candidates.push(s);
    }
    for (const start of candidates) {
        const duration = workDuration(start, job.manHours, crewDay, dayEnd);
        if (duration === null) break;
        if (!overlaps(start, start + duration, blocked)) return { start, end: start + duration, fits: true, blocked };
    }
    const fallback = Math.ceil((job.manHours * 60) / Math.max(1, headcount(crewDay)));
    return { start: earliest, end: earliest + (workDuration(earliest, job.manHours, crewDay, Infinity) ?? fallback), fits: false, blocked };
}

function checkJob(job, placed, crewDay, capacity, settings, flag) {
    const label = job.customer?.name || job.id;
    if (!placed.fits) {
        if (overlaps(placed.start, placed.end, placed.blocked)) {
            flag("error", "blackout", `${label}: no time left that day outside the customer's blackout`, job.id);
        } else {
            flag("error", "overtime", `${label}: can't finish before the lead's shift ends`, job.id);
        }
    }
    if (!job.location) flag("error", "location", `${label}: customer has no map location`, job.id);
    if (crewDay.lead.level < job.level) {
        flag("error", "level", `${label}: needs a level ${job.level} lead (${crewDay.lead.name} is level ${crewDay.lead.level})`, job.id);
    }
    if (trailerYards(job, settings) > capacity) {
        flag("error", "trailer", `${label}: ${job.mulchYards} yd won't fit the ${capacity} yd trailer`, job.id);
    }
    if (job.debrisYards > capacity) flag("error", "debris", `${label}: debris is more than one trailer load`, job.id);
    if (job.earliestDate && crewDay.date < job.earliestDate) {
        flag("error", "earliest", `${label}: can't start before ${job.earliestDate}`, job.id);
    }
    if (isDelivery(job, settings) && placed.start < NOON) {
        flag("warning", "early-delivery", `${label}: delivery job starts at ${formatMinutes(placed.start)}; afternoon is preferred`, job.id);
    }
    const crewSize = headcount(crewDay);
    if (job.recommendedTeamSize && Math.abs(crewSize - job.recommendedTeamSize) >= 2) {
        flag("warning", "team-size", `${label}: recommended team of ${job.recommendedTeamSize}, crew has ${crewSize}`, job.id);
    }
}
