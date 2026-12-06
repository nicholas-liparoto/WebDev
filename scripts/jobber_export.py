"""Export one week of jobs from the Jobber quoting app's Postgres (Supabase) to JSON.

    ../varsity/jobber/quoting_app/backend/venv/bin/python scripts/jobber_export.py --week 2026-04-20

Read-only: the transaction is opened READ ONLY, so nothing in the quoting app can change.
Writes data/jobber-<week>.json (raw job rows + their line items). data/ is git-ignored because it
holds customer names and addresses. scripts/import-week.mjs turns this file into scheduler Jobs.
"""

from __future__ import annotations

import argparse
import json
import os
from datetime import date, datetime
from decimal import Decimal
from pathlib import Path

import sqlalchemy as sa
from dotenv import load_dotenv

ROOT = Path(__file__).resolve().parent.parent
DEFAULT_BACKEND = ROOT.parent / "varsity" / "jobber" / "quoting_app" / "backend"

JOBS_SQL = """
    select id, jobber_job_id, client_id, client_name_snapshot, property_address_snapshot,
           property_zip_code, title, sum_expected_man_hours, expected_crew_size,
           scheduling_status, input_snapshot
    from jobs
    where week_of = :week
    order by client_name_snapshot
"""

LINES_SQL = """
    select job_id, category, name, description, quantity, unit, expected_man_hours, mulch_color,
           is_equipment_rental, order_index
    from job_line_items
    where job_id = any(:ids) and optional = false and is_cc_fee = false
    order by job_id, order_index
"""


def plain(value):
    """JSON-friendly copy of a DB value."""
    if isinstance(value, Decimal):
        return float(value)
    if isinstance(value, (date, datetime)):
        return value.isoformat()
    return str(value) if value is not None and not isinstance(value, (int, float, str, bool, dict, list)) else value


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--week", required=True, help="Monday of the week, YYYY-MM-DD (matches jobs.week_of)")
    parser.add_argument("--backend", default=str(DEFAULT_BACKEND), help="quoting_app/backend folder (for its .env)")
    args = parser.parse_args()

    backend = Path(args.backend)
    load_dotenv(backend / ".env")
    load_dotenv(backend / "app" / ".env")
    url = os.environ["DATABASE_URL"].replace("postgres://", "postgresql://", 1)
    engine = sa.create_engine(url, connect_args={"prepare_threshold": None})

    with engine.connect() as conn:
        conn.execute(sa.text("SET TRANSACTION READ ONLY"))
        jobs = [dict(r._mapping) for r in conn.execute(sa.text(JOBS_SQL), {"week": args.week})]
        ids = [j["id"] for j in jobs]
        lines = [dict(r._mapping) for r in conn.execute(sa.text(LINES_SQL), {"ids": ids})] if ids else []
        conn.rollback()

    by_job: dict[str, list] = {}
    for line in lines:
        by_job.setdefault(str(line.pop("job_id")), []).append({k: plain(v) for k, v in line.items()})
    out = [
        {**{k: plain(v) for k, v in job.items()}, "id": str(job["id"]), "lineItems": by_job.get(str(job["id"]), [])}
        for job in jobs
    ]

    path = ROOT / "data" / f"jobber-{args.week}.json"
    path.parent.mkdir(exist_ok=True)
    path.write_text(json.dumps({"week": args.week, "exportedAt": datetime.now().isoformat(), "jobs": out}, indent=2))
    total = sum(j["sum_expected_man_hours"] or 0 for j in out)
    print(f"{len(out)} jobs, {total:.1f} man-hours -> {path.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
