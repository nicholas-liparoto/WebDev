// Parse.Object -> plain objects. Nothing outside src/Services/db/parse should touch Parse objects,
// so the UI and the scheduler stay independent of the backend.

import { DEFAULT_SETTINGS } from "../../../Scheduling/jobs.js";

const geo = (point) => (point ? { lat: point.latitude, lng: point.longitude } : null);
const num = (value, fallback = 0) => (typeof value === "number" && !Number.isNaN(value) ? value : fallback);

export function mapCustomer(obj) {
    if (!obj) return null;
    const firstName = obj.get("firstName") ?? "";
    const lastName = obj.get("lastName") ?? "";
    return {
        id: obj.id,
        firstName,
        lastName,
        name: `${firstName} ${lastName}`.trim() || obj.get("email") || obj.id,
        email: obj.get("email") ?? "",
        phone: obj.get("phone") ?? "",
        address: obj.get("address") ?? "",
        location: geo(obj.get("location")),
        blackouts: obj.get("blackouts") ?? [],
    };
}

export function mapJob(obj, settings = DEFAULT_SETTINGS) {
    const customer = mapCustomer(obj.get("customer"));
    const mulchYards = num(obj.get("mulchYards"));
    return {
        id: obj.id,
        weekOf: obj.get("weekOf"),
        status: obj.get("status") ?? "unscheduled",
        customer,
        location: customer?.location ?? null,
        blackouts: customer?.blackouts ?? [],
        manHours: num(obj.get("manHours")),
        recommendedTeamSize: num(obj.get("recommendedTeamSize"), 2),
        level: num(obj.get("level"), 1),
        mulchColor: obj.get("mulchColor") ?? null,
        mulchYards,
        debrisYards: num(obj.get("debrisYards")),
        requiresDelivery: obj.get("requiresDelivery") ?? mulchYards > settings.deliveryThresholdYards,
        requiresGM: Boolean(obj.get("requiresGM")),
        gmMinutes: num(obj.get("gmMinutes"), 30),
        equipment: (obj.get("equipment") ?? []).filter(Boolean).map((e) => ({ id: e.id, name: e.get?.("name") ?? "" })),
        earliestDate: obj.get("earliestDate") ?? null,
        notes: obj.get("notes") ?? "",
        serviceId: obj.get("service")?.id ?? null,
    };
}

export function mapEmployee(obj) {
    if (!obj) return null;
    return { id: obj.id, name: obj.get("name") ?? "", role: obj.get("role") ?? "laborer", level: num(obj.get("level"), 1) };
}

export function mapTrailer(obj) {
    if (!obj) return null;
    return { id: obj.id, name: obj.get("name") ?? "", capacityYards: num(obj.get("capacityYards"), 10) };
}

export function mapCrewDay(obj) {
    const lead = mapEmployee(obj.get("lead"));
    return {
        id: obj.id,
        date: obj.get("date"),
        lead: { id: lead?.id, name: lead?.name ?? "", level: lead?.level ?? 1 },
        members: obj.get("members") ?? [],
        trailer: mapTrailer(obj.get("trailer")) ?? { id: "none", name: "No trailer", capacityYards: 0 },
    };
}

export function mapEquipment(obj) {
    return { id: obj.id, name: obj.get("name") ?? "", quantity: num(obj.get("quantity"), 1), shareable: Boolean(obj.get("shareable")) };
}

export function mapSettings(obj) {
    if (!obj) return { ...DEFAULT_SETTINGS };
    const fields = Object.keys(DEFAULT_SETTINGS).filter((k) => k !== "yard");
    const overrides = Object.fromEntries(fields.filter((k) => obj.get(k) !== undefined).map((k) => [k, obj.get(k)]));
    return { ...DEFAULT_SETTINGS, ...overrides, yard: geo(obj.get("yardLocation")) };
}

export function mapScheduleRun(obj) {
    if (!obj) return null;
    return {
        id: obj.id,
        weekStart: obj.get("weekStart"),
        status: obj.get("status") ?? "draft",
        metrics: obj.get("metrics") ?? {},
        updatedAt: obj.updatedAt,
    };
}
