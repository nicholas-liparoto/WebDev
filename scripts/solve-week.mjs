// Solve one week through the app's own code path (data layer -> solver -> rule checker) and print
// each crew-day and everyone's paid hours. Logs in as the dispatcher; never uses the master key
// and never saves anything.
//
//   node --env-file=.env --import ./scripts/lib/parse-node-hook.mjs scripts/solve-week.mjs --week 2026-04-20
//
// --save-request also writes the solver request to data/solve-request-<week>.json.
// Needs the solver running (cd solver && uv run uvicorn app.main:app --port 8000).

import Parse from "parse";

const { loadWeek } = await import("../src/Services/SchedulingRepository.js");
const { buildSolveRequest, solveWeek } = await import("../src/Scheduling/solverClient.js");
const { draftFromSolver } = await import("../src/Scheduling/draft.js");
const { validateSchedule } = await import("../src/Scheduling/validate.js");
const { formatMinutes } = await import("../src/Scheduling/time.js");

const env = process.env;
const args = process.argv.slice(2);
const week = args[args.indexOf("--week") + 1];
if (!args.includes("--week") || !week) {
    console.error("Usage: node --env-file=.env --import ./scripts/lib/parse-node-hook.mjs scripts/solve-week.mjs --week YYYY-MM-DD");
    process.exit(1);
}

Parse.initialize(env.VITE_PARSE_APP_ID, env.VITE_PARSE_JS_KEY);
Parse.serverURL = env.VITE_PARSE_SERVER_URL ?? "https://parseapi.back4app.com";
Parse.User.enableUnsafeCurrentUser(); // Node has no browser storage for the session
await Parse.User.logIn(env.SEED_EMPLOYEE_EMAIL, env.SEED_EMPLOYEE_PASSWORD);

const data = await loadWeek(week);
console.log(`${data.jobs.length} jobs (${data.jobs.reduce((s, j) => s + j.manHours, 0).toFixed(1)} MH), ${data.crewDays.length} crew-days`);
const started = Date.now();
const request = buildSolveRequest({ weekStart: week, ...data });
if (args.includes("--save-request")) {
    // for debugging the solver directly; data/ is git-ignored (customer names and addresses)
    (await import("node:fs")).writeFileSync(`data/solve-request-${week}.json`, JSON.stringify(request, null, 1));
}
const result = await solveWeek(request);
const jobsById = Object.fromEntries(data.jobs.map((j) => [j.id, j]));
console.log(`solver ${result.status} in ${((Date.now() - started) / 1000).toFixed(0)} s: ${data.jobs.length - result.unassigned.length}/${data.jobs.length} scheduled`);
for (const u of result.unassigned) console.log(`  unassigned ${jobsById[u.jobId].customer?.name}: ${u.reasons.join("; ")}`);

const draft = draftFromSolver(week, data.crewDays, result);
const check = validateSchedule({ draft, jobsById, crewDays: data.crewDays, equipment: data.equipment, settings: data.settings });

// the app re-lays out the solver's routes; job times must come out identical
const mismatched = result.routes.filter((r) => {
    const times = (stops) => stops.filter((s) => s.type === "job").map((s) => `${s.jobId}@${s.start}`).join();
    return times(r.stops) !== times(check.timelines[r.crewDayId].stops);
});
console.log(`checker: ${check.metrics.errors} errors, ${check.metrics.warnings} warnings; solver/app mismatches: ${mismatched.length}`);
for (const v of check.violations) console.log(`  ${v.severity}: ${v.message}`);

console.log("\ncrew-days");
for (const cd of data.crewDays) {
    const { day, stops } = check.timelines[cd.id];
    if (!day) {
        console.log(`  ${cd.date} ${cd.lead.name.padEnd(8)} off`);
        continue;
    }
    const jobs = stops.filter((s) => s.type === "job")
        .map((s) => `${jobsById[s.jobId].customer?.lastName || jobsById[s.jobId].customer?.name} ${formatMinutes(s.start)}`);
    const hours = ((day.clockOut - day.clockIn) / 60).toFixed(1);
    console.log(`  ${cd.date} ${cd.lead.name.padEnd(8)} ${formatMinutes(day.clockIn)}–${formatMinutes(day.clockOut)} (${hours} h)  ${jobs.join(" → ")}`);
}

const people = Object.values(check.metrics.hoursByEmployee).filter((p) => p.hours > 0).sort((a, b) => b.hours - a.hours);
console.log(`\npaid hours: ${check.metrics.paidHours.toFixed(1)} total, ${people.filter((p) => p.hours > data.settings.weeklyTargetHours).length} over ${data.settings.weeklyTargetHours} h`);
console.log("  " + people.map((p) => `${p.name} ${p.hours.toFixed(1)}`).join(", "));
await Parse.User.logOut();
