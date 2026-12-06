import { db } from "./db/index.js";

// Everything the scheduling screens need, loaded through the active data provider.

/** Jobs, crew days, equipment and settings for one week, loaded in parallel. */
export async function loadWeek(weekStart) {
    const provider = db();
    const [settings, jobs, crewDays, equipment] = await Promise.all([
        provider.settings.get(),
        provider.jobs.forWeek(weekStart),
        provider.crewDays.forWeek(weekStart),
        provider.equipment.all(),
    ]);
    return { settings, jobs, crewDays, equipment };
}

export const getSavedSchedule = (weekStart) => db().schedules.get(weekStart);

export const saveSchedule = (payload) => db().schedules.save(payload);

export const updateJob = (id, patch) => db().jobs.update(id, patch);

export const updateCustomerBlackouts = (id, blackouts) => db().customers.update(id, { blackouts });

export const createEquipment = (fields) => db().equipment.create(fields);
