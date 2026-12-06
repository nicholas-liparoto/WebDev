import { useMemo } from "react";
import { Calendar, dateFnsLocalizer } from "react-big-calendar";
import withDragAndDrop from "react-big-calendar/lib/addons/dragAndDrop";
import { format, getDay, parse, startOfWeek } from "date-fns";
import { enUS } from "date-fns/locale";
import "react-big-calendar/lib/css/react-big-calendar.css";
import "react-big-calendar/lib/addons/dragAndDrop/styles.css";
import { indexForTime, moveJob } from "../../../Scheduling/draft.js";
import { dateAt, minutesOf, parseDate } from "../../../Scheduling/time.js";
import { severityOf, yardStopText } from "./scheduleUi.jsx";

const localizer = dateFnsLocalizer({ format, parse, startOfWeek, getDay, locales: { "en-US": enUS } });
const DnDCalendar = withDragAndDrop(Calendar);

/** One day, one column per crew. Drag jobs to change time and/or crew. */
export default function DayCalendar({ date, crewDays, validation, jobsById, updateDraft, onOpenJob }) {
    const dayCrews = crewDays.filter((cd) => cd.date === date);

    const resources = useMemo(
        () => dayCrews.map((cd) => ({ id: cd.id, title: `${cd.lead.name} · L${cd.lead.level} · ${cd.trailer.capacityYards} yd · ${cd.members.length} ppl` })),
        [dayCrews],
    );

    const events = useMemo(
        () =>
            dayCrews.flatMap((cd) =>
                validation.timelines[cd.id].stops
                    .filter((s) => s.type === "job" || validation.timelines[cd.id].stops.length > 1)
                    .map((stop, i) => ({
                        id: stop.jobId ?? `${cd.id}-yard-${i}`,
                        title: stop.type === "job" ? jobsById[stop.jobId]?.customer?.name ?? stop.jobId : yardStopText(stop),
                        start: dateAt(date, stop.start),
                        end: dateAt(date, Math.max(stop.end, stop.start + 5)),
                        resourceId: cd.id,
                        stop,
                    })),
            ),
        [dayCrews, validation, jobsById, date],
    );

    const onEventDrop = ({ event, start, resourceId }) => {
        if (event.stop.type !== "job") return;
        const target = resourceId ?? event.resourceId;
        const minutes = minutesOf(start);
        const index = indexForTime(validation.timelines[target], event.stop.jobId, minutes);
        updateDraft((d) => moveJob(d, event.stop.jobId, { crewDayId: target, index, pinnedStart: minutes }));
    };

    if (!dayCrews.length) {
        return <div className="dashboard-empty-state"><h3>No crews working this day</h3></div>;
    }

    const min = parseDate(date);
    min.setHours(6);
    const max = parseDate(date);
    max.setHours(19);

    return (
        <div className="day-calendar">
            <DnDCalendar
                localizer={localizer}
                date={parseDate(date)}
                onNavigate={() => {}}
                view="day"
                views={["day"]}
                onView={() => {}}
                toolbar={false}
                events={events}
                resources={resources}
                resourceIdAccessor="id"
                resourceTitleAccessor="title"
                step={15}
                timeslots={4}
                min={min}
                max={max}
                draggableAccessor={(e) => e.stop.type === "job"}
                resizable={false}
                onEventDrop={onEventDrop}
                onSelectEvent={(e) => e.stop.type === "job" && onOpenJob(e.stop.jobId)}
                eventPropGetter={(e) => ({
                    className: e.stop.type === "job" ? `cal-job cal-job--${severityOf(validation.byJob[e.stop.jobId])}` : "cal-yard",
                })}
            />
        </div>
    );
}
