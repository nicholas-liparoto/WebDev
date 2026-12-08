// Job helpers. Mirrors solver/app/prep.py.

export const DEFAULT_SETTINGS = {
    yard: null,
    loadMinutes: 15,
    dumpMinutes: 15,
    avgSpeedMph: 30,
    roadFactor: 1.3,
    deliveryThresholdYards: 12,
    slotMinutes: 15,
    gmTravelBufferMinutes: 15,
    maxYardVisitsPerDay: 4,
    maxLinkMinutes: 60,
    // labor rules (see solver/app/schemas.py Settings)
    leadShopMinutes: 45,
    maxDayMinutes: 600,
    maxDaysPerLead: 4,
    weeklyTargetHours: 40,
    weeklyMaxHours: 45,
    timeLimitSeconds: 30,
    workers: 8,
};

export function isDelivery(job, settings = DEFAULT_SETTINGS) {
    return job.mulchYards > settings.deliveryThresholdYards;
}

/** Mulch that rides in the crew's trailer (0 when a supplier delivers it). */
export function trailerYards(job, settings = DEFAULT_SETTINGS) {
    return isDelivery(job, settings) ? 0 : job.mulchYards;
}

export function hasDebris(job) {
    return job.debrisYards > 0;
}

export function travelMinutes(a, b, settings = DEFAULT_SETTINGS) {
    if (!a || !b) return 0;
    const rad = (deg) => (deg * Math.PI) / 180;
    const [lat1, lng1, lat2, lng2] = [a.lat, a.lng, b.lat, b.lng].map(rad);
    const h = Math.sin((lat2 - lat1) / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin((lng2 - lng1) / 2) ** 2;
    const miles = 2 * 3958.8 * Math.asin(Math.sqrt(h));
    return Math.ceil((miles * settings.roadFactor) / settings.avgSpeedMph * 60);
}
