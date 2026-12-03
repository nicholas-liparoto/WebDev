import { useEffect, useRef, useState } from "react";
import { indexForTime, locateJob, moveJob, unassignJob } from "../../../Scheduling/draft.js";
import { describeBlackout, formatMinutes, hhmm, toHHMM } from "../../../Scheduling/time.js";
import { ColorDot, JobBadges } from "../EmployeeLayout.jsx";
import { crewDayLabel } from "./scheduleUi.jsx";

/** Modal for precise edits: crew/day, fixed start time, or unassign. */
export default function StopEditor({ jobId, draft, crewDays, validation, jobsById, reasons, updateDraft, onClose }) {
    const job = jobsById[jobId];
    const location = locateJob(draft, jobId);
    const currentStop = location ? validation.timelines[location.crewDayId].stops.find((s) => s.jobId === jobId) : null;
    const [crewDayId, setCrewDayId] = useState(location?.crewDayId ?? crewDays[0]?.id ?? "");
    const [time, setTime] = useState(location?.item.pinnedStart != null ? toHHMM(location.item.pinnedStart) : "");
    const dialogRef = useRef(null);

    useEffect(() => {
        dialogRef.current?.focus();
        const onKey = (e) => e.key === "Escape" && onClose();
        document.addEventListener("keydown", onKey);
        return () => document.removeEventListener("keydown", onKey);
    }, [onClose]);

    const apply = (e) => {
        e.preventDefault();
        const pinnedStart = time ? hhmm(time) : null;
        const sameRoute = location?.crewDayId === crewDayId;
        const index = pinnedStart != null
            ? indexForTime(validation.timelines[crewDayId], jobId, pinnedStart)
            : sameRoute ? location.index : undefined;
        updateDraft((d) => moveJob(d, jobId, { crewDayId, index, pinnedStart }));
        onClose();
    };

    const unassign = () => {
        updateDraft((d) => unassignJob(d, jobId));
        onClose();
    };

    const violations = validation.byJob[jobId] ?? [];

    return (
        <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
            <div className="modal" role="dialog" aria-modal="true" aria-labelledby="stop-editor-title" tabIndex={-1} ref={dialogRef}>
                <h2 id="stop-editor-title">{job.customer?.name}</h2>
                <p className="muted">{job.customer?.address}</p>
                <p>
                    <ColorDot color={job.mulchColor} /> {job.mulchYards} yd {job.mulchColor}
                    {job.debrisYards ? ` · ${job.debrisYards} yd debris` : ""} · {job.manHours} man-hours · team of {job.recommendedTeamSize} · level {job.level}
                    {job.equipment.length ? ` · ${job.equipment.map((e) => e.name).join(", ")}` : ""} <JobBadges job={job} />
                </p>
                {job.blackouts.length > 0 && <p className="muted">Blackouts: {job.blackouts.map(describeBlackout).join(" · ")}</p>}
                {currentStop && <p>Currently {formatMinutes(currentStop.start)}–{formatMinutes(currentStop.end)}</p>}
                {!location && reasons?.length > 0 && (
                    <div className="issue-list issue-list--info"><strong>Why it wasn't scheduled:</strong> {reasons.join("; ")}</div>
                )}
                {violations.length > 0 && (
                    <ul className="issue-list">
                        {violations.map((v, i) => <li key={i} className={`issue issue--${v.severity}`}>{v.message}</li>)}
                    </ul>
                )}

                <form onSubmit={apply} className="modal-form">
                    <label>
                        Crew and day
                        <select value={crewDayId} onChange={(e) => setCrewDayId(e.target.value)} required>
                            {crewDays.map((cd) => <option key={cd.id} value={cd.id}>{crewDayLabel(cd)}</option>)}
                        </select>
                    </label>
                    <label>
                        Start no earlier than <span className="muted">(leave blank to follow the previous job)</span>
                        <input type="time" step={900} value={time} onChange={(e) => setTime(e.target.value)} />
                    </label>
                    <div className="modal-actions">
                        <button type="submit" className="primary-button">Apply</button>
                        {location && <button type="button" className="secondary-button" onClick={unassign}>Unassign</button>}
                        <button type="button" className="link-button" onClick={onClose}>Cancel</button>
                    </div>
                </form>
            </div>
        </div>
    );
}
