// Small pieces shared by the week grid, day calendar, side panels and stop editor.
import { ColorDot, JobBadges } from "../EmployeeLayout.jsx";
import { formatMinutes, parseDate } from "../../../Scheduling/time.js";

// Job chips carry the job id under our own type so drops ignore unrelated drags (text, files).
// It is also set as text/plain, because some browsers only hand back standard types on drop.
const DRAG_TYPE = "application/x-job-id";

/** The job id carried by a drop event, or "" when the drag wasn't a job chip. */
export const draggedJobId = (e) => e.dataTransfer.getData(DRAG_TYPE) || e.dataTransfer.getData("text/plain");

export const shortDate = (date) => parseDate(date).toLocaleDateString(undefined, { weekday: "short", month: "numeric", day: "numeric" });

export const crewDayLabel = (cd) => `${shortDate(cd.date)} · ${cd.lead.name} (L${cd.lead.level}, ${cd.trailer.capacityYards} yd)`;

/** Worst problem on a job, used to colour its chip: any error -> "error", else any -> "warning". */
export function severityOf(violations = []) {
    if (violations.some((v) => v.severity === "error")) return "error";
    if (violations.length) return "warning";
    return "ok";
}

/** One-line description of a yard/load/dump stop. */
export function yardStopText(stop) {
    const load = stop.yards ? `load ${stop.yards} yd ${stop.color ?? ""}`.trim() : null;
    if (stop.type === "load") return load ? `Yard: ${load}` : "Leave yard";
    if (stop.type === "dump") return "Yard: dump debris";
    const parts = [stop.actions.includes("dump") ? "dump debris" : null, stop.actions.includes("load") ? load : null].filter(Boolean);
    return `Yard: ${parts.join(", ") || "stop"}`;
}

/** Draggable button for one job; click opens the stop editor. Problems show in the tooltip. */
export function JobChip({ job, stop, violations, onOpen, draggable = true, compact = false }) {
    const severity = severityOf(violations);
    const onDragStart = (e) => {
        e.dataTransfer.setData(DRAG_TYPE, job.id);
        e.dataTransfer.setData("text/plain", job.id);
        e.dataTransfer.effectAllowed = "move";
    };
    return (
        <button
            type="button"
            className={`job-chip job-chip--${severity}`}
            draggable={draggable}
            onDragStart={onDragStart}
            onClick={() => onOpen(job.id)}
            title={violations?.map((v) => v.message).join("\n") || undefined}
        >
            {stop && <span className="job-chip-time">{formatMinutes(stop.start)}–{formatMinutes(stop.end)}</span>}
            <span className="job-chip-name">{job.customer?.name ?? job.id}</span>
            {!compact && (
                <span className="job-chip-meta">
                    <ColorDot color={job.mulchColor} /> {job.mulchYards} yd · {job.manHours} mh · L{job.level}
                    <JobBadges job={job} />
                </span>
            )}
            {severity !== "ok" && (
                <span className="visually-hidden">{severity === "error" ? "Has problems" : "Has warnings"}</span>
            )}
        </button>
    );
}
