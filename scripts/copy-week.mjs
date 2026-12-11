// Copies a week's jobs and crew roster to another week, e.g. to replay a real week as an upcoming
// one for a demo:
//
//   node --env-file=.env scripts/copy-week.mjs --from 2026-04-20 --to 2026-12-14
//
// Jobs are copied as they are now in Back4App (including edits made in the app) and start out
// unscheduled; they keep pointing at the same customers. Crew days move by the same number of days,
// so Monday stays Monday. Re-running replaces the earlier copy in the target week (and its saved
// schedule) but leaves everything else alone. Needs PARSE_MASTER_KEY in .env.

import Parse from "parse/node";

const env = process.env;
for (const key of ["VITE_PARSE_APP_ID", "VITE_PARSE_JS_KEY", "PARSE_MASTER_KEY"]) {
    if (!env[key]) {
        console.error(`Missing ${key}. Add it to .env (see .env.example).`);
        process.exit(1);
    }
}
Parse.initialize(env.VITE_PARSE_APP_ID, env.VITE_PARSE_JS_KEY, env.PARSE_MASTER_KEY);
Parse.serverURL = env.VITE_PARSE_SERVER_URL ?? "https://parseapi.back4app.com";
const MASTER = { useMasterKey: true };

const args = process.argv.slice(2);
const arg = (name) => (args.includes(name) ? args[args.indexOf(name) + 1] : undefined);
const FROM = arg("--from");
const TO = arg("--to");
const isMonday = (d) => /^\d{4}-\d{2}-\d{2}$/.test(d ?? "") && new Date(`${d}T12:00:00`).getDay() === 1;
if (!isMonday(FROM) || !isMonday(TO)) {
    console.error("Usage: node --env-file=.env scripts/copy-week.mjs --from YYYY-MM-DD --to YYYY-MM-DD (both Mondays)");
    process.exit(1);
}

const DAY_MS = 24 * 60 * 60 * 1000;
const OFFSET_DAYS = Math.round((new Date(`${TO}T12:00:00`) - new Date(`${FROM}T12:00:00`)) / DAY_MS);
const shift = (date) => {
    const d = new Date(`${date}T12:00:00`);
    d.setDate(d.getDate() + OFFSET_DAYS);
    return d.toISOString().slice(0, 10);
};
const endOfWeek = (monday) => {
    const d = new Date(`${monday}T12:00:00`);
    d.setDate(d.getDate() + 6);
    return d.toISOString().slice(0, 10);
};

// Fields that belong to the original only: identity, import keys, and scheduling state.
const SKIP = new Set(["objectId", "createdAt", "updatedAt", "ACL", "sourceId", "jobberJobId", "status", "weekOf"]);

function copyOf(obj, overrides) {
    const copy = new Parse.Object(obj.className);
    for (const [key, value] of Object.entries(obj.attributes)) {
        if (!SKIP.has(key)) copy.set(key, value);
    }
    copy.set({ ...overrides, copiedFrom: FROM });
    return copy;
}

async function removePreviousCopy() {
    const run = await new Parse.Query("ScheduleRun").equalTo("weekStart", TO).first(MASTER);
    if (run) {
        const stops = await new Parse.Query("Stop").equalTo("run", run).limit(1000).find(MASTER);
        if (stops.length) await Parse.Object.destroyAll(stops, MASTER);
        await run.destroy(MASTER);
    }
    const jobs = await new Parse.Query("Job").equalTo("weekOf", TO).equalTo("copiedFrom", FROM).limit(1000).find(MASTER);
    if (jobs.length) {
        // appointments published for the old copy would otherwise stay in the customer portal
        const appts = await new Parse.Query("Appointment").containedIn("job", jobs).limit(1000).find(MASTER);
        if (appts.length) await Parse.Object.destroyAll(appts, MASTER);
        await Parse.Object.destroyAll(jobs, MASTER);
    }
    const crews = await new Parse.Query("CrewDay").greaterThanOrEqualTo("date", TO).lessThanOrEqualTo("date", endOfWeek(TO))
        .equalTo("copiedFrom", FROM).limit(1000).find(MASTER);
    if (crews.length) await Parse.Object.destroyAll(crews, MASTER);
    return { jobs: jobs.length, crews: crews.length };
}

const removed = await removePreviousCopy();

const jobs = await new Parse.Query("Job").equalTo("weekOf", FROM).limit(1000).find(MASTER);
await Parse.Object.saveAll(jobs.map((job) => copyOf(job, { weekOf: TO, status: "unscheduled" })), MASTER);

const crews = await new Parse.Query("CrewDay").greaterThanOrEqualTo("date", FROM).lessThanOrEqualTo("date", endOfWeek(FROM))
    .limit(1000).find(MASTER);
await Parse.Object.saveAll(crews.map((cd) => copyOf(cd, { date: shift(cd.get("date")) })), MASTER);

const manHours = jobs.reduce((sum, j) => sum + (j.get("manHours") ?? 0), 0);
console.log(`Copied ${jobs.length} jobs (${manHours.toFixed(1)} MH) and ${crews.length} crew-days from ${FROM} to ${TO}` +
    (removed.jobs || removed.crews ? ` (replaced an earlier copy of ${removed.jobs} jobs, ${removed.crews} crew-days)` : "") + ".");
console.log(`Open http://localhost:5173/employee/jobs?week=${TO}`);
