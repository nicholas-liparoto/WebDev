// Seeds Back4App with the scheduling schema, permissions, an employee login and one demo week.
//
//   node --env-file=.env scripts/seed.mjs [--week YYYY-MM-DD] [--demo-customer EMAIL] [--schema-only]
//
//   --demo-customer EMAIL  give the Customer linked to that login a demo mulch job this week, so it
//                          shows up in the customer portal once the week is finalized
//   --schema-only          only update classes, permissions, role and login (keeps existing data)
//
// Needs PARSE_MASTER_KEY in .env (Back4App -> App Settings -> Security & Keys). The master key
// bypasses all permissions: keep it out of git and never give it a VITE_ prefix.
// Re-running is safe: rows created by this script are tagged `seeded: true` and replaced.

import Parse from "parse/node";
import crypto from "node:crypto";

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

// ---------- helpers ----------

const args = process.argv.slice(2);
const argValue = (name) => {
    const i = args.indexOf(name);
    return i >= 0 ? args[i + 1] : undefined;
};

function toDateStr(d) {
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
function addDays(dateStr, n) {
    const [y, m, d] = dateStr.split("-").map(Number);
    return toDateStr(new Date(y, m - 1, d + n));
}
function mondayOf(dateStr) {
    const [y, m, d] = dateStr.split("-").map(Number);
    const day = new Date(y, m - 1, d).getDay();
    return addDays(dateStr, day === 0 ? -6 : 1 - day);
}

// deterministic random numbers so every run produces the same demo week
let seed = 20261207;
function rand() {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const pick = (items) => items[Math.floor(rand() * items.length)];
const between = (lo, hi) => lo + rand() * (hi - lo);
const chance = (p) => rand() < p;
const half = (n) => Math.round(n * 2) / 2;

const WEEK = mondayOf(argValue("--week") ?? addDays(toDateStr(new Date()), 7));
const DAYS = [0, 1, 2, 3, 4].map((i) => addDays(WEEK, i));
const [CENTER_LAT, CENTER_LNG] = (env.SEED_CENTER ?? "40.0,-83.0").split(",").map(Number);

// ---------- schema + permissions ----------

const EMPLOYEE_ONLY = {
    find: { "role:Employee": true },
    get: { "role:Employee": true },
    count: { "role:Employee": true },
    create: { "role:Employee": true },
    update: { "role:Employee": true },
    delete: { "role:Employee": true },
    addField: {},
    protectedFields: {},
};

const SCHEMA = {
    Employee: { name: "String", role: "String", level: "Number", user: ["Pointer", "_User"], seeded: "Boolean", source: "String" },
    Trailer: { name: "String", capacityYards: "Number", seeded: "Boolean", source: "String" },
    Equipment: { name: "String", quantity: "Number", shareable: "Boolean", seeded: "Boolean" },
    Settings: {
        yardLocation: "GeoPoint", loadMinutes: "Number", dumpMinutes: "Number", avgSpeedMph: "Number",
        roadFactor: "Number", deliveryThresholdYards: "Number", slotMinutes: "Number",
        gmTravelBufferMinutes: "Number", maxYardVisitsPerDay: "Number", maxLinkMinutes: "Number",
        timeLimitSeconds: "Number", workers: "Number",
    },
    CrewDay: { date: "String", lead: ["Pointer", "Employee"], members: "Array", trailer: ["Pointer", "Trailer"], seeded: "Boolean", source: "String" },
    Job: {
        weekOf: "String", status: "String", customer: ["Pointer", "Customer"], manHours: "Number",
        recommendedTeamSize: "Number", level: "Number", mulchColor: "String", mulchYards: "Number",
        debrisYards: "Number", requiresDelivery: "Boolean", requiresGM: "Boolean", gmMinutes: "Number",
        equipment: "Array", earliestDate: "String", notes: "String", service: ["Pointer", "Service"],
        seeded: "Boolean", source: "String", sourceId: "String", jobberJobId: "String",
    },
    ScheduleRun: { weekStart: "String", status: "String", metrics: "Object" },
    Stop: {
        run: ["Pointer", "ScheduleRun"], crewDay: ["Pointer", "CrewDay"], job: ["Pointer", "Job"], date: "String",
        type: "String", sequence: "Number", startMinutes: "Number", endMinutes: "Number", actions: "Array",
        color: "String", yards: "Number",
    },
    // existing classes: only missing fields are added
    Customer: {
        phone: "String", address: "String", location: "GeoPoint", blackouts: "Array", seeded: "Boolean",
        source: "String", sourceId: "String",
    },
    Appointment: { job: ["Pointer", "Job"] },
};

// How each class's permissions are set (default: replaced with EMPLOYEE_ONLY):
//   grant-employee   the Employee role is added on top of whatever is there
//   public-create    employee-only, except anyone may create one (the portal's sign-up form makes
//                    the Customer record); customers read their own data through master-key Cloud Code
const PERMISSIONS = { Customer: "public-create", Appointment: "grant-employee" };

function grantEmployee(clp = {}) {
    const next = { ...clp };
    for (const op of ["find", "get", "count", "create", "update", "delete"]) {
        next[op] = { ...(clp[op] ?? {}), "role:Employee": true };
    }
    return next;
}

async function ensureClass(className, fields, mode) {
    const schema = new Parse.Schema(className);
    let existing = null;
    try {
        existing = await schema.get();
    } catch {
        existing = null;
    }
    const clp = mode === "grant-employee"
        ? grantEmployee(existing?.classLevelPermissions)
        : mode === "public-create" ? { ...EMPLOYEE_ONLY, create: { "*": true } } : EMPLOYEE_ONLY;
    const have = existing?.fields ?? {};
    for (const [name, type] of Object.entries(fields)) {
        if (have[name]) continue;
        if (Array.isArray(type)) schema.addPointer(name, type[1]);
        else schema.addField(name, type);
    }
    if (clp) schema.setCLP(clp);
    if (existing) await schema.update();
    else await schema.save();
    console.log(`  ${existing ? "updated" : "created"} ${className}`);
}

async function ensureEmployeeRole() {
    let role = await new Parse.Query(Parse.Role).equalTo("name", "Employee").first(MASTER);
    if (!role) {
        const acl = new Parse.ACL();
        acl.setPublicReadAccess(true); // the app checks role membership from the browser
        role = new Parse.Role("Employee", acl);
        await role.save(null, MASTER);
        console.log("  created role Employee");
    }
    return role;
}

async function ensureDispatcher(role) {
    const email = env.SEED_EMPLOYEE_EMAIL || "dispatcher@example.com";
    let password = env.SEED_EMPLOYEE_PASSWORD;
    let user = await new Parse.Query(Parse.User).equalTo("username", email).first(MASTER);
    let created = false;
    if (!user) {
        password ||= crypto.randomBytes(9).toString("base64url");
        user = new Parse.User();
        user.set({ username: email, email, password, firstName: "Dispatch", lastName: "Office" });
        await user.save(null, MASTER);
        created = true;
    }
    role.getUsers().add(user);
    await role.save(null, MASTER);
    return { email, password: created ? password : "(unchanged)" };
}

async function removeSeeded() {
    // appointments created for seeded jobs would otherwise linger in the customer portal
    const seededJobs = await new Parse.Query("Job").equalTo("seeded", true).limit(1000).find(MASTER);
    if (seededJobs.length) {
        const appts = await new Parse.Query("Appointment").containedIn("job", seededJobs).limit(1000).find(MASTER);
        if (appts.length) await Parse.Object.destroyAll(appts, MASTER);
    }
    for (const className of ["Job", "CrewDay", "Employee", "Trailer", "Equipment", "Customer"]) {
        const rows = await new Parse.Query(className).equalTo("seeded", true).limit(1000).find(MASTER);
        if (rows.length) await Parse.Object.destroyAll(rows, MASTER);
    }
    const run = await new Parse.Query("ScheduleRun").equalTo("weekStart", WEEK).first(MASTER);
    if (run) {
        const stops = await new Parse.Query("Stop").equalTo("run", run).limit(1000).find(MASTER);
        if (stops.length) await Parse.Object.destroyAll(stops, MASTER);
        await run.destroy(MASTER);
    }
}

const make = (className, fields) => {
    const obj = new Parse.Object(className);
    obj.set({ ...fields, seeded: true });
    return obj;
};

// ---------- demo data ----------

async function seedSettings() {
    const existing = await new Parse.Query("Settings").first(MASTER);
    if (existing) return console.log("  Settings row already exists (left unchanged)");
    const settings = new Parse.Object("Settings");
    settings.set({
        yardLocation: new Parse.GeoPoint(CENTER_LAT, CENTER_LNG),
        loadMinutes: 15, dumpMinutes: 15, avgSpeedMph: 30, roadFactor: 1.3, deliveryThresholdYards: 12,
        slotMinutes: 15, gmTravelBufferMinutes: 15, maxYardVisitsPerDay: 4, maxLinkMinutes: 60,
        timeLimitSeconds: 30, workers: 8,
    });
    await settings.save(null, MASTER);
    console.log("  created Settings (yard at SEED_CENTER)");
}

async function seedWeek() {
    const trailers = await Parse.Object.saveAll([
        make("Trailer", { name: "Trailer 1 (10 yd)", capacityYards: 10 }),
        make("Trailer", { name: "Trailer 2 (12 yd)", capacityYards: 12 }),
        make("Trailer", { name: "Trailer 3 (10 yd)", capacityYards: 10 }),
        make("Trailer", { name: "Trailer 4 (12 yd)", capacityYards: 12 }),
    ], MASTER);

    const [skid, excavator, edger] = await Parse.Object.saveAll([
        make("Equipment", { name: "Skid steer", quantity: 1, shareable: false }),
        make("Equipment", { name: "Mini excavator", quantity: 1, shareable: false }),
        make("Equipment", { name: "Bed edger", quantity: 2, shareable: false }),
    ], MASTER);

    const leads = await Parse.Object.saveAll([
        make("Employee", { name: "Jordan", role: "lead", level: 3 }),
        make("Employee", { name: "Casey", role: "lead", level: 2 }),
        make("Employee", { name: "Riley", role: "lead", level: 2 }),
        make("Employee", { name: "Morgan", role: "lead", level: 1 }),
    ], MASTER);
    const laborerNames = ["Avery", "Blake", "Cameron", "Devon", "Emerson", "Finley", "Harper", "Jules", "Kendall", "Logan", "Parker"];
    const laborers = await Parse.Object.saveAll(laborerNames.map((name) => make("Employee", { name, role: "laborer", level: 1 })), MASTER);

    const member = (emp, start, end) => ({ employeeId: emp.id, name: emp.get("name"), role: emp.get("role"), start, end });
    const crewDays = [];
    DAYS.forEach((date, dayIndex) => {
        leads.forEach((lead, leadIndex) => {
            if (lead.get("name") === "Morgan" && dayIndex === 4) return; // Morgan is off Friday
            const size = leadIndex === 0 ? 3 : 2; // Jordan runs a bigger crew
            const crew = Array.from({ length: size }, (_, k) => laborers[(leadIndex * 3 + k + dayIndex) % laborers.length]);
            const members = [member(lead, "07:00", "15:30")];
            crew.forEach((emp, k) => {
                let [start, end] = ["07:00", "15:30"];
                if ((dayIndex + leadIndex + k) % 7 === 0) end = "12:00"; // half day
                if ((dayIndex + leadIndex + k) % 5 === 1) start = "06:30"; // early start
                members.push(member(emp, start, end));
            });
            crewDays.push(make("CrewDay", { date, lead, members, trailer: trailers[leadIndex] }));
        });
    });
    await Parse.Object.saveAll(crewDays, MASTER);

    const first = ["Ava", "Ben", "Chloe", "Dan", "Ella", "Finn", "Grace", "Hank", "Ivy", "Jack", "Kate", "Leo", "Mia", "Nate", "Olive", "Paul", "Quinn", "Rose", "Sam", "Tess"];
    const last = ["Adams", "Brooks", "Carter", "Diaz", "Evans", "Foster", "Gray", "Hayes", "Irwin", "James", "Kim", "Lopez", "Moore", "Nash", "Owens", "Price"];
    const streets = ["Maple Ave", "Oak St", "Cedar Ln", "Elm Dr", "Birch Rd", "Willow Way", "Pine Ct", "Spruce St", "Aspen Blvd", "Hickory Ln"];

    const customers = [];
    const jobs = [];
    const JOBS = 40;
    for (let i = 0; i < JOBS; i++) {
        const blackouts = [];
        if (chance(0.3)) {
            const weekday = 1 + Math.floor(rand() * 5);
            blackouts.push(chance(0.5)
                ? { kind: "weekly", weekday, start: "07:00", end: "12:00" }
                : { kind: "weekly", weekday, start: "00:00", end: "23:59" });
        }
        if (chance(0.15)) blackouts.push({ kind: "dates", start: pick(DAYS), end: pick(DAYS) });
        // keep dated ranges ordered
        for (const b of blackouts) if (b.kind === "dates" && b.end < b.start) [b.start, b.end] = [b.end, b.start];

        const angle = rand() * 2 * Math.PI;
        const miles = between(1, 12);
        const customer = make("Customer", {
            firstName: first[i % first.length],
            lastName: last[(i * 7) % last.length],
            email: `customer${i + 1}@example.com`,
            phone: `555-01${String(i).padStart(2, "0")}`,
            address: `${100 + Math.floor(rand() * 900)} ${pick(streets)}`,
            location: new Parse.GeoPoint(CENTER_LAT + (Math.sin(angle) * miles) / 69, CENTER_LNG + (Math.cos(angle) * miles) / 53),
            blackouts,
        });
        customers.push(customer);

        const delivery = i % 13 === 5; // 3 delivery jobs
        const big = !delivery && i % 9 === 4; // a few 11-12 yd jobs that need a 12 yd trailer
        const mulchYards = delivery ? Math.round(between(15, 24)) : big ? pick([11, 12]) : Math.round(between(2, 9));
        const debrisYards = chance(0.25) ? Math.round(between(2, 5)) : 0;
        const equipment = [];
        if (mulchYards >= 10 && chance(0.6)) equipment.push(skid);
        if (chance(0.06)) equipment.push(excavator);
        if (chance(0.3)) equipment.push(edger);
        const level = rand() < 0.5 ? 1 : rand() < 0.7 ? 2 : 3;
        jobs.push({
            customer,
            fields: {
                weekOf: WEEK,
                status: "unscheduled",
                manHours: half(Math.min(16, mulchYards * 0.8 + between(0.5, 2.5) + debrisYards * 0.5)),
                recommendedTeamSize: mulchYards >= 10 ? 4 : mulchYards >= 6 ? 3 : 2,
                level,
                mulchColor: pick(["brown", "brown", "brown", "black", "black", "red"]),
                mulchYards,
                debrisYards,
                requiresDelivery: mulchYards > 12,
                requiresGM: level === 3 || chance(0.1),
                gmMinutes: 30,
                equipment,
                earliestDate: chance(0.1) ? DAYS[2] : null,
                notes: "",
            },
        });
    }
    await Parse.Object.saveAll(customers, MASTER);
    await Parse.Object.saveAll(jobs.map(({ customer, fields }) => make("Job", { ...fields, customer })), MASTER);

    return { crewDays: crewDays.length, jobs: jobs.length };
}

/** Give the customer behind a portal login one mulch job this week (fills in a map location if missing). */
async function seedDemoCustomer(email) {
    const user = await new Parse.Query(Parse.User).equalTo("username", email).first(MASTER)
        ?? await new Parse.Query(Parse.User).equalTo("email", email).first(MASTER);
    if (!user) throw new Error(`No login found for ${email}`);
    const customer = await new Parse.Query("Customer").equalTo("user", user).first(MASTER);
    if (!customer) throw new Error(`${email} has no Customer record linked to it`);

    // place the demo customer near the yard (again, if it was placed for an older SEED_CENTER)
    if (!customer.get("location") || customer.get("address") === "Demo address") {
        customer.set("location", new Parse.GeoPoint(CENTER_LAT + 3 / 69, CENTER_LNG - 2 / 53)); // ~3.5 mi from the yard
        if (!customer.get("address")) customer.set("address", "Demo address");
        if (!customer.get("blackouts")) customer.set("blackouts", []);
        await customer.save(null, MASTER);
    }

    const old = await new Parse.Query("Job").equalTo("customer", customer).equalTo("weekOf", WEEK).equalTo("seeded", true).find(MASTER);
    if (old.length) {
        const appts = await new Parse.Query("Appointment").containedIn("job", old).find(MASTER);
        if (appts.length) await Parse.Object.destroyAll(appts, MASTER);
        await Parse.Object.destroyAll(old, MASTER);
    }
    const mulch = await new Parse.Query("Service").equalTo("name", "Mulch").first(MASTER);
    const job = make("Job", {
        weekOf: WEEK, status: "unscheduled", customer, manHours: 4, recommendedTeamSize: 2, level: 1,
        mulchColor: "brown", mulchYards: 5, debrisYards: 0, requiresDelivery: false, requiresGM: false,
        gmMinutes: 30, equipment: [], earliestDate: null, notes: "Portal demo customer",
        ...(mulch ? { service: mulch } : {}),
    });
    await job.save(null, MASTER);
    return `${customer.get("firstName")} ${customer.get("lastName")}`.trim();
}

// ---------- run ----------

const schemaOnly = args.includes("--schema-only");
const demoEmail = argValue("--demo-customer");

console.log("Schema and permissions");
for (const [className, fields] of Object.entries(SCHEMA)) {
    await ensureClass(className, fields, PERMISSIONS[className]);
}
console.log("Role and dispatcher login");
const role = await ensureEmployeeRole();
const login = await ensureDispatcher(role);

let summary = "Existing demo data left as is.";
if (!schemaOnly) {
    console.log("Demo data");
    await removeSeeded();
    await seedSettings();
    const counts = await seedWeek();
    summary = `Week of ${WEEK}: ${counts.jobs} jobs, ${counts.crewDays} crew-days.`;
}
if (demoEmail) {
    const name = await seedDemoCustomer(demoEmail);
    summary += `\nDemo job for ${name} (${demoEmail}) added to the week of ${WEEK}.`;
}

console.log(`
Done. ${summary}
Employee login: ${login.email} / ${login.password}
Open http://localhost:5173/employee/login (with the solver running).`);
