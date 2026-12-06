# Mulch route solver

Local HTTP service that builds the weekly crew schedule with Google OR-Tools CP-SAT.
The React app sends it the week's jobs and crew days (`POST /solve`) and gets back each
crew-day's ordered stops (morning load, jobs, mid-day yard visits, final dump).

## Setup (once)

Uses [uv](https://docs.astral.sh/uv/) to manage Python 3.12 and dependencies:

```bash
curl -LsSf https://astral.sh/uv/install.sh | sh   # installs uv to ~/.local/bin
cd solver
uv sync                                            # creates solver/.venv
```

## Run

```bash
cd solver
uv run uvicorn app.main:app --reload --port 8000
```

The app expects it at `VITE_SOLVER_URL` (default `http://localhost:8000`).

## Test

```bash
cd solver
uv run pytest -q
```

## What the model enforces

Hard rules (a schedule that breaks them is never returned):

| Rule | How |
|---|---|
| Lead level ≥ job level, trailer big enough, debris ≤ one trailer, not before `earliestDate` | job/crew-day pairs that fail are never created |
| Customer blackouts, crew hours (early starts, half days) | start times on a 15-min grid; a slot is allowed only if the job finishes inside the lead's shift without touching a blackout. Job length = man-hours spread over the people actually present |
| One mulch color per trailer load, load ≤ trailer capacity | arcs between different-color jobs don't exist; running yards reset at each yard visit |
| Debris job is last on its load | the only arcs out of a debris job go to the yard (dump) or end the day |
| Jobs over 12 yd | flagged as deliveries; carry no trailer mulch |
| GM can't be double-booked | GM-start windows (+ travel buffer) can't overlap within a day |
| Non-shareable equipment | used by at most `quantity` crews per day |

Soft goals (weighted in `app/model.py`): schedule every job, little driving, few yard trips,
crew size close to the job's recommended team size, deliveries after noon.

Settings (`Settings` class in Back4App) tune timing: `loadMinutes`, `dumpMinutes`,
`avgSpeedMph`, `roadFactor`, `timeLimitSeconds`, etc. Travel time is straight-line distance ×
`roadFactor` at `avgSpeedMph`; swap `prep.travel_minutes` for a routing API later.
