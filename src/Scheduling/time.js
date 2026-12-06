// Time helpers shared by the schedule checker and UI.
// Times of day are minutes since midnight; dates are "YYYY-MM-DD" strings in local time.
// Mirrors solver/app/prep.py.

export const NOON = 12 * 60;
export const DAY_MINUTES = 24 * 60;

export function hhmm(value) {
    const [hours, minutes] = value.split(":").map(Number);
    return hours * 60 + minutes;
}

export function toHHMM(minutes) {
    const h = Math.floor(minutes / 60);
    const m = minutes % 60;
    return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

export function formatMinutes(minutes) {
    const h = Math.floor(minutes / 60);
    const m = minutes % 60;
    const suffix = h >= 12 ? "PM" : "AM";
    const hour12 = h % 12 === 0 ? 12 : h % 12;
    return `${hour12}:${String(m).padStart(2, "0")} ${suffix}`;
}

export function parseDate(dateStr) {
    const [y, m, d] = dateStr.split("-").map(Number);
    return new Date(y, m - 1, d);
}

export function toDateStr(date) {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, "0");
    const d = String(date.getDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
}

export function addDays(dateStr, days) {
    const date = parseDate(dateStr);
    date.setDate(date.getDate() + days);
    return toDateStr(date);
}

/** 0 = Sunday ... 6 = Saturday */
export function weekday(dateStr) {
    return parseDate(dateStr).getDay();
}

export function mondayOf(dateStr) {
    const day = weekday(dateStr);
    return addDays(dateStr, day === 0 ? -6 : 1 - day);
}

export function weekDates(weekStart, days = 5) {
    return Array.from({ length: days }, (_, i) => addDays(weekStart, i));
}

/** Monday–Friday, plus Saturday/Sunday when a crew works that day. */
export function workDates(weekStart, crewDays = []) {
    const worked = new Set(crewDays.map((cd) => cd.date));
    return weekDates(weekStart, 7).filter((d, i) => i < 5 || worked.has(d));
}

/** A Date for `minutes` past midnight on `dateStr` (for the calendar). */
export function dateAt(dateStr, minutes) {
    const date = parseDate(dateStr);
    date.setMinutes(minutes);
    return date;
}

export function minutesOf(date) {
    return date.getHours() * 60 + date.getMinutes();
}

function parseBound(value, isEnd) {
    if (value.length === 10) {
        const date = parseDate(value);
        if (isEnd) date.setDate(date.getDate() + 1); // whole-day end dates are inclusive
        return date;
    }
    const [datePart, timePart] = value.split("T");
    const date = parseDate(datePart);
    date.setMinutes(hhmm(timePart));
    return date;
}

/** Customer blackout windows on `dateStr`, as [start, end] minute pairs. */
export function blackoutIntervals(blackouts = [], dateStr) {
    const dayStart = parseDate(dateStr);
    const intervals = [];
    for (const blackout of blackouts) {
        if (blackout.kind === "weekly") {
            if (blackout.weekday === weekday(dateStr)) {
                intervals.push([hhmm(blackout.start), hhmm(blackout.end)]);
            }
            continue;
        }
        const start = parseBound(blackout.start, false);
        const end = parseBound(blackout.end, true);
        const lo = Math.max(0, Math.floor((start - dayStart) / 60000));
        const hi = Math.min(DAY_MINUTES, Math.floor((end - dayStart) / 60000));
        if (lo < hi) intervals.push([lo, hi]);
    }
    return intervals;
}

export function overlaps(start, end, intervals) {
    return intervals.some(([bStart, bEnd]) => start < bEnd && bStart < end);
}

export const WEEKDAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

export function describeBlackout(blackout) {
    if (blackout.kind === "weekly") {
        return `${WEEKDAY_NAMES[blackout.weekday]}s ${formatMinutes(hhmm(blackout.start))}–${formatMinutes(hhmm(blackout.end))}`;
    }
    return blackout.start === blackout.end ? blackout.start : `${blackout.start} → ${blackout.end}`;
}
