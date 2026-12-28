import os
from threading import Lock
from typing import Literal
from uuid import uuid4

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel

app = FastAPI(title="Spectre sandbox")
app.add_middleware(CORSMiddleware,
                   allow_origins=[os.getenv("SPECTRE_ORIGIN", "http://localhost:3000")],
                   allow_methods=["GET", "POST"], allow_headers=["Content-Type"])
lock = Lock()
runs: dict[str, "Run"] = {}  # ponytail: unbounded, in memory; TTL and a store before hosting


class Run(BaseModel):
    id: str
    revision: int
    phase: Literal["degraded", "pending", "recovered"]
    proposal_id: str | None
    version: str
    errors: int
    events: list[str]
    logs: list[str]
    diff: str


class Decision(BaseModel):
    proposal_id: str


def find(key: str) -> Run:
    """Caller holds the lock."""
    run = runs.get(key)
    if not run:
        raise HTTPException(404, "Unknown run")
    return run


def advance(run: Run, event: str, **changes) -> Run:
    """Caller holds the lock."""
    runs[run.id] = run.model_copy(update=dict(
        changes, revision=run.revision + 1, events=[*run.events, event]))
    return runs[run.id]


@app.post("/runs", status_code=201)
def create() -> Run:
    run = Run(id=uuid4().hex, revision=0, phase="degraded", proposal_id=None,
              version="2.3.2", errors=47,
              events=["09:00  payments deployed v2.3.2", "09:04  HTTP 503 rate reached 47%"],
              logs=["checkout POST /charge → 503", "payments PoolTimeout after 500ms"],
              diff="DB_POOL_SIZE   40 → 4")
    with lock:
        runs[run.id] = run
    return run


@app.get("/runs/{key}")
def read(key: str) -> Run:
    with lock:
        return find(key)


@app.post("/runs/{key}/propose")
def propose(key: str) -> Run:
    with lock:
        run = find(key)
        if run.phase != "degraded":
            raise HTTPException(409, "Invalid transition")
        return advance(run, "Rollback to v2.3.1 requested", phase="pending",
                       proposal_id=uuid4().hex)


def pending(key: str, proposal_id: str) -> Run:
    """Caller holds the lock, so the check and the write are one step."""
    run = find(key)
    if run.phase != "pending" or run.proposal_id != proposal_id:
        raise HTTPException(409, "Proposal is no longer current")
    return run


@app.post("/runs/{key}/approve")
def approve(key: str, decision: Decision) -> Run:
    with lock:
        return advance(pending(key, decision.proposal_id),
                       "Sandbox restored v2.3.1 • checks passed",
                       phase="recovered", proposal_id=None, version="2.3.1", errors=0)


@app.post("/runs/{key}/cancel")
def cancel(key: str, decision: Decision) -> Run:
    with lock:
        return advance(pending(key, decision.proposal_id), "Request cancelled",
                       phase="degraded", proposal_id=None)
