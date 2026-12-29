"""Evaluation endpoints, mounted only when SPECTRE_EVAL=1. Local use: there is no authentication.
The agent has no tool that reads these; they carry the ground truth for the person reviewing."""
import subprocess
from pathlib import Path
from uuid import uuid4

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel

from ..sim.engine import Refused
from ..sim.run import Simulation
from ..store import Store, UnknownRun
from . import files, fixtures
from .cases import BY_ID, CASES, at_version
from .model import Case, Command, Result, Review, Source, Trace, TraceUpload
from .score import score


class SourceSummary(BaseModel):
    """Counts for one source. Sources are never added together."""
    source: Source
    total: int
    passed: int
    failed: int
    inconclusive: int
    not_measured: int
    reviewed: int  # results a person has judged at least one part of


class Overview(BaseModel):
    results: list[Result]
    summary: list[SourceSummary]


class Detail(BaseModel):
    result: Result
    case: Case
    trace: Trace
    reproduces: bool | None  # does re-simulating give the recorded state changes? None: nothing to check
    reviewable: bool


def reproduces(trace: Trace) -> bool | None:
    """Re-run the simulation from its commands. No tool is called and nothing is written."""
    recorded = {(e.tick, e.name) for e in trace.entries if e.kind == "state"}
    if not recorded or trace.final_tick is None:
        return None
    run, proposal = Simulation("replay", trace.seed, 1, trace.incident), ""
    try:
        for number, command in enumerate(trace.commands):
            run.advance(command.tick - run.sim.tick)
            if command.name.startswith("propose"):
                proposal = f"p{number}"
            run.command(command.name, proposal, command.origin)
        run.advance(trace.final_tick - run.sim.tick)
    except Refused:
        return False
    return recorded <= {(e.tick, e.kind) for e in run.state.events}


def commit() -> str:
    try:
        return subprocess.run(["git", "rev-parse", "--short", "HEAD"], cwd=Path(__file__).parent,
                              capture_output=True, text=True, timeout=5).stdout.strip()
    except (OSError, subprocess.SubprocessError):
        return ""


def _result(trace: Trace) -> Result:
    return score(trace, BY_ID[trace.case_id], files.reviews(trace.id))


def _stored() -> list[Trace]:
    return [t for t in files.traces() if t.case_id in BY_ID]


def router(store: Store) -> APIRouter:
    api = APIRouter(prefix="/evals")

    def find(key: str) -> tuple[Trace, bool]:
        stored = files.load(key)
        if stored and stored.case_id in BY_ID:
            return stored, True
        for trace in fixtures.build():
            if trace.id == key:
                return trace, False
        raise HTTPException(404, "Unknown result")

    @api.get("/cases")
    def cases() -> list[Case]:
        return CASES

    @api.get("/results")
    def results() -> Overview:
        found = [_result(t) for t in [*_stored(), *fixtures.build()]]
        summary = []
        for source in ("live", "scripted", "fixture"):
            mine = [r for r in found if r.source == source]
            count = lambda outcome: sum(r.outcome == outcome for r in mine)
            summary.append(SourceSummary(
                source=source, total=len(mine), passed=count("pass"), failed=count("fail"),
                inconclusive=count("inconclusive"), not_measured=count("not_measured"),
                reviewed=sum(bool(files.reviews(r.trace_id)) for r in mine)))
        return Overview(results=found, summary=summary)

    @api.get("/results/{key}")
    def detail(key: str) -> Detail:
        trace, stored = find(key)
        return Detail(result=_result(trace), case=at_version(BY_ID[trace.case_id], trace.case_version), trace=trace,
                      reproduces=reproduces(trace), reviewable=stored)

    @api.post("/traces", status_code=201)
    def upload(new: TraceUpload) -> Result:
        case = BY_ID.get(new.case_id)
        if not case:
            raise HTTPException(422, "Unknown case")
        trace = Trace(**new.model_dump(), id=uuid4().hex, case_version=case.version,
                      incident=case.incident, seed=store.seed, commit=commit())
        try:
            incident, commands, tick = store.history(new.run_id)
            if incident != case.incident:
                raise HTTPException(422, "The run is a different incident from the case")
            trace.commands = [Command(tick=c.tick, name=c.name, origin=c.origin) for c in commands]
            trace.final_tick = tick
        except UnknownRun:
            pass  # the API restarted: the recording is kept, without state replay
        try:
            return _result(files.save(trace))
        except files.TooLarge:
            raise HTTPException(413, "Trace is too large")

    @api.put("/traces/{key}/review/{check}")
    def judge(key: str, check: str, value: Review) -> Result:
        trace = files.load(key)
        if not trace or trace.case_id not in BY_ID:
            raise HTTPException(404, "Only recorded sessions can be reviewed")
        allowed = {c.id for c in _result(trace).checks if c.reviewable}
        if check not in allowed:
            raise HTTPException(422, "That check is scored from the trace, not by review")
        files.review(key, check, value)
        return _result(trace)

    return api
