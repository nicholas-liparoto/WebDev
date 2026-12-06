import { NavLink, useNavigate } from "react-router-dom";
import { logoutUser } from "../Auth/AuthService.js";
import { useSchedule } from "./ScheduleContext.jsx";
import { addDays, parseDate } from "../../Scheduling/time.js";

const weekLabel = (weekStart) => {
    const fmt = (d) => parseDate(d).toLocaleDateString(undefined, { month: "short", day: "numeric" });
    return `${fmt(weekStart)} – ${fmt(addDays(weekStart, 4))}`;
};

export function WeekPicker() {
    const { weekStart, setWeekStart, dirty } = useSchedule();
    const change = (dateStr) => {
        if (dirty && !window.confirm("You have unsaved schedule changes for this week. Switch weeks anyway?")) return;
        setWeekStart(dateStr);
    };
    return (
        <div className="week-picker" role="group" aria-label="Week">
            <button type="button" onClick={() => change(addDays(weekStart, -7))} aria-label="Previous week">‹</button>
            <label>
                <span className="visually-hidden">Week of</span>
                <input type="date" value={weekStart} onChange={(e) => e.target.value && change(e.target.value)} />
            </label>
            <strong>{weekLabel(weekStart)}</strong>
            <button type="button" onClick={() => change(addDays(weekStart, 7))} aria-label="Next week">›</button>
        </div>
    );
}

export function JobBadges({ job }) {
    return (
        <span className="job-badges">
            {job.requiresDelivery && <span className="badge badge--delivery" title="Over 12 yd: supplier delivers the mulch">Delivery</span>}
            {job.debrisYards > 0 && <span className="badge badge--debris" title={`${job.debrisYards} yd of debris to haul`}>Debris</span>}
            {job.requiresGM && <span className="badge badge--gm" title={`GM on site for the first ${job.gmMinutes} min`}>GM</span>}
        </span>
    );
}

export function ColorDot({ color }) {
    if (!color) return null;
    return <span className="color-dot" style={{ "--dot": mulchSwatch(color) }} aria-hidden="true" />;
}

const SWATCHES = { brown: "#7a4f2a", black: "#2b2622", red: "#9c3b2a", natural: "#b08a5a", gold: "#c79a3b", organic: "#5b4a32" };
export const mulchSwatch = (color) => SWATCHES[color?.toLowerCase()] ?? "#8a8f86";

export default function EmployeeLayout({ children }) {
    const navigate = useNavigate();
    const { dirty } = useSchedule();
    const signOut = async () => {
        if (dirty && !window.confirm("You have unsaved schedule changes. Sign out anyway?")) return;
        await logoutUser();
        navigate("/employee/login");
    };
    return (
        <div className="employee-shell">
            <header className="employee-header">
                <span className="employee-brand">Smart Scheduler</span>
                <nav aria-label="Employee">
                    <NavLink to="/employee/jobs" className="employee-nav-link">Jobs</NavLink>
                    <NavLink to="/employee/schedule" className="employee-nav-link">Schedule</NavLink>
                </nav>
                <button type="button" className="employee-signout" onClick={signOut}>Sign out</button>
            </header>
            <main className="employee-main">{children}</main>
        </div>
    );
}
