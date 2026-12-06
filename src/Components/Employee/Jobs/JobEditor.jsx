import { useState } from "react";
import Modal from "../Modal.jsx";
import { useSchedule } from "../ScheduleContext.jsx";
import { describeBlackout, WEEKDAY_NAMES } from "../../../Scheduling/time.js";

const COLORS = ["black", "brown", "red", "natural", "gold", "organic"];
const NEW_WEEKLY = { kind: "weekly", weekday: 1, start: "07:00", end: "12:00" };
const NEW_DATES = { kind: "dates", start: "", end: "" };

const formFromJob = (job) => ({
    mulchColor: job.mulchColor ?? "",
    mulchYards: job.mulchYards,
    debrisYards: job.debrisYards,
    manHours: job.manHours,
    recommendedTeamSize: job.recommendedTeamSize,
    level: job.level,
    requiresGM: job.requiresGM,
    gmMinutes: job.gmMinutes,
    earliestDate: job.earliestDate ?? "",
    notes: job.notes,
});

/** Number inputs hand back strings; the job stores numbers (blank -> 0). */
const toNumber = (value) => (value === "" ? 0 : Number(value));

/**
 * Edit everything the scheduler reads from a job: mulch, debris, man-hours, crew, level, GM,
 * equipment and the customer's blackout windows. Changes are saved straight to the database.
 */
export default function JobEditor({ jobId, onClose }) {
    const { jobsById, data, saveJobDetails, addEquipment } = useSchedule();
    const job = jobsById[jobId];
    const [form, setForm] = useState(() => formFromJob(job));
    const [equipmentIds, setEquipmentIds] = useState(() => job.equipment.map((e) => e.id));
    const [blackouts, setBlackouts] = useState(job.blackouts);
    const [newBlackout, setNewBlackout] = useState(NEW_WEEKLY);
    const [newEquipment, setNewEquipment] = useState(null); // { name, quantity, shareable } while adding
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState("");

    const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.type === "checkbox" ? e.target.checked : e.target.value }));
    const setDraftBlackout = (key) => (e) => setNewBlackout((b) => ({ ...b, [key]: key === "weekday" ? Number(e.target.value) : e.target.value }));

    const toggleEquipment = (id) =>
        setEquipmentIds((ids) => (ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]));

    const addBlackout = () => {
        const b = newBlackout;
        if (b.kind === "dates" && !b.start) return setError("Pick the first day of the blackout.");
        if (b.kind === "weekly" && b.start >= b.end) return setError("The blackout has to end after it starts.");
        const entry = b.kind === "dates" ? { kind: "dates", start: b.start, end: b.end && b.end >= b.start ? b.end : b.start } : b;
        setBlackouts((list) => [...list, entry]);
        setError("");
    };

    const saveNewEquipment = async () => {
        const name = newEquipment.name.trim();
        if (!name) return setError("Name the equipment first.");
        try {
            const created = await addEquipment({ name, quantity: Math.max(1, toNumber(newEquipment.quantity)), shareable: newEquipment.shareable });
            setEquipmentIds((ids) => [...ids, created.id]);
            setNewEquipment(null);
            setError("");
        } catch (e) {
            setError(`Couldn't add the equipment: ${e.message}`);
        }
    };

    const submit = async (e) => {
        e.preventDefault();
        setSaving(true);
        setError("");
        try {
            await saveJobDetails(jobId, {
                mulchColor: form.mulchColor.trim().toLowerCase() || null,
                mulchYards: toNumber(form.mulchYards),
                debrisYards: toNumber(form.debrisYards),
                manHours: toNumber(form.manHours),
                recommendedTeamSize: Math.max(1, toNumber(form.recommendedTeamSize)),
                level: Number(form.level),
                requiresGM: form.requiresGM,
                gmMinutes: toNumber(form.gmMinutes),
                earliestDate: form.earliestDate || null,
                notes: form.notes,
                equipmentIds,
            }, blackouts);
            onClose();
        } catch (saveError) {
            setError(`Couldn't save: ${saveError.message}`);
            setSaving(false);
        }
    };

    return (
        <Modal titleId="job-editor-title" wide onClose={onClose}>
            <h2 id="job-editor-title">{job.customer?.name}</h2>
            <p className="muted">{job.customer?.address}{!job.location && " · no map location"}</p>

            <form onSubmit={submit} className="modal-form">
                <div className="form-grid">
                    <label>
                        Mulch color
                        <input list="mulch-colors" value={form.mulchColor} onChange={set("mulchColor")} />
                        <datalist id="mulch-colors">{COLORS.map((c) => <option key={c} value={c} />)}</datalist>
                    </label>
                    <label>
                        Mulch (yd)
                        <input type="number" min={0} step={0.5} value={form.mulchYards} onChange={set("mulchYards")} />
                    </label>
                    <label>
                        Debris to haul (yd)
                        <input type="number" min={0} step={0.5} value={form.debrisYards} onChange={set("debrisYards")} />
                    </label>
                    <label>
                        Man-hours
                        <input type="number" min={0} step={0.25} value={form.manHours} onChange={set("manHours")} />
                    </label>
                    <label>
                        Recommended team
                        <input type="number" min={1} max={8} value={form.recommendedTeamSize} onChange={set("recommendedTeamSize")} />
                    </label>
                    <label>
                        Job level <span className="muted">(lead must be at least this)</span>
                        <select value={form.level} onChange={set("level")}>
                            {[1, 2, 3].map((n) => <option key={n} value={n}>Level {n}</option>)}
                        </select>
                    </label>
                    <label>
                        Not before
                        <input type="date" value={form.earliestDate} onChange={set("earliestDate")} />
                    </label>
                    <label className="checkbox-label">
                        <input type="checkbox" checked={form.requiresGM} onChange={set("requiresGM")} />
                        GM starts the job
                    </label>
                    {form.requiresGM && (
                        <label>
                            GM on site (min)
                            <input type="number" min={0} step={15} value={form.gmMinutes} onChange={set("gmMinutes")} />
                        </label>
                    )}
                </div>

                <fieldset className="editor-fieldset">
                    <legend>Equipment <span className="muted">(only one crew can use each piece per day)</span></legend>
                    <div className="chip-list">
                        {data.equipment.map((eq) => (
                            <label key={eq.id} className="checkbox-label">
                                <input type="checkbox" checked={equipmentIds.includes(eq.id)} onChange={() => toggleEquipment(eq.id)} />
                                {eq.name}{eq.quantity > 1 ? ` (×${eq.quantity})` : ""}
                            </label>
                        ))}
                        {!data.equipment.length && <span className="muted">No equipment yet.</span>}
                    </div>
                    {newEquipment ? (
                        <div className="inline-form">
                            <input aria-label="Equipment name" placeholder="Name" value={newEquipment.name} onChange={(e) => setNewEquipment((n) => ({ ...n, name: e.target.value }))} />
                            <input aria-label="How many" type="number" min={1} value={newEquipment.quantity} onChange={(e) => setNewEquipment((n) => ({ ...n, quantity: e.target.value }))} />
                            <button type="button" className="secondary-button" onClick={saveNewEquipment}>Add</button>
                            <button type="button" className="link-button" onClick={() => setNewEquipment(null)}>Cancel</button>
                        </div>
                    ) : (
                        <button type="button" className="link-button" onClick={() => setNewEquipment({ name: "", quantity: 1, shareable: false })}>+ New equipment</button>
                    )}
                </fieldset>

                <fieldset className="editor-fieldset">
                    <legend>Customer blackouts <span className="muted">(applies to every job at this property)</span></legend>
                    {blackouts.length ? (
                        <ul className="blackout-list">
                            {blackouts.map((b, i) => (
                                <li key={i}>
                                    {describeBlackout(b)}
                                    <button type="button" className="link-button" onClick={() => setBlackouts((list) => list.filter((_, k) => k !== i))} aria-label={`Remove ${describeBlackout(b)}`}>Remove</button>
                                </li>
                            ))}
                        </ul>
                    ) : <p className="muted">No restrictions.</p>}
                    <div className="inline-form">
                        <select aria-label="Blackout type" value={newBlackout.kind} onChange={(e) => setNewBlackout(e.target.value === "weekly" ? NEW_WEEKLY : NEW_DATES)}>
                            <option value="weekly">Every week</option>
                            <option value="dates">Specific dates</option>
                        </select>
                        {newBlackout.kind === "weekly" ? (
                            <>
                                <select aria-label="Day" value={newBlackout.weekday} onChange={setDraftBlackout("weekday")}>
                                    {WEEKDAY_NAMES.map((name, i) => <option key={name} value={i}>{name}</option>)}
                                </select>
                                <input aria-label="From" type="time" value={newBlackout.start} onChange={setDraftBlackout("start")} />
                                <input aria-label="Until" type="time" value={newBlackout.end} onChange={setDraftBlackout("end")} />
                            </>
                        ) : (
                            <>
                                <input aria-label="First day" type="date" value={newBlackout.start} onChange={setDraftBlackout("start")} />
                                <input aria-label="Last day" type="date" value={newBlackout.end} onChange={setDraftBlackout("end")} />
                            </>
                        )}
                        <button type="button" className="secondary-button" onClick={addBlackout}>Add</button>
                    </div>
                </fieldset>

                <label>
                    Notes
                    <textarea rows={2} value={form.notes} onChange={set("notes")} />
                </label>

                {error && <p className="auth-error" role="alert">{error}</p>}
                <div className="modal-actions">
                    <button type="submit" className="primary-button" disabled={saving}>{saving ? "Saving…" : "Save job"}</button>
                    <button type="button" className="link-button" onClick={onClose}>Cancel</button>
                </div>
            </form>
        </Modal>
    );
}
