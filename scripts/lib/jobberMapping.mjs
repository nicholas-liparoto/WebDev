// Turns one exported Jobber job (scripts/jobber_export.py) into the scheduler's Job fields.
// Pure functions only, so the rules can be tested without Back4App or the quoting app's DB.

/** Yards of debris hauled away per man-hour of cleanout / trimming / removal work. */
export const DEBRIS_YARDS_PER_MAN_HOUR = 0.5;

const DEBRIS_WORK = /clean ?out|trim|remov|pine needle|chainsaw|debris/i;
const COLOR_IN_TEXT = /\b([a-z]+)\s+mulch\b/i;
const KNOWN_COLORS = new Set(["black", "brown", "red", "natural", "gold", "organic", "hardwood", "cedar"]);

const round = (n, step = 0.5) => Math.round(n / step) * step;
const mulchLines = (job) => job.lineItems.filter((l) => l.category === "mulch");

/** Lines whose labor produces debris: every prep line, plus other lines that read like cleanup. */
export function isDebrisWork(line) {
    if (line.category === "mulch" || line.category === "edging") return false;
    return line.category === "prep" || DEBRIS_WORK.test(`${line.name} ${line.description ?? ""}`);
}

/** Man-hours come from the job row (the quote's total), never from summing line items. */
export function manHours(job) {
    return Number(job.sum_expected_man_hours) || 0;
}

export function mulchYards(job) {
    return mulchLines(job).reduce((sum, l) => sum + (Number(l.quantity) || 0), 0);
}

/** Color from the mulch line, then the quote form's answer, then the line's description ("15 yards of black mulch"). */
export function mulchColor(job) {
    const candidates = [
        ...mulchLines(job).map((l) => l.mulch_color),
        job.input_snapshot?.mulchColor,
        ...mulchLines(job).map((l) => l.description?.match(COLOR_IN_TEXT)?.[1]),
    ];
    for (const value of candidates) {
        const color = value?.trim().toLowerCase();
        if (color && KNOWN_COLORS.has(color)) return color;
    }
    return null;
}

export function debrisYards(job) {
    const hours = job.lineItems.filter(isDebrisWork).reduce((sum, l) => sum + (Number(l.expected_man_hours) || 0), 0);
    return round(hours * DEBRIS_YARDS_PER_MAN_HOUR);
}

/** One-line summary of the services, kept in the job's notes so the dispatcher sees what's sold. */
export function serviceSummary(job) {
    return job.lineItems
        .map((l) => {
            const qty = Number(l.quantity) || 0;
            if (l.category === "mulch") return `Mulch ${qty} yd`;
            if (l.category === "edging") return `Edging ${qty} ft`;
            const hours = Number(l.expected_man_hours) || 0;
            return hours ? `${l.name.trim()} ${hours} MH` : l.name.trim();
        })
        .join(" · ");
}

/** "Becky Klein" -> { firstName: "Becky", lastName: "Klein" } (extra spaces in Jobber names are collapsed). */
export function splitName(full) {
    const parts = (full ?? "").trim().split(/\s+/).filter(Boolean);
    return { firstName: parts[0] ?? "", lastName: parts.slice(1).join(" ") };
}

/** Recommended crew size from mulch yards: small jobs get 2-3 people, big ones 5-6. */
export function teamSizeForYards(yards) {
    if (yards <= 3) return 2;
    if (yards <= 6) return 3;
    if (yards <= 10) return 4;
    if (yards <= 15) return 5;
    return 6;
}

/**
 * Scheduler Job fields derived from Jobber. Fields the dispatcher sets in the app (level, GM,
 * equipment, blackouts) get neutral defaults here and are never overwritten on re-import.
 */
export function toSchedulerJob(job, { deliveryThresholdYards = 12 } = {}) {
    const yards = mulchYards(job);
    return {
        sourceId: job.id,
        jobberJobId: job.jobber_job_id ?? null,
        manHours: manHours(job),
        mulchYards: yards,
        requiresDelivery: yards > deliveryThresholdYards,
        mulchColor: mulchColor(job),
        debrisYards: debrisYards(job),
        recommendedTeamSize: teamSizeForYards(yards),
        notes: serviceSummary(job),
    };
}

/** Fields a re-import refreshes from Jobber; everything else stays as edited in the app. */
export const REFRESHED_FIELDS = ["manHours", "mulchYards", "requiresDelivery", "jobberJobId"];
