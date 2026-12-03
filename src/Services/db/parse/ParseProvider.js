import Parse from "parse";
import { addDays } from "../../../Scheduling/time.js";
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
    query.equalTo("type", "job");
    query.ascending("sequence");
    query.limit(MAX_ROWS);
    const routes = {};
    for (const stop of await query.find()) {
        const crewDayId = stop.get("crewDay")?.id;
        const jobId = stop.get("job")?.id;
        if (!crewDayId || !jobId) continue;
        (routes[crewDayId] ??= []).push({ jobId, pinnedStart: stop.get("startMinutes") });
    }
    return { run: mapScheduleRun(run), routes };
}

/**
 * Replace the week's saved schedule with the laid-out timelines.
 * finalize: also mark scheduled jobs "scheduled" and unassigned ones "unscheduled".
 */
async function saveSchedule({ weekStart, crewDays, timelines, unassigned, metrics, finalize }) {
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
        const jobs = [
            ...[...scheduledIds].map((id) => pointer("Job", id).set("status", "scheduled")),
            ...unassigned.map((id) => pointer("Job", id).set("status", "unscheduled")),
        ];
        if (jobs.length) await Parse.Object.saveAll(jobs);
    }
    return mapScheduleRun(run);
}

export const parseProvider = {
    name: "parse",
    settings: { get: getSettings },
    jobs: { forWeek: getJobsForWeek },
    crewDays: { forWeek: getCrewDaysForWeek },
    equipment: { all: getEquipment },
    schedules: { get: getSchedule, save: saveSchedule },
};
