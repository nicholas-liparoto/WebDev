import { useState } from "react";
import { clearPins, moveJob } from "../../../Scheduling/draft.js";
import { formatMinutes, workDates } from "../../../Scheduling/time.js";
import { crewManHours } from "../../../Scheduling/crew.js";
import { DRAG_TYPE, JobChip, shortDate, yardStopText } from "./scheduleUi.jsx";

/** Crews as rows, weekdays as columns. Drag job chips between cells (or onto a chip to go before it). */
export default function WeekGrid({ weekStart, crewDays, draft, validation, jobsById, updateDraft, onOpenJob }) {
    const dates = workDates(weekStart, crewDays);
    const leads = [...new Map(crewDays.map((cd) => [cd.lead.id, cd.lead])).values()];
    const [over, setOver] = useState(null);

    const drop = (e, crewDayId, index) => {
        e.preventDefault();
        e.stopPropagation();
        setOver(null);
        const jobId = e.dataTransfer.getData(DRAG_TYPE) || e.dataTransfer.getData("text/plain");
        if (!jobId || !jobsById[jobId]) return;
        updateDraft((d) => moveJob(d, jobId, { crewDayId, index, pinnedStart: null }));
    };

    if (!leads.length) {
        return <div className="dashboard-empty-state"><h3>No crew schedules for this week</h3><p>Add CrewDay rows for the week to schedule jobs.</p></div>;
    }

    return (
        <div className="table-scroll">
            <table className="week-grid">
                <thead>
                    <tr>
                        <th scope="col">Crew</th>
                        {dates.map((d) => <th scope="col" key={d}>{shortDate(d)}</th>)}
                    </tr>
                </thead>
                <tbody>
                    {leads.map((lead) => (
                        <tr key={lead.id}>
                            <th scope="row" className="week-grid-lead">
                                {lead.name}
                                <div className="muted">Level {lead.level}</div>
                            </th>
                            {dates.map((date) => {
                                const cd = crewDays.find((c) => c.date === date && c.lead.id === lead.id);
                                if (!cd) return <td key={date} className="week-grid-off">Off</td>;
                                const timeline = validation.timelines[cd.id];
                                const hasPins = draft.routes[cd.id]?.some((i) => i.pinnedStart != null);
                                const jobStops = timeline.stops.filter((s) => s.type === "job");
                                return (
                                    <td
                                        key={date}
                                        className={`week-grid-cell${over === cd.id ? " is-over" : ""}`}
                                        onDragOver={(e) => { e.preventDefault(); setOver(cd.id); }}
                                        onDragLeave={() => setOver((o) => (o === cd.id ? null : o))}
                                        onDrop={(e) => drop(e, cd.id, undefined)}
                                    >
                                        <div className="cell-head">
                                            <span className="muted">{cd.members.length} ppl · {crewManHours(cd).toFixed(0)} h · {cd.trailer.capacityYards} yd</span>
                                            {hasPins && (
                                                <button
                                                    type="button"
                                                    className="link-button"
                                                    title="Drop fixed start times so jobs run back-to-back"
                                                    onClick={() => updateDraft((d) => clearPins(d, cd.id))}
                                                >
                                                    Compact
                                                </button>
                                            )}
                                        </div>
                                        {jobStops.length === 0 && <div className="cell-empty">Drop jobs here</div>}
                                        {timeline.stops.map((stop, i) =>
                                            stop.type === "job" ? (
                                                <div
                                                    key={stop.jobId}
                                                    onDragOver={(e) => e.preventDefault()}
                                                    onDrop={(e) => drop(e, cd.id, jobStops.indexOf(stop))}
                                                >
                                                    <JobChip
                                                        job={jobsById[stop.jobId]}
                                                        stop={stop}
                                                        violations={validation.byJob[stop.jobId]}
                                                        onOpen={onOpenJob}
                                                    />
                                                </div>
                                            ) : (
                                                jobStops.length > 0 && (
                                                    <div key={`yard-${i}`} className="yard-stop">
                                                        {formatMinutes(stop.start)} {yardStopText(stop)}
                                                    </div>
                                                )
                                            ),
                                        )}
                                        {jobStops.length > 0 && (
                                            <div className="cell-foot muted">
                                                {formatMinutes(timeline.day.clockIn)}–{formatMinutes(timeline.day.clockOut)} ({((timeline.day.clockOut - timeline.day.clockIn) / 60).toFixed(1)} h) · {timeline.driveMinutes} min driving
                                            </div>
                                        )}
                                    </td>
                                );
                            })}
                        </tr>
                    ))}
                </tbody>
            </table>
        </div>
    );
}
