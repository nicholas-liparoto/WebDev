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

## Import a real week from Jobber

Jobs come from the Jobber quoting app's database (`../varsity/jobber/quoting_app`, read only); the
crew roster for the week is a JSON file. Both land in the git-ignored `data/` folder because they
hold customer names and addresses.

```bash
# 1. export the week's jobs + line items (uses the quoting app's venv and .env)
../varsity/jobber/quoting_app/backend/venv/bin/python scripts/jobber_export.py --week 2026-04-20
# 2. write data/crews-2026-04-20.json (leads with level + trailer size, each day's crews and hours)
# 3. geocode and load into Back4App (needs GOOGLE_MAPS_API_KEY in .env)
node --env-file=.env scripts/import-week.mjs --week 2026-04-20
```

How Jobber fields become scheduler fields (`scripts/lib/jobberMapping.mjs`):

| Scheduler | From Jobber |
|---|---|
| Man-hours | the job's `sum_expected_man_hours` |
| Mulch yards / color | mulch line quantity; color from the line, the quote form, or "N yards of black mulch" |
| Debris | 0.5 yd per man-hour of cleanout, trimming or removal lines |
| Team size | from mulch yards: ≤3 yd → 2, ≤6 → 3, ≤10 → 4, ≤15 → 5, more → 6 |
| Level, GM, equipment, blackouts | defaults (level 1, none); set them per job with **Edit** on the Jobs page |

Re-running the import refreshes man-hours, yards and addresses but keeps anything edited in the app.

To replay a real week as an upcoming one for a demo, copy its jobs (as edited in the app, reset to
unscheduled) and crew roster to another Monday. Re-running replaces the earlier copy:

```bash
node --env-file=.env scripts/copy-week.mjs --from 2026-04-20 --to 2026-12-14
```

To solve a week from the command line and print each crew-day and everyone's paid hours (uses the
app's own data layer as the dispatcher; saves nothing):

```bash
node --env-file=.env --import ./scripts/lib/parse-node-hook.mjs scripts/solve-week.mjs --week 2026-04-20
```

## Labor rules

| Rule | Setting (default) |
|---|---|
| Laborers are paid from leaving the shop until the crew is back | — |
| The lead clocks in earlier for shop prep (includes the morning load) | `leadShopMinutes` (45) |
| A lead's day, clock-in to clock-out, is at most | `maxDayMinutes` (600) |
| A lead's crew goes out at most | `maxDaysPerLead` (4) days a week |
| Hours past this are penalised | `weeklyTargetHours` (40) |
| Nobody may work more than | `weeklyMaxHours` (45) |

The solver minimises paid person-hours (plus driving and a cost per crew sent out), so it fills
days and leaves unneeded crew-days empty. It solves in two passes: first fit as much work as
possible, then keep that many jobs and minimise labor. Override a setting by adding the field to
the `Settings` row in Back4App.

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
| `scripts/jobber_export.py`, `scripts/import-week.mjs` | import a real week from Jobber |
| `scripts/solve-week.mjs` | solve a week from the command line and print paid hours |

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

The customer dashboard's Landscaping assistant calls the authenticated
`askCustomerAssistant` Cloud Code function. It uses `OPENAI_API_KEY` from the
Back4App server environment and returns a conversational text response. The
function does not query or modify Parse data. It answers company questions only
from the verified FAQ (`COMPANY_FAQ` in `cloud/main.js`) and the app notes next
to it; for anything else (prices, hours, contact details, a specific job) it
says it doesn't know and suggests contacting the team. Edit `COMPANY_FAQ` and
redeploy Cloud Code to change what it can answer.

Deploy the updated `cloud/main.js` through the same Back4App Cloud Code
deployment process used for the other functions. To test locally, ensure
`askCustomerAssistant` is deployed and `OPENAI_API_KEY` is configured in
Back4App, run `npm run dev`, sign in to the customer dashboard, open **Help**,
and ask a landscaping or customer-support question. Conversation history stays
in React state for the current page session; **New chat** clears it.
