import { describe, expect, it } from "vitest";
import { workDuration } from "../crew.js";
import { blackoutIntervals, mondayOf, workDates } from "../time.js";
import { planLoads } from "../trailer.js";
import { buildRouteTimeline } from "../timeline.js";
import { validateSchedule } from "../validate.js";
import { draftFromSolver, indexForTime, itemsFromStops, locateJob, moveJob, unassignJob } from "../draft.js";
import { MONDAY, byId, crewDay, items, job, settings } from "./fixtures.js";

const types = (timeline) => timeline.stops.map((s) => (s.type === "job" ? s.jobId : s.type));

describe("crew durations", () => {
    it("divides man-hours by people present", () => {
        expect(workDuration(8 * 60, 4, crewDay("A"), 16 * 60)).toBe(120);
    });
    it("stretches when a laborer leaves at noon", () => {
        expect(workDuration(11 * 60, 4, crewDay("A", MONDAY, { laborers: [["07:00", "12:00"]] }), 16 * 60)).toBe(180);
    });
    it("returns null when the work can't finish", () => {
        expect(workDuration(15 * 60, 8, crewDay("A"), 16 * 60)).toBeNull();
    });
});

describe("time helpers", () => {
    it("expands weekly and dated blackouts", () => {
        const blackouts = [
            { kind: "weekly", weekday: 1, start: "08:00", end: "10:00" },
            { kind: "dates", start: "2026-12-07T14:00", end: "2026-12-07T15:00" },
            { kind: "dates", start: "2026-12-09", end: "2026-12-09" },
        ];
        expect(blackoutIntervals(blackouts, MONDAY)).toEqual([[480, 600], [840, 900]]);
        expect(blackoutIntervals(blackouts, "2026-12-09")).toEqual([[0, 1440]]);
    });
    it("finds the Monday of a week", () => {
        expect(mondayOf("2026-12-10")).toBe(MONDAY);
        expect(mondayOf("2026-12-13")).toBe(MONDAY);
    });
    it("shows weekend days only when a crew works them", () => {
        expect(workDates(MONDAY, [])).toHaveLength(5);
        expect(workDates(MONDAY, [{ date: "2026-12-12" }])).toEqual(["2026-12-07", "2026-12-08", "2026-12-09", "2026-12-10", "2026-12-11", "2026-12-12"]);
    });
});

describe("trailer loads", () => {
    it("keeps same-color jobs that fit on one load", () => {
        expect(planLoads([job("a"), job("b")], 10, settings)).toHaveLength(1);
    });
    it("starts a new load on color change", () => {
        expect(planLoads([job("a"), job("b", { mulchColor: "black" })], 10, settings)).toHaveLength(2);
    });
    it("starts a new load when capacity is exceeded", () => {
        expect(planLoads([job("a", { mulchYards: 6 }), job("b", { mulchYards: 6 })], 10, settings)).toHaveLength(2);
    });
    it("ends a load after a debris job", () => {
        const debrisFirst = planLoads([job("d", { debrisYards: 3 }), job("c")], 10, settings);
        const debrisLast = planLoads([job("c"), job("d", { debrisYards: 3 })], 10, settings);
        expect(debrisFirst).toHaveLength(2);
        expect(debrisLast).toHaveLength(1);
    });
    it("reloads where the solver chose to, even if more would have fit", () => {
        const loads = planLoads([job("a", { mulchYards: 6 }), job("b", { mulchYards: 4, reloadBefore: true }), job("c", { mulchYards: 7 })], 12, settings);
        expect(loads.map((l) => l.yards)).toEqual([6, 11]);
    });
    it("lets delivery jobs ride along without using trailer space", () => {
        const loads = planLoads([job("a"), job("big", { mulchYards: 20, mulchColor: "black" }), job("b")], 10, settings);
        expect(loads).toHaveLength(1);
        expect(loads[0].yards).toBe(10);
    });
});

describe("route timeline", () => {
    it("user example: clean job then debris job on one load, then dump", () => {
        const jobs = [job("debris", { debrisYards: 3 }), job("clean", { east: 1.5 })];
        const timeline = buildRouteTimeline({ crewDay: crewDay("A"), items: items("clean", "debris"), jobsById: byId(jobs), settings });
        expect(types(timeline)).toEqual(["load", "clean", "debris", "dump"]);
        expect(timeline.violations).toEqual([]);
    });
    it("debris first forces a dump and reload in between", () => {
        const jobs = [job("debris", { debrisYards: 3 }), job("clean", { east: 1.5 })];
        const timeline = buildRouteTimeline({ crewDay: crewDay("A"), items: items("debris", "clean"), jobsById: byId(jobs), settings });
        expect(types(timeline)).toEqual(["load", "debris", "yard", "clean"]);
        expect(timeline.stops[2].actions).toEqual(["dump", "load"]);
    });
    it("waits out a customer blackout", () => {
        const blocked = job("j", { manHours: 2, blackouts: [{ kind: "weekly", weekday: 1, start: "07:00", end: "10:00" }] });
        const timeline = buildRouteTimeline({ crewDay: crewDay("A"), items: items("j"), jobsById: byId([blocked]), settings });
        expect(timeline.stops[1].start).toBe(600);
    });
    it("respects a pinned start", () => {
        const timeline = buildRouteTimeline({
            crewDay: crewDay("A"), items: [{ jobId: "j", pinnedStart: 13 * 60 }], jobsById: byId([job("j", { manHours: 2 })]), settings,
        });
        expect(timeline.stops[1].start).toBe(13 * 60);
    });
    it("flags under-qualified leads and small trailers", () => {
        const jobs = [job("lvl", { level: 3 }), job("big", { mulchYards: 11, manHours: 2 })];
        const timeline = buildRouteTimeline({ crewDay: crewDay("A", MONDAY, { level: 1 }), items: items("lvl", "big"), jobsById: byId(jobs), settings });
        const codes = timeline.violations.map((v) => v.code);
        expect(codes).toContain("level");
        expect(codes).toContain("trailer");
    });
    it("warns about morning deliveries but not afternoon ones", () => {
        const jobsById = byId([job("del", { mulchYards: 20, manHours: 2 })]);
        const morning = buildRouteTimeline({ crewDay: crewDay("A"), items: items("del"), jobsById, settings });
        const afternoon = buildRouteTimeline({ crewDay: crewDay("A"), items: [{ jobId: "del", pinnedStart: 13 * 60 }], jobsById, settings });
        expect(morning.violations.map((v) => v.code)).toEqual(["early-delivery"]);
        expect(afternoon.violations).toEqual([]);
    });
    it("flags overtime", () => {
        const timeline = buildRouteTimeline({ crewDay: crewDay("A"), items: items("long"), jobsById: byId([job("long", { manHours: 30 })]), settings });
        expect(timeline.violations.map((v) => v.code)).toContain("overtime");
    });
});

describe("week validation", () => {
    const skid = { id: "skid", name: "Skid steer", quantity: 1, shareable: false };

    it("flags equipment used by two crews on the same day", () => {
        const jobs = [job("a", { equipment: [skid] }), job("b", { equipment: [skid] })];
        const crews = [crewDay("A"), crewDay("B")];
        const draft = { routes: { [crews[0].id]: items("a"), [crews[1].id]: items("b") }, unassigned: [] };
        const result = validateSchedule({ draft, jobsById: byId(jobs), crewDays: crews, equipment: [skid], settings });
        expect(result.violations.filter((v) => v.code === "equipment")).toHaveLength(2);
    });

    it("flags a double-booked GM", () => {
        const jobs = [job("a", { requiresGM: true }), job("b", { requiresGM: true })];
        const crews = [crewDay("A"), crewDay("B")];
        const draft = { routes: { [crews[0].id]: items("a"), [crews[1].id]: items("b") }, unassigned: [] };
        const result = validateSchedule({ draft, jobsById: byId(jobs), crewDays: crews, equipment: [], settings });
        expect(result.byJob.a.map((v) => v.code)).toContain("gm");
    });
});

describe("draft operations", () => {
    const crews = [crewDay("A"), crewDay("B")];
    const solver = {
        routes: [{ crewDayId: crews[0].id, stops: [{ type: "load" }, { type: "job", jobId: "a", start: 480 }] }],
        unassigned: [{ jobId: "b", reasons: ["No room"] }],
    };

    it("builds a draft from solver output with pins", () => {
        const draft = draftFromSolver(MONDAY, crews, solver);
        expect(draft.routes[crews[0].id]).toEqual([{ jobId: "a", pinnedStart: 480, reloadBefore: false }]);
        expect(draft.unassigned).toEqual(["b"]);
        expect(draft.reasons.b).toEqual(["No room"]);
    });

    it("moves and unassigns jobs", () => {
        let draft = draftFromSolver(MONDAY, crews, solver);
        draft = moveJob(draft, "b", { crewDayId: crews[1].id });
        expect(locateJob(draft, "b").crewDayId).toBe(crews[1].id);
        expect(draft.unassigned).toEqual([]);
        draft = moveJob(draft, "a", { crewDayId: crews[1].id, index: 0 });
        expect(draft.routes[crews[1].id].map((i) => i.jobId)).toEqual(["a", "b"]);
        draft = unassignJob(draft, "a");
        expect(draft.unassigned).toEqual(["a"]);
    });

    it("keeps the solver's reload points", () => {
        const stops = [{ type: "load" }, { type: "job", jobId: "a", start: 450 }, { type: "yard" }, { type: "job", jobId: "b", start: 630 }, { type: "job", jobId: "c", start: 765 }];
        expect(itemsFromStops(stops).map((i) => i.reloadBefore)).toEqual([false, true, false]);
    });

    it("finds the insert index for a dropped time", () => {
        const timeline = { stops: [{ type: "load" }, { type: "job", jobId: "x", start: 480 }, { type: "job", jobId: "y", start: 720 }] };
        expect(indexForTime(timeline, "z", 600)).toBe(1);
        expect(indexForTime(timeline, "z", 900)).toBe(2);
    });
});

describe("labor rules", () => {
    const week = (jobs, crews, routes) =>
        validateSchedule({ draft: { routes, unassigned: [] }, jobsById: byId(jobs), crewDays: crews, equipment: [], settings });

    it("pays laborers from leaving the shop and adds the lead's shop prep", () => {
        const crew = crewDay("A", MONDAY, { laborers: [["07:00", "16:00"], ["13:00", "16:00"]] });
        const result = week([job("a", { east: 2 })], [crew], { [crew.id]: items("a") });
        const { day } = result.timelines[crew.id];
        expect(day.depart - day.clockIn).toBe(settings.leadShopMinutes);
        const hours = result.metrics.hoursByEmployee;
        expect(hours["lead-A"].hours).toBeCloseTo((day.clockOut - day.clockIn) / 60);
        expect(hours["lab-A-0"].hours).toBeCloseTo((day.clockOut - day.depart) / 60);
        expect(hours["lab-A-1"].hours).toBe(0); // back before 1 PM
    });

    it("flags a lead day longer than 10 hours", () => {
        const crew = crewDay("A", MONDAY, { start: "06:00", end: "20:00" });
        const result = week([job("a", { manHours: 22 })], [crew], { [crew.id]: items("a") });
        expect(result.violations.map((v) => v.code)).toContain("long-day");
    });

    it("errors past 45 hours or a fifth day, and warns past the 40-hour target", () => {
        const dates = ["2026-12-07", "2026-12-08", "2026-12-09", "2026-12-10", "2026-12-11"];
        const crews = dates.map((d) => crewDay("A", d, { start: "06:00", end: "20:00" }));
        const jobs = dates.map((_, i) => job(`j${i}`, { manHours: 18 })); // ~9.8 h lead days
        const routes = Object.fromEntries(crews.map((cd, i) => [cd.id, items(`j${i}`)]));
        const five = week(jobs, crews, routes).violations;
        expect(five.some((v) => v.code === "weekly-hours" && v.severity === "error")).toBe(true); // ~49 h
        expect(five.some((v) => v.code === "lead-days")).toBe(true);

        const four = Object.fromEntries(crews.slice(0, 4).map((cd, i) => [cd.id, items(`j${i}`)]));
        const fourDays = week(jobs, crews, four).violations; // ~39 h
        expect(fourDays.some((v) => v.code === "lead-days" || v.code === "weekly-hours")).toBe(false);
        const strict = validateSchedule({
            draft: { routes: four, unassigned: [] }, jobsById: byId(jobs), crewDays: crews, equipment: [],
            settings: { ...settings, weeklyTargetHours: 35 },
        });
        expect(strict.violations.some((v) => v.code === "weekly-hours" && v.severity === "warning")).toBe(true);
    });
});
