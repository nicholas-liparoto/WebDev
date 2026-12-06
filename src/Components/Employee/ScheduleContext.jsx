import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import {
    createEquipment,
    getSavedSchedule,
    loadWeek,
    saveSchedule,
    updateCustomerBlackouts,
    updateJob,
} from "../../Services/SchedulingRepository.js";
import { buildSolveRequest, solveWeek } from "../../Scheduling/solverClient.js";
import { draftFromSolver, emptyDraft } from "../../Scheduling/draft.js";
import { validateSchedule } from "../../Scheduling/validate.js";
import { addDays, mondayOf, toDateStr } from "../../Scheduling/time.js";

// Week data + the working schedule draft, shared by the Jobs and Schedule pages so a generated
// schedule survives navigating between them.

const ScheduleContext = createContext(null);

export const useSchedule = () => useContext(ScheduleContext);

function initialWeek() {
    const param = new URLSearchParams(window.location.search).get("week");
    return mondayOf(param ?? addDays(toDateStr(new Date()), 7));
}

export function ScheduleProvider({ children }) {
    const [weekStart, setWeekStartState] = useState(initialWeek);
    const [data, setData] = useState(null);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState("");
    const [draft, setDraft] = useState(null);
    const [dirty, setDirty] = useState(false);
    const [savedRun, setSavedRun] = useState(null);
    const [solverInfo, setSolverInfo] = useState(null);
    const [excluded, setExcluded] = useState(() => new Set());
    const [busy, setBusy] = useState(""); // "solving" | "saving" | ""

    const load = useCallback(async (week) => {
        setLoading(true);
        setError("");
        try {
            const [weekData, saved] = await Promise.all([loadWeek(week), getSavedSchedule(week)]);
            setData(weekData);
            setSavedRun(saved?.run ?? null);
            setSolverInfo(null);
            setDirty(false);
            setExcluded(new Set());
            setDraft(saved ? draftFromSaved(week, weekData, saved.routes) : emptyDraft(week, weekData.crewDays, weekData.jobs));
        } catch (loadError) {
            setError(loadError.message || "Couldn't load the week.");
            setData(null);
            setDraft(null);
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        load(weekStart);
    }, [weekStart, load]);

    const setWeekStart = useCallback((dateStr) => {
        const monday = mondayOf(dateStr);
        const url = new URL(window.location.href);
        url.searchParams.set("week", monday);
        window.history.replaceState(null, "", url);
        setWeekStartState(monday);
    }, []);

    const jobsById = useMemo(() => Object.fromEntries((data?.jobs ?? []).map((j) => [j.id, j])), [data]);

    const validation = useMemo(() => {
        if (!data || !draft) return null;
        return validateSchedule({ draft, jobsById, crewDays: data.crewDays, equipment: data.equipment, settings: data.settings });
    }, [data, draft, jobsById]);

    const updateDraft = useCallback((updater) => {
        setDraft((current) => updater(current));
        setDirty(true);
    }, []);

    const generate = useCallback(async () => {
        if (!data) return;
        if (!data.settings.yard) throw new Error("Set the yard location in the Settings class before generating.");
        setBusy("solving");
        try {
            const jobs = data.jobs.filter((j) => !excluded.has(j.id));
            const request = buildSolveRequest({ weekStart, jobs, crewDays: data.crewDays, equipment: data.equipment, settings: data.settings });
            const result = await solveWeek(request);
            const next = draftFromSolver(weekStart, data.crewDays, result);
            next.unassigned.push(...[...excluded].filter((id) => jobsById[id]));
            setDraft(next);
            setSolverInfo({ status: result.status, metrics: result.metrics });
            setDirty(true);
            return result;
        } finally {
            setBusy("");
        }
    }, [data, excluded, jobsById, weekStart]);

    const save = useCallback(async ({ finalize }) => {
        if (!data || !validation) return;
        setBusy("saving");
        try {
            const run = await saveSchedule({
                weekStart,
                crewDays: data.crewDays,
                timelines: validation.timelines,
                unassigned: draft.unassigned,
                metrics: validation.metrics,
                finalize,
                jobs: data.jobs,
            });
            setSavedRun(run);
            setDirty(false);
            if (finalize) {
                const scheduled = new Set(Object.values(draft.routes).flat().map((i) => i.jobId));
                setData((current) => ({
                    ...current,
                    jobs: current.jobs.map((j) => ({ ...j, status: scheduled.has(j.id) ? "scheduled" : "unscheduled" })),
                }));
            }
        } finally {
            setBusy("");
        }
    }, [data, draft, validation, weekStart]);

    /**
     * Save a job's edited fields and its customer's blackouts, then swap the updated job into the week
     * so badges, totals and the rule checker refresh without reloading.
     */
    const saveJobDetails = useCallback(async (jobId, patch, blackouts) => {
        const job = jobsById[jobId];
        const updated = await updateJob(jobId, patch);
        const customerId = job.customer?.id;
        const blackoutsChanged = customerId && blackouts && JSON.stringify(blackouts) !== JSON.stringify(job.blackouts);
        if (blackoutsChanged) await updateCustomerBlackouts(customerId, blackouts);
        setData((current) => ({
            ...current,
            jobs: current.jobs.map((j) => {
                if (j.id === jobId) return blackoutsChanged ? withBlackouts(updated, blackouts) : updated;
                // other jobs at the same property share the customer's blackouts
                return blackoutsChanged && j.customer?.id === customerId ? withBlackouts(j, blackouts) : j;
            }),
        }));
    }, [jobsById]);

    const addEquipment = useCallback(async (fields) => {
        const created = await createEquipment(fields);
        setData((current) => ({ ...current, equipment: [...current.equipment, created] }));
        return created;
    }, []);

    const value = {
        weekStart, setWeekStart, data, jobsById, loading, error, reload: () => load(weekStart),
        draft, updateDraft, dirty, validation, savedRun, solverInfo,
        excluded, setExcluded, busy, generate, save, saveJobDetails, addEquipment,
    };
    return <ScheduleContext.Provider value={value}>{children}</ScheduleContext.Provider>;
}

const withBlackouts = (job, blackouts) => ({ ...job, blackouts, customer: { ...job.customer, blackouts } });

function draftFromSaved(weekStart, weekData, savedRoutes) {
    const draft = emptyDraft(weekStart, weekData.crewDays, []);
    const jobIds = new Set(weekData.jobs.map((j) => j.id));
    const placed = new Set();
    for (const [crewDayId, items] of Object.entries(savedRoutes)) {
        if (!draft.routes[crewDayId]) continue;
        draft.routes[crewDayId] = items.filter((i) => jobIds.has(i.jobId));
        draft.routes[crewDayId].forEach((i) => placed.add(i.jobId));
    }
    draft.unassigned = weekData.jobs.filter((j) => !placed.has(j.id)).map((j) => j.id);
    return draft;
}
