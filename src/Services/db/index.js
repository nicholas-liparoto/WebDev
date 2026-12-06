import { parseProvider } from "./parse/ParseProvider.js";

// The active data provider. Every provider exposes the same shape and returns plain objects:
//   settings.get()                      -> settings
//   jobs.forWeek(weekStart)             -> Job[]
//   jobs.update(id, patch)              -> Job          (patch may include equipmentIds)
//   customers.update(id, { blackouts }) -> void
//   crewDays.forWeek(weekStart)         -> CrewDay[]
//   equipment.all()                     -> Equipment[]
//   equipment.create({ name, quantity, shareable }) -> Equipment
//   schedules.get(weekStart)            -> { run, routes } | null
//   schedules.save({ ... })             -> run
// To integrate another backend (or a test double), implement that shape and call setProvider().

let provider = parseProvider;

export function setProvider(next) {
    provider = next;
}

export function db() {
    return provider;
}
