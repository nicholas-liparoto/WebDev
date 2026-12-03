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
npm test                    # schedule checker (Vitest)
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
