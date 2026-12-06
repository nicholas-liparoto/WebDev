"""Local HTTP wrapper around the CP-SAT model.

Run:  uv run uvicorn app.main:app --reload --port 8000
"""

import os

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.concurrency import run_in_threadpool

from .model import solve
from .schemas import SolveRequest, SolveResponse

app = FastAPI(title="Mulch route solver", version="0.1.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=os.environ.get("SOLVER_CORS_ORIGINS", "http://localhost:5173,http://127.0.0.1:5173").split(","),
    allow_methods=["POST", "GET"],
    allow_headers=["Content-Type"],
)


@app.get("/health")
def health() -> dict:
    return {"ok": True}


@app.post("/solve", response_model=SolveResponse)
async def solve_week(request: SolveRequest) -> SolveResponse:
    # CP-SAT blocks for up to timeLimitSeconds; keep the event loop free
    return await run_in_threadpool(solve, request)
