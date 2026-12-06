import { ColorDot, JobBadges } from "../EmployeeLayout.jsx";
import { formatMinutes, parseDate } from "../../../Scheduling/time.js";

export const DRAG_TYPE = "application/x-job-id";

export const shortDate = (date) => parseDate(date).toLocaleDateString(undefined, { weekday: "short", month: "numeric", day: "numeric" });

export const crewDayLabel = (cd) => `${shortDate(cd.date)} · ${cd.lead.name} (L${cd.lead.level}, ${cd.trailer.capacityYards} yd)`;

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
