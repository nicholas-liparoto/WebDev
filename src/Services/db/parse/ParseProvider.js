import Parse from "parse";
import { addDays, dateAt, formatMinutes } from "../../../Scheduling/time.js";
import { itemsFromStops } from "../../../Scheduling/draft.js";
import {
    mapCrewDay,
    mapEquipment,
    mapJob,
    mapScheduleRun,
    mapSettings,
} from "./mappers.js";

// Back4App/Parse implementation of the data provider interface (see ../index.js).

const MAX_ROWS = 1000;
const pointer = (className, id) => Parse.Object.extend(className).createWithoutData(id);

async function getSettings() {
    const obj = await new Parse.Query("Settings").first();
    return mapSettings(obj);
}

async function getJobsForWeek(weekStart) {
    const settings = await getSettings();
    const query = new Parse.Query("Job");
    query.equalTo("weekOf", weekStart);
    query.notEqualTo("status", "completed");
    query.include(["customer", "equipment"]);
    query.limit(MAX_ROWS);
    const results = await query.find();
    return results.map((obj) => mapJob(obj, settings));
}

// Job fields the dispatcher may edit in the app (everything else comes from Jobber or the solver).
const EDITABLE_JOB_FIELDS = [
    "mulchColor", "mulchYards", "debrisYards", "manHours", "recommendedTeamSize", "level",
    "requiresGM", "gmMinutes", "earliestDate", "notes",
];

async function fetchJob(id, settings) {
    const query = new Parse.Query("Job");
    query.include(["customer", "equipment"]);
    return mapJob(await query.get(id), settings);
}

/** Save edits to one job; `equipmentIds` replaces its equipment list. Returns the updated job. */
async function updateJob(id, patch) {
    const settings = await getSettings();
    const obj = pointer("Job", id);
    for (const key of EDITABLE_JOB_FIELDS) {
        if (patch[key] !== undefined) obj.set(key, patch[key]);
    }
    if (patch.mulchYards !== undefined) obj.set("requiresDelivery", patch.mulchYards > settings.deliveryThresholdYards);
    if (patch.equipmentIds) obj.set("equipment", patch.equipmentIds.map((eid) => pointer("Equipment", eid)));
    await obj.save();
    return fetchJob(id, settings);
}

/** Blackouts belong to the customer, so every job at that property shares them. */
async function updateCustomer(id, { blackouts }) {
    const obj = pointer("Customer", id);
    obj.set("blackouts", blackouts);
    await obj.save();
}

async function createEquipment({ name, quantity, shareable }) {
    const obj = new Parse.Object("Equipment");
    obj.set({ name, quantity, shareable: Boolean(shareable) });
    await obj.save();
    return mapEquipment(obj);
}

async function getCrewDaysForWeek(weekStart) {
    const query = new Parse.Query("CrewDay");
    query.greaterThanOrEqualTo("date", weekStart);
    query.lessThanOrEqualTo("date", addDays(weekStart, 6));
    query.include(["lead", "trailer"]);
    query.ascending("date");
    query.limit(MAX_ROWS);
    return (await query.find()).map(mapCrewDay);
}

async function getEquipment() {
    const query = new Parse.Query("Equipment");
    query.ascending("name");
    query.limit(MAX_ROWS);
    return (await query.find()).map(mapEquipment);
}

async function findRun(weekStart) {
    return new Parse.Query("ScheduleRun").equalTo("weekStart", weekStart).first();
}

/** The saved schedule for a week as { run, routes } (routes in draft format), or null. */
async function getSchedule(weekStart) {
    const run = await findRun(weekStart);
    if (!run) return null;
    const query = new Parse.Query("Stop");
    query.equalTo("run", run);
    query.ascending("sequence");
    query.limit(MAX_ROWS);
    const stopsByCrewDay = {};
    for (const stop of await query.find()) {
        const crewDayId = stop.get("crewDay")?.id;
        if (!crewDayId) continue;
        (stopsByCrewDay[crewDayId] ??= []).push({
            type: stop.get("type"),
            jobId: stop.get("job")?.id,
            start: stop.get("startMinutes"),
        });
    }
    const routes = Object.fromEntries(
        Object.entries(stopsByCrewDay).map(([id, stops]) => [id, itemsFromStops(stops.filter((s) => s.type !== "job" || s.jobId))]),
    );
    return { run: mapScheduleRun(run), routes };
}

function appointmentNotes(job, crewDay, stop) {
    const parts = [`Mulch: ${job.mulchYards} yd ${job.mulchColor ?? ""}`.trim()];
    if (job.debrisYards) parts.push("debris haul-away");
    parts.push(`crew lead ${crewDay.lead.name}`);
    parts.push(`${formatMinutes(stop.start)}–${formatMinutes(stop.end)}`);
    return parts.join(" · ");
}

/**
 * Mirror finalized jobs into the customer portal's Appointment class: one "scheduled" appointment per
 * scheduled job (matched on its `job` pointer), and any scheduled appointment for a job that is no
 * longer on the schedule is removed. Completed appointments are never touched.
 */
async function syncAppointments({ jobs, crewDays, timelines }) {
    const jobsById = Object.fromEntries(jobs.map((j) => [j.id, j]));
    const existing = await new Parse.Query("Appointment")
        .containedIn("job", jobs.map((j) => pointer("Job", j.id)))
        .limit(MAX_ROWS)
        .find();
    const byJob = new Map(existing.map((a) => [a.get("job").id, a]));

    const toSave = [];
    const keep = new Set();
    for (const crewDay of crewDays) {
        for (const stop of timelines[crewDay.id].stops) {
            const job = jobsById[stop.jobId];
            if (stop.type !== "job" || !job?.customer) continue;
            let appt = byJob.get(job.id);
            if (!appt) {
                appt = new Parse.Object("Appointment");
                const acl = new Parse.ACL();
                acl.setRoleReadAccess("Employee", true);
                acl.setRoleWriteAccess("Employee", true);
                appt.setACL(acl); // customers read it through the portal's Cloud Code (master key)
            }
            appt.set("job", pointer("Job", job.id));
            appt.set("customer", pointer("Customer", job.customer.id));
            if (job.serviceId) appt.set("service", pointer("Service", job.serviceId));
            appt.set("scheduledDate", dateAt(crewDay.date, stop.start));
            appt.set("status", "scheduled");
            appt.set("notes", appointmentNotes(job, crewDay, stop));
            toSave.push(appt);
            keep.add(job.id);
        }
    }
    const stale = existing.filter((a) => !keep.has(a.get("job").id) && a.get("status") === "scheduled");
    if (toSave.length) await Parse.Object.saveAll(toSave);
    if (stale.length) await Parse.Object.destroyAll(stale);
    return { appointments: toSave.length, removed: stale.length };
}

/**
 * Replace the week's saved schedule with the laid-out timelines.
 * finalize: also mark scheduled jobs "scheduled" and unassigned ones "unscheduled", and publish the
 * schedule to customers as Appointment records.
 */
async function saveSchedule({ weekStart, crewDays, timelines, unassigned, metrics, finalize, jobs = [] }) {
    const run = (await findRun(weekStart)) ?? new Parse.Object("ScheduleRun");
    run.set("weekStart", weekStart);
    run.set("status", finalize ? "final" : "draft");
    run.set("metrics", metrics);
    await run.save();

    const old = await new Parse.Query("Stop").equalTo("run", run).limit(MAX_ROWS).find();
    if (old.length) await Parse.Object.destroyAll(old);

    const stops = [];
    for (const crewDay of crewDays) {
        timelines[crewDay.id].stops.forEach((s, sequence) => {
            const stop = new Parse.Object("Stop");
            stop.set("run", run);
            stop.set("crewDay", pointer("CrewDay", crewDay.id));
            stop.set("date", crewDay.date);
            stop.set("type", s.type);
            stop.set("sequence", sequence);
            stop.set("startMinutes", s.start);
            stop.set("endMinutes", s.end);
            stop.set("actions", s.actions ?? []);
            if (s.jobId) stop.set("job", pointer("Job", s.jobId));
            if (s.color) stop.set("color", s.color);
            if (s.yards != null) stop.set("yards", s.yards);
            stops.push(stop);
        });
    }
    if (stops.length) await Parse.Object.saveAll(stops);

    if (finalize) {
        const scheduledIds = new Set(stops.filter((s) => s.get("job")).map((s) => s.get("job").id));
        const statusUpdates = [
            ...[...scheduledIds].map((id) => pointer("Job", id).set("status", "scheduled")),
            ...unassigned.map((id) => pointer("Job", id).set("status", "unscheduled")),
        ];
        if (statusUpdates.length) await Parse.Object.saveAll(statusUpdates);
        await syncAppointments({ jobs, crewDays, timelines });
    }
    return mapScheduleRun(run);
}

export const parseProvider = {
    name: "parse",
    settings: { get: getSettings },
    jobs: { forWeek: getJobsForWeek, update: updateJob },
    customers: { update: updateCustomer },
    crewDays: { forWeek: getCrewDaysForWeek },
    equipment: { all: getEquipment, create: createEquipment },
    schedules: { get: getSchedule, save: saveSchedule },
};
