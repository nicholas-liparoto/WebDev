import { hhmm } from "./time.js";

// Crew-day helpers. Mirrors solver/app/prep.py.

/** The crew leaves the yard when the lead starts and must be back when the lead ends. */
export function shift(crewDay) {
    const lead = crewDay.members.find((m) => m.employeeId === crewDay.lead.id);
    if (lead) return [hhmm(lead.start), hhmm(lead.end)];
    return [
        Math.min(...crewDay.members.map((m) => hhmm(m.start))),
        Math.max(...crewDay.members.map((m) => hhmm(m.end))),
    ];
}

export function headcount(crewDay) {
    return crewDay.members.length;
}

/**
 * Minutes a crew member is paid for one crew-day. Laborers are on the clock from when the crew
 * leaves the shop (or when they show up, if later) until it is back; the lead clocks in earlier
 * for shop prep. day = { clockIn, depart, clockOut }, or null when the crew stays home.
 */
export function paidMinutes(member, crewDay, day) {
    if (!day) return 0;
    if (member.employeeId === crewDay.lead.id) return day.clockOut - day.clockIn;
    return Math.max(0, Math.min(day.clockOut, hhmm(member.end)) - Math.max(day.depart, hhmm(member.start)));
}

/** Total man-hours the roster provides that day. */
export function crewManHours(crewDay) {
    return crewDay.members.reduce((sum, m) => sum + (hhmm(m.end) - hhmm(m.start)) / 60, 0);
}

/**
 * Minutes on site to finish `manHours`, given who is actually present over time.
 * Returns null if the work can't finish before `dayEnd`.
 */
export function workDuration(start, manHours, crewDay, dayEnd) {
    const spans = crewDay.members.map((m) => [hhmm(m.start), hhmm(m.end)]);
    const boundaries = [...new Set([...spans.flat().filter((t) => t > start), dayEnd])].sort((a, b) => a - b);
    let need = manHours * 60;
    let t = start;
    while (need > 1e-9) {
        if (t >= dayEnd) return null;
        const present = spans.filter(([s, e]) => s <= t && t < e).length;
        const next = Math.min(boundaries.find((b) => b > t) ?? dayEnd, dayEnd);
        if (present) {
            const capacity = present * (next - t);
            if (capacity >= need) {
                t += Math.ceil(need / present);
                need = 0;
                break;
            }
            need -= capacity;
        }
        t = next;
    }
    return t > dayEnd ? null : t - start;
}

// Grid helpers shared by the Jobs page (crew availability) and the Schedule page (week grid),
// which both lay the week out as one row per lead and one column per day.

/** Each lead once, in the order their first crew-day appears. */
export function crewLeads(crewDays) {
    return [...new Map(crewDays.map((cd) => [cd.lead.id, cd.lead])).values()];
}

/** The crew-day a lead runs on `date`, or undefined when that lead is off. */
export function crewDayFor(crewDays, leadId, date) {
    return crewDays.find((cd) => cd.date === date && cd.lead.id === leadId);
}
