import { Fragment, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import EmployeeLayout, { ColorDot, JobBadges } from "../EmployeeLayout.jsx";
import { useSchedule } from "../ScheduleContext.jsx";
import JobEditor from "./JobEditor.jsx";
import { crewDayFor, crewLeads, crewManHours } from "../../../Scheduling/crew.js";
import { describeBlackout, workDates } from "../../../Scheduling/time.js";
import { shortDate } from "../Schedule/scheduleUi.jsx";

/**
 * The week's inputs before scheduling: totals, who is working which day, and every job with the
 * fields the solver reads. The dispatcher can edit a job, leave jobs out, then generate the schedule.
 */
export default function JobsPage() {
    const { weekStart, data, loading, excluded, setExcluded, generate, busy, draft } = useSchedule();
    const [expanded, setExpanded] = useState(null); // job whose blackout details are open
    const [editing, setEditing] = useState(null); // job open in the editor
    const [generateError, setGenerateError] = useState("");
    const navigate = useNavigate();

    const jobs = useMemo(() => [...(data?.jobs ?? [])].sort((a, b) => (a.customer?.name ?? "").localeCompare(b.customer?.name ?? "")), [data]);
    const included = jobs.filter((j) => !excluded.has(j.id));
    // Demand (included jobs) vs supply (crew man-hours), so an over-full week shows before solving.
    // Delivery jobs are left out of the yard total: the supplier brings that mulch, not our trailers.
    const totals = useMemo(() => ({
        manHours: included.reduce((s, j) => s + j.manHours, 0),
        crewHours: (data?.crewDays ?? []).reduce((s, cd) => s + crewManHours(cd), 0),
        yards: included.filter((j) => !j.requiresDelivery).reduce((s, j) => s + j.mulchYards, 0),
        deliveries: included.filter((j) => j.requiresDelivery).length,
    }), [included, data]);

    // Excluded jobs live in shared state, so the choice survives switching to the Schedule page.
    const toggle = (id) => setExcluded((current) => {
        const next = new Set(current);
        next.has(id) ? next.delete(id) : next.add(id);
        return next;
    });

    // Run the solver for the included jobs and open the result. Replacing an existing schedule
    // throws away hand edits, so ask first.
    const onGenerate = async () => {
        setGenerateError("");
        const scheduledCount = draft ? Object.values(draft.routes).flat().length : 0;
        if (scheduledCount && !window.confirm("Replace the current schedule for this week with a newly generated one?")) return;
        try {
            await generate();
            navigate(`/employee/schedule?week=${weekStart}`);
        } catch (e) {
            setGenerateError(e.message);
        }
    };

    return (
        <EmployeeLayout title="Jobs for the week">
            {data && !loading && (
                <>
                    <section className="employee-summary" aria-label="Week totals">
                        <Stat label="Jobs to schedule" value={included.length} detail={`${jobs.length - included.length} excluded`} />
                        <Stat label="Man-hours needed" value={totals.manHours.toFixed(1)} detail={`${totals.crewHours.toFixed(0)} crew hours available`} />
                        <Stat label="Trailer mulch" value={`${totals.yards} yd`} detail="Hauled by crews" />
                        <Stat label="Deliveries" value={totals.deliveries} detail="Over 12 yd; supplier drops it" />
                    </section>

                    <div className="employee-actions">
                        <button
                            type="button"
                            className="primary-button"
                            onClick={onGenerate}
                            disabled={busy === "solving" || !included.length || !data.crewDays.length}
                        >
                            {busy === "solving" ? `Solving… (up to ${data.settings.timeLimitSeconds}s)` : "Generate week schedule"}
                        </button>
                        {!data.crewDays.length && <span className="muted">No crew schedules entered for this week.</span>}
                        {generateError && <p className="auth-error" role="alert">{generateError}</p>}
                    </div>

                    <CrewCapacity crewDays={data.crewDays} weekStart={weekStart} />

                    <section className="dashboard-panel" aria-labelledby="jobs-table-title">
                        <div className="dashboard-panel-heading">
                            <h2 id="jobs-table-title">Jobs ({jobs.length})</h2>
                            <span className="muted">Uncheck a job to leave it out of the generated schedule.</span>
                        </div>
                        {!jobs.length ? (
                            <div className="dashboard-empty-state">
                                <h3>No jobs for this week</h3>
                                <p>Jobs appear here when their “week of” is set to {weekStart}.</p>
                            </div>
                        ) : (
                            <div className="table-scroll">
                                <table className="data-table">
                                    <thead>
                                        <tr>
                                            <th scope="col"><span className="visually-hidden">Include</span></th>
                                            <th scope="col">Customer</th>
                                            <th scope="col">Mulch</th>
                                            <th scope="col">Debris</th>
                                            <th scope="col">Man-hrs</th>
                                            <th scope="col">Team</th>
                                            <th scope="col">Level</th>
                                            <th scope="col">Equipment</th>
                                            <th scope="col">Flags</th>
                                            <th scope="col">Blackouts</th>
                                            <th scope="col">Status</th>
                                            <th scope="col"><span className="visually-hidden">Edit</span></th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {jobs.map((job) => (
                                            <Fragment key={job.id}>
                                                <tr className={excluded.has(job.id) ? "is-excluded" : ""}>
                                                    <td>
                                                        <input
                                                            type="checkbox"
                                                            checked={!excluded.has(job.id)}
                                                            onChange={() => toggle(job.id)}
                                                            aria-label={`Include ${job.customer?.name}`}
                                                        />
                                                    </td>
                                                    <td>
                                                        <strong>{job.customer?.name}</strong>
                                                        <div className="muted">{job.customer?.address}</div>
                                                    </td>
                                                    <td className="nowrap"><ColorDot color={job.mulchColor} /> {job.mulchYards} yd {job.mulchColor}</td>
                                                    <td>{job.debrisYards ? `${job.debrisYards} yd` : "—"}</td>
                                                    <td>{job.manHours}</td>
                                                    <td>{job.recommendedTeamSize}</td>
                                                    <td>{job.level}</td>
                                                    <td>{job.equipment.map((e) => e.name).join(", ") || "—"}</td>
                                                    <td><JobBadges job={job} /></td>
                                                    <td>
                                                        {job.blackouts.length ? (
                                                            <button type="button" className="link-button" onClick={() => setExpanded(expanded === job.id ? null : job.id)} aria-expanded={expanded === job.id}>
                                                                {job.blackouts.length} window{job.blackouts.length > 1 ? "s" : ""}
                                                            </button>
                                                        ) : "—"}
                                                    </td>
                                                    <td><span className={`status status--${job.status}`}>{job.status}</span></td>
                                                    <td>
                                                        <button type="button" className="link-button" onClick={() => setEditing(job.id)} aria-label={`Edit ${job.customer?.name}`}>Edit</button>
                                                    </td>
                                                </tr>
                                                {expanded === job.id && (
                                                    <tr className="detail-row">
                                                        <td />
                                                        <td colSpan={11}>
                                                            <strong>Can't be on the property:</strong>{" "}
                                                            {job.blackouts.map(describeBlackout).join(" · ")}
                                                            {job.notes && <div className="muted">Notes: {job.notes}</div>}
                                                        </td>
                                                    </tr>
                                                )}
                                            </Fragment>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        )}
                    </section>
                    {editing && <JobEditor jobId={editing} onClose={() => setEditing(null)} />}
                </>
            )}
        </EmployeeLayout>
    );
}

/** One of the week-total cards at the top of the page. */
function Stat({ label, value, detail }) {
    return (
        <article className="dashboard-summary-card employee-stat">
            <p>{label}</p>
            <strong>{value}</strong>
            <span>{detail}</span>
        </article>
    );
}

/** Man-hours, headcount and trailer size for each lead on each working day. */
function CrewCapacity({ crewDays, weekStart }) {
    const dates = workDates(weekStart, crewDays);
    const leads = crewLeads(crewDays);
    if (!leads.length) return null;
    return (
        <section className="dashboard-panel" aria-labelledby="crew-capacity-title">
            <div className="dashboard-panel-heading">
                <h2 id="crew-capacity-title">Crew availability</h2>
            </div>
            <div className="table-scroll">
                <table className="data-table capacity-table">
                    <thead>
                        <tr>
                            <th scope="col">Lead</th>
                            {dates.map((d) => <th scope="col" key={d}>{shortDate(d)}</th>)}
                        </tr>
                    </thead>
                    <tbody>
                        {leads.map((lead) => (
                            <tr key={lead.id}>
                                <th scope="row">{lead.name} <span className="muted">L{lead.level}</span></th>
                                {dates.map((d) => {
                                    const cd = crewDayFor(crewDays, lead.id, d);
                                    return (
                                        <td key={d}>
                                            {cd ? (
                                                <>
                                                    <strong>{crewManHours(cd).toFixed(1)} h</strong>
                                                    <div className="muted">{cd.members.length} people · {cd.trailer.capacityYards} yd</div>
                                                </>
                                            ) : <span className="muted">Off</span>}
                                        </td>
                                    );
                                })}
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>
        </section>
    );
}
