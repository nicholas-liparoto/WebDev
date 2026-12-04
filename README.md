# WebDev — Smart Scheduler

Customer portal plus an employee tool that schedules a week of mulch jobs across crews.

## Setup

```bash
npm install
cp .env.example .env        # fill in the Back4App keys
```

## Run

```bash
npm run dev                 # app at http://localhost:5173
```

The employee scheduler also needs the solver service running locally — see
[solver/README.md](solver/README.md).

## Seed demo data (Back4App)

Add `PARSE_MASTER_KEY` to `.env`, then:

```bash
node --env-file=.env scripts/seed.mjs              # next week
node --env-file=.env scripts/seed.mjs --week 2026-12-07
```

This creates the scheduling classes with employee-only permissions, the `Employee` role, a
dispatcher login (printed at the end), and a demo week: 4 crews × 5 days and 40 jobs.

## Test

```bash
npm test                    # schedule checker (Vitest) + customer lookup/registration (node --test)
cd solver && uv run pytest  # solver (pytest)
```

## Employee scheduler

- `/employee/login` — employees only (Parse role `Employee`)
- `/employee/jobs` — the week's jobs and crew availability; **Generate week schedule**
- `/employee/schedule` — week grid and per-day calendar; drag to move jobs, click to edit,
  **Save draft** / **Finalize**

Code map:

| Path | What |
|---|---|
| `src/Services/db/` | data provider interface + Parse implementation (plain objects out) |
| `src/Scheduling/` | browser-side rules: trailer loads, timelines, validation, draft edits, solver client |
| `solver/` | Python + OR-Tools CP-SAT solver service |
| `scripts/seed.mjs` | schema, permissions and demo data |

## Customer dashboard data

The customer portal uses the authenticated Parse user to call the
`findCustomerForCurrentUser` Cloud Code function in `cloud/main.js`. Deploy that
function to the same Back4App app before using the dashboard. It finds the
customer whose `Customer.user` pointer references the authenticated `_User`,
then reads that customer's service and appointments. Customer and appointment
queries run server-side with the Master Key, which must never be added to this
frontend.

The Cloud Code function only returns a customer record when exactly one match is
found. It reports no matches and duplicates without exposing customer records to
other users. Keep `Customer` class permissions private; do not enable public read
access to support this lookup. If the function is unavailable, the dashboard
shows the backend setup requirement. Each existing Customer record must have its
`user` pointer set to the correct `_User`; the lookup intentionally does not fall
back to email matching or modify customer records.

The schema represented by this app has `Customer.email`, `Customer.firstName`,
`Customer.lastName`, `Customer.preference`, and a `Customer.service` pointer to
`Service.name`. The `Appointment` class supports `customer`, `service`,
`scheduledDate`, `completedDate`, `status`, and `notes`. The dashboard uses
future appointments with status `Scheduled` for the next appointment and
completed appointments ordered by `completedDate` for service history.
Registration creates a Parse user only and does not create or update a
`Customer`. The Request a Service feature calls the authenticated
`createServiceRequest` Cloud Code function and creates only a `ServiceRequest`;
it does not create an `Appointment`.
