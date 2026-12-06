// Imports a real week into Back4App: Jobber jobs (exported by scripts/jobber_export.py) and the
// week's crew roster (data/crews-<week>.json).
//
//   node --env-file=.env scripts/import-week.mjs --week 2026-04-20
//
// Needs PARSE_MASTER_KEY and GOOGLE_MAPS_API_KEY (Geocoding API) in .env. Addresses are geocoded
// once and cached in data/geocode-cache.json.
//
// Safe to re-run. Rows are matched on their Jobber ids (Customer/Job `sourceId`) or, for crews, on
// lead + date. A re-run refreshes what Jobber owns (man-hours, yards, address) and never touches
// what the dispatcher edits in the app: level, debris, color, team size, GM, equipment, blackouts.

import Parse from "parse/node";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { REFRESHED_FIELDS, splitName, toSchedulerJob } from "./lib/jobberMapping.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const DATA = path.join(ROOT, "data");
const SOURCE = "jobber";

const env = process.env;
for (const key of ["VITE_PARSE_APP_ID", "VITE_PARSE_JS_KEY", "PARSE_MASTER_KEY", "GOOGLE_MAPS_API_KEY"]) {
    if (!env[key]) {
        console.error(`Missing ${key}. Add it to .env (see .env.example).`);
        process.exit(1);
    }
}
Parse.initialize(env.VITE_PARSE_APP_ID, env.VITE_PARSE_JS_KEY, env.PARSE_MASTER_KEY);
Parse.serverURL = env.VITE_PARSE_SERVER_URL ?? "https://parseapi.back4app.com";
const MASTER = { useMasterKey: true };

const args = process.argv.slice(2);
const WEEK = args[args.indexOf("--week") + 1];
if (!args.includes("--week") || !/^\d{4}-\d{2}-\d{2}$/.test(WEEK ?? "")) {
    console.error("Usage: node --env-file=.env scripts/import-week.mjs --week YYYY-MM-DD");
    process.exit(1);
}

const readJson = (file) => {
    const full = path.join(DATA, file);
    if (!fs.existsSync(full)) {
        console.error(`Missing data/${file}. ${file.startsWith("jobber") ? "Run scripts/jobber_export.py first." : "Write the week's roster first (see README)."}`);
        process.exit(1);
    }
    return JSON.parse(fs.readFileSync(full, "utf8"));
};

// ---------- geocoding ----------

const CACHE_FILE = path.join(DATA, "geocode-cache.json");
const cache = fs.existsSync(CACHE_FILE) ? JSON.parse(fs.readFileSync(CACHE_FILE, "utf8")) : {};

/** { lat, lng, precise } for an address via the Google Geocoding API, or null if Google can't place it. */
async function geocode(address) {
    if (cache[address]) return cache[address];
    const url = new URL("https://maps.googleapis.com/maps/api/geocode/json");
    url.searchParams.set("address", address);
    url.searchParams.set("region", "us");
    url.searchParams.set("key", env.GOOGLE_MAPS_API_KEY);
    const body = await (await fetch(url)).json();
    if (body.status === "ZERO_RESULTS") return null;
    if (body.status !== "OK") throw new Error(`Geocoding failed (${body.status}): ${body.error_message ?? ""}`);
    const { geometry } = body.results[0];
    // ROOFTOP / RANGE_INTERPOLATED are street-level; anything coarser is only a rough area
    const result = { ...geometry.location, precise: geometry.location_type !== "APPROXIMATE" };
    cache[address] = result;
    fs.writeFileSync(CACHE_FILE, JSON.stringify(cache, null, 1));
    return result;
}

const geoPoint = (loc) => (loc ? new Parse.GeoPoint(loc.lat, loc.lng) : undefined);

// ---------- helpers ----------

async function findOrCreate(className, match, defaults) {
    const query = new Parse.Query(className);
    for (const [key, value] of Object.entries(match)) query.equalTo(key, value);
    const found = await query.first(MASTER);
    if (found) return { obj: found, created: false };
    const obj = new Parse.Object(className);
    obj.set({ ...match, ...defaults, source: SOURCE });
    return { obj, created: true };
}

const minutes = (hhmm) => {
    const [h, m] = hhmm.split(":").map(Number);
    return h * 60 + m;
};
const hoursOf = (member) => (minutes(member.end) - minutes(member.start)) / 60;

// ---------- import ----------

async function importYard(roster) {
    const yard = await geocode(roster.yardAddress);
    if (!yard) throw new Error(`Couldn't geocode the yard address "${roster.yardAddress}"`);
    const settings = (await new Parse.Query("Settings").first(MASTER)) ?? new Parse.Object("Settings");
    settings.set("yardLocation", geoPoint(yard));
    await settings.save(null, MASTER);
    return yard;
}

async function importCrews(roster) {
    const leadInfo = Object.fromEntries(roster.leads.map((l) => [l.name, l]));
    const employees = new Map();
    const employee = async (name, role) => {
        if (employees.has(name)) return employees.get(name);
        const level = role === "lead" ? leadInfo[name].level : 1;
        const { obj } = await findOrCreate("Employee", { name, source: SOURCE }, { role, level });
        if (role === "lead") obj.set({ role, level }); // levels come from the roster file
        await obj.save(null, MASTER);
        employees.set(name, obj);
        return obj;
    };

    const trailers = {};
    for (const lead of roster.leads) {
        const name = `${lead.name}'s trailer (${lead.trailerYards} yd)`;
        const { obj } = await findOrCreate("Trailer", { name, source: SOURCE }, { capacityYards: lead.trailerYards });
        await obj.save(null, MASTER);
        trailers[lead.name] = obj;
    }

    const report = [];
    for (const [date, crews] of Object.entries(roster.days)) {
        for (const crew of crews) {
            const lead = await employee(crew.lead, "lead");
            const [start, end] = roster.leadHours;
            const members = [{ employeeId: lead.id, name: crew.lead, role: "lead", start, end }];
            for (const m of crew.members) {
                const laborer = await employee(m.name, "laborer");
                members.push({ employeeId: laborer.id, name: m.name, role: "laborer", start: m.start, end: m.end });
            }
            const { obj } = await findOrCreate("CrewDay", { date, lead, source: SOURCE }, {});
            obj.set({ members, trailer: trailers[crew.lead] });
            await obj.save(null, MASTER);
            const hours = members.reduce((s, m) => s + hoursOf(m), 0);
            report.push({ date, lead: crew.lead, people: members.length, hours, posted: crew.posted });
        }
    }
    return report;
}

async function importJobs(exported, settings) {
    const mulch = await new Parse.Query("Service").equalTo("name", "Mulch").first(MASTER);
    const unplaced = [];
    const imported = [];
    for (const row of exported.jobs) {
        const address = row.property_address_snapshot?.trim() ?? "";
        const location = address ? await geocode(address) : null;
        if (!location) unplaced.push(`${row.client_name_snapshot.trim()} (${address || "no address"})`);
        else if (!location.precise) unplaced.push(`${row.client_name_snapshot.trim()} (approximate: ${address})`);

        const { obj: customer } = await findOrCreate(
            "Customer",
            { sourceId: row.client_id ?? `job:${row.id}` },
            { blackouts: [], email: "" },
        );
        customer.set({ ...splitName(row.client_name_snapshot), address });
        if (location) customer.set("location", geoPoint(location));
        await customer.save(null, MASTER);

        const fields = toSchedulerJob(row, settings);
        const { obj: job, created } = await findOrCreate("Job", { sourceId: fields.sourceId }, {
            ...fields,
            status: "unscheduled",
            level: 1,
            requiresGM: false,
            gmMinutes: 30,
            equipment: [],
            earliestDate: null,
            ...(mulch ? { service: mulch } : {}),
        });
        if (!created) for (const key of REFRESHED_FIELDS) job.set(key, fields[key]);
        job.set({ weekOf: WEEK, customer });
        await job.save(null, MASTER);
        imported.push({ ...fields, created });
    }
    return { imported, unplaced };
}

// ---------- run ----------

const exported = readJson(`jobber-${WEEK}.json`);
const roster = readJson(`crews-${WEEK}.json`);
const settingsRow = await new Parse.Query("Settings").first(MASTER);
const settings = { deliveryThresholdYards: settingsRow?.get("deliveryThresholdYards") ?? 12 };

const yard = await importYard(roster);
console.log(`Yard: ${roster.yardAddress} -> ${yard.lat.toFixed(5)}, ${yard.lng.toFixed(5)}`);

const crews = await importCrews(roster);
console.log(`\nCrews (${crews.length} crew-days)`);
for (const c of crews) {
    const flag = c.posted != null && Math.abs(c.hours - c.posted) > 0.01 ? `  <- roster sheet says ${c.posted}` : "";
    console.log(`  ${c.date} ${c.lead.padEnd(9)} ${c.people} people, ${c.hours.toFixed(1)} h${flag}`);
}

const { imported, unplaced } = await importJobs(exported, settings);
const sum = (key) => imported.reduce((s, j) => s + (Number(j[key]) || 0), 0);
const colors = imported.reduce((acc, j) => ({ ...acc, [j.mulchColor ?? "none"]: (acc[j.mulchColor ?? "none"] ?? 0) + 1 }), {});
console.log(`
Jobs: ${imported.length} (${imported.filter((j) => j.created).length} new), ${sum("manHours").toFixed(1)} man-hours
  mulch ${sum("mulchYards")} yd, ${imported.filter((j) => j.requiresDelivery).length} deliveries, debris ${sum("debrisYards")} yd
  colors: ${Object.entries(colors).map(([c, n]) => `${c} ${n}`).join(", ")}`);
if (unplaced.length) console.log(`\nCheck these locations on a map:\n  ${unplaced.join("\n  ")}`);
console.log(`\nOpen http://localhost:5173/employee/jobs?week=${WEEK}`);
