import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import EmployeeLayout from "../EmployeeLayout.jsx";
import { useSchedule } from "../ScheduleContext.jsx";
import { unassignJob } from "../../../Scheduling/draft.js";
import { workDates } from "../../../Scheduling/time.js";
import WeekGrid from "./WeekGrid.jsx";
import DayCalendar from "./DayCalendar.jsx";
import StopEditor from "./StopEditor.jsx";
import JobEditor from "../Jobs/JobEditor.jsx";
import { JobChip, draggedJobId, shortDate } from "./scheduleUi.jsx";

/**
 * The working schedule for the week: a week grid (crews x days) or a per-day calendar, where the
 * dispatcher drags jobs around, plus side panels for metrics, unassigned jobs, paid hours and
 * rule problems. Edits change a local draft; nothing reaches the database until Save or Finalize.
 */
export default function SchedulePage() {
    const {
        weekStart, data, jobsById, loading, draft, updateDraft, dirty, validation,
        savedRun, solverInfo, busy, save,
    } = useSchedule();
    const [view, setView] = useState("week");
    const [day, setDay] = useState(weekStart);
    const [editing, setEditing] = useState(null);
    const [editingDetails, setEditingDetails] = useState(null);
    const [saveError, setSaveError] = useState("");

    // Day view starts on Monday again whenever the week changes.
    useEffect(() => setDay(weekStart), [weekStart]);

    // Warn before closing or reloading the tab with unsaved edits.
    useEffect(() => {
        if (!dirty) return undefined;
        const warn = (e) => {
            e.preventDefault();
            e.returnValue = "";
        };
        window.addEventListener("beforeunload", warn);
        return () => window.removeEventListener("beforeunload", warn);
    }, [dirty]);

    // finalize = publish to customers (creates their appointments); otherwise save as a draft.
    // Finalizing with rule problems is allowed, since the dispatcher may know better, but needs a confirm.
    const onSave = async (finalize) => {
        setSaveError("");
        if (finalize && validation.metrics.errors > 0 &&
            !window.confirm(`This schedule still has ${validation.metrics.errors} problem(s). Finalize anyway?`)) return;
        try {
            await save({ finalize });
        } catch (e) {
            setSaveError(e.message || "Couldn't save the schedule.");
        }
    };

    const ready = data && draft && validation && !loading;

    return (
        <EmployeeLayout title="Week schedule">
            {ready && (
                <>
                    <div className="schedule-toolbar">
                        <div className="segmented" role="group" aria-label="View">
                            <button type="button" aria-pressed={view === "week"} onClick={() => setView("week")}>Week</button>
                            <button type="button" aria-pressed={view === "day"} onClick={() => setView("day")}>Day</button>
                        </div>
                        {view === "day" && (
                            <div className="segmented" role="group" aria-label="Day">
                                {workDates(weekStart, data.crewDays).map((d) => (
                                    <button key={d} type="button" aria-pressed={day === d} onClick={() => setDay(d)}>{shortDate(d)}</button>
                                ))}
                            </div>
                        )}
                        <span className="toolbar-spacer" />
                        <SaveState dirty={dirty} savedRun={savedRun} />
                        <button type="button" className="secondary-button" disabled={busy === "saving"} onClick={() => onSave(false)}>Save draft</button>
                        <button type="button" className="primary-button" disabled={busy === "saving"} onClick={() => onSave(true)}>
                            {busy === "saving" ? "Saving…" : "Finalize"}
                        </button>
                    </div>
                    {saveError && <p className="auth-error" role="alert">{saveError}</p>}

                    <section className="schedule-metrics" aria-label="Schedule summary">
                        <Metric label="Scheduled" value={validation.metrics.jobsScheduled} />
                        <Metric label="Unassigned" value={validation.metrics.jobsUnassigned} />
                        <Metric label="Driving" value={`${Math.round(validation.metrics.driveMinutes / 6) / 10} h`} />
                        <Metric label="Yard trips" value={validation.metrics.yardVisits} />
                        <Metric label="Problems" value={validation.metrics.errors} tone={validation.metrics.errors ? "error" : "ok"} />
                        <Metric label="Warnings" value={validation.metrics.warnings} tone={validation.metrics.warnings ? "warning" : "ok"} />
                        {solverInfo && <Metric label="Solver" value={solverInfo.status.toLowerCase()} detail={`${solverInfo.metrics.solveSeconds}s`} />}
                    </section>

                    {!Object.values(draft.routes).some((r) => r.length) && (
                        <div className="dashboard-empty-state">
                            <h3>Nothing scheduled yet</h3>
                            <p>Generate a schedule from the <Link to={`/employee/jobs?week=${weekStart}`}>Jobs page</Link>, or drag unassigned jobs onto a crew.</p>
                        </div>
                    )}

                    <div className="schedule-layout">
                        <div className="schedule-board">
                            {view === "week" ? (
                                <WeekGrid
                                    weekStart={weekStart}
                                    crewDays={data.crewDays}
                                    draft={draft}
                                    validation={validation}
                                    jobsById={jobsById}
                                    updateDraft={updateDraft}
                                    onOpenJob={setEditing}
                                />
                            ) : (
                                <DayCalendar
                                    date={day}
                                    crewDays={data.crewDays}
                                    validation={validation}
                                    jobsById={jobsById}
                                    updateDraft={updateDraft}
                                    onOpenJob={setEditing}
                                />
                            )}
                        </div>
                        <aside className="schedule-side">
                            <UnassignedTray draft={draft} jobsById={jobsById} updateDraft={updateDraft} onOpen={setEditing} />
                            <IssueList violations={validation.violations} jobsById={jobsById} onOpen={setEditing} />
                            <CrewHours hoursByEmployee={validation.metrics.hoursByEmployee} settings={data.settings} />
                        </aside>
                    </div>

                    {editing && jobsById[editing] && (
                        <StopEditor
                            jobId={editing}
                            draft={draft}
                            crewDays={data.crewDays}
                            validation={validation}
                            jobsById={jobsById}
                            reasons={draft.reasons[editing]}
                            updateDraft={updateDraft}
                            onClose={() => setEditing(null)}
                            onEditJob={(jobId) => {
                                setEditing(null);
                                setEditingDetails(jobId);
                            }}
                        />
                    )}
                    {editingDetails && jobsById[editingDetails] && (
                        <JobEditor jobId={editingDetails} onClose={() => setEditingDetails(null)} />
                    )}
                </>
            )}
        </EmployeeLayout>
    );
}

/** Whether the draft on screen matches what's saved. */
function SaveState({ dirty, savedRun }) {
    if (dirty) return <span className="save-state save-state--dirty">Unsaved changes</span>;
    if (savedRun) return <span className="save-state">{savedRun.status === "final" ? "Finalized" : "Draft saved"}</span>;
    return <span className="save-state">Not saved</span>;
}

/** One number in the metrics row; tone colours it ("ok", "warning" or "error"). */
function Metric({ label, value, detail, tone = "ok" }) {
    return (
        <div className={`metric metric--${tone}`}>
            <span>{label}</span>
            <strong>{value}</strong>
            {detail && <small>{detail}</small>}
        </div>
    );
}

/**
 * Jobs with no crew. The solver lists why it couldn't place each one (draft.reasons); dropping a
 * scheduled job here takes it off its route.
 */
function UnassignedTray({ draft, jobsById, updateDraft, onOpen }) {
    const [over, setOver] = useState(false);
    const onDrop = (e) => {
        e.preventDefault();
        setOver(false);
        const jobId = draggedJobId(e);
        if (jobId && jobsById[jobId]) updateDraft((d) => unassignJob(d, jobId));
    };
    const jobs = draft.unassigned.map((id) => jobsById[id]).filter(Boolean);
    return (
        <section
            className={`dashboard-panel side-panel${over ? " is-over" : ""}`}
            aria-labelledby="unassigned-title"
            onDragOver={(e) => { e.preventDefault(); setOver(true); }}
            onDragLeave={() => setOver(false)}
            onDrop={onDrop}
        >
            <h2 id="unassigned-title">Unassigned ({jobs.length})</h2>
            {!jobs.length && <p className="muted">Every job has a crew. Drag a job here to unassign it.</p>}
            {jobs.map((job) => (
                <div key={job.id} className="unassigned-item">
                    <JobChip job={job} onOpen={onOpen} />
                    {draft.reasons[job.id] && <p className="muted small">{draft.reasons[job.id].join("; ")}</p>}
                </div>
            ))}
        </section>
    );
}

/** Paid hours per person this week, longest first, against the 40 h target and 45 h limit. */
function CrewHours({ hoursByEmployee, settings }) {
    const people = Object.entries(hoursByEmployee).filter(([, p]) => p.hours > 0).sort((a, b) => b[1].hours - a[1].hours);
    const total = people.reduce((sum, [, p]) => sum + p.hours, 0);
    const level = (h) => (h > settings.weeklyMaxHours ? "error" : h > settings.weeklyTargetHours ? "warning" : "ok");
    return (
        <section className="dashboard-panel side-panel" aria-labelledby="hours-title">
            <h2 id="hours-title">Paid hours ({total.toFixed(0)} h)</h2>
            <p className="muted small">Target {settings.weeklyTargetHours} h, limit {settings.weeklyMaxHours} h per person.</p>
            <ul className="hours-list">
                {people.map(([id, p]) => (
                    <li key={id} className={`hours-row hours-row--${level(p.hours)}`}>
                        <span>{p.name}{p.role === "lead" ? " (lead)" : ""}</span>
                        <span>{p.hours.toFixed(1)} h · {p.days} d</span>
                    </li>
                ))}
            </ul>
        </section>
    );
}

/** Every rule problem in the week, errors first; a problem tied to a job opens that job. */
function IssueList({ violations, jobsById, onOpen }) {
    const sorted = [...violations].sort((a, b) => (a.severity === b.severity ? 0 : a.severity === "error" ? -1 : 1));
    return (
        <section className="dashboard-panel side-panel" aria-labelledby="issues-title">
            <h2 id="issues-title">Issues ({violations.length})</h2>
            {!violations.length && <p className="muted">No problems found.</p>}
            <ul className="issue-list">
                {sorted.map((v, i) => (
                    <li key={i} className={`issue issue--${v.severity}`}>
                        {v.jobId && jobsById[v.jobId] ? (
                            <button type="button" className="link-button" onClick={() => onOpen(v.jobId)}>{v.message}</button>
                        ) : v.message}
                        {v.date && <span className="muted small"> · {shortDate(v.date)}</span>}
                    </li>
                ))}
            </ul>
        </section>
    );
}
