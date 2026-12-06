import { hasDebris, trailerYards } from "./jobs.js";

/**
 * Split a crew's ordered jobs into trailer loads.
 *
 * A load is a run of consecutive jobs that share one mulch color, fit in the trailer, and
 * contain at most one debris job, which must be last (debris can't sit on top of mulch).
 * A new load starts when the color changes, capacity would be exceeded, or after debris.
 * Delivery jobs carry no trailer mulch, so they join any load.
 * A job marked `reloadBefore` (where the solver chose to visit the yard) always starts a new load.
 *
 * Returns [{ jobs, yards, color, endsWithDebris }].
 */
export function planLoads(jobs, capacity, settings) {
    const loads = [];
    let current = null;
    for (const job of jobs) {
        const yards = trailerYards(job, settings);
        const colorClash = yards > 0 && current?.color && current.color !== job.mulchColor;
        const overCapacity = current && current.yards + yards > capacity;
        const forced = job.reloadBefore && current?.jobs.length > 0;
        if (!current || current.endsWithDebris || colorClash || overCapacity || forced) {
            current = { jobs: [], yards: 0, color: null, endsWithDebris: false };
            loads.push(current);
        }
        current.jobs.push(job);
        if (yards > 0) {
            current.yards += yards;
            current.color = job.mulchColor;
        }
        if (hasDebris(job)) current.endsWithDebris = true;
    }
    return loads;
}
