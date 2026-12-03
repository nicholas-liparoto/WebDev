import { parseProvider } from "./parse/ParseProvider.js";

// The active data provider. Every provider exposes the same shape and returns plain objects:
//   settings.get()                      -> settings
//   jobs.forWeek(weekStart)             -> Job[]
//   crewDays.forWeek(weekStart)         -> CrewDay[]
//   equipment.all()                     -> Equipment[]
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
