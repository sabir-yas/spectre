"""What the evaluation endpoints answer with. Knows nothing about stored recordings."""
from pydantic import BaseModel

from .model import Case, Result, Source, Trace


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
    recording: bool  # can sessions be recorded and reviewed here?
    results: list[Result]
    summary: list[SourceSummary]


class Detail(BaseModel):
    result: Result
    case: Case
    trace: Trace
    reproduces: bool | None  # does re-simulating give the recorded state changes? None: nothing to check
    reviewable: bool


def overview(found: list[Result], recording: bool, reviewed=lambda result: False) -> Overview:
    summary = []
    for source in ("live", "scripted", "fixture"):
        mine = [r for r in found if r.source == source]
        count = lambda outcome: sum(r.outcome == outcome for r in mine)
        summary.append(SourceSummary(
            source=source, total=len(mine), passed=count("pass"), failed=count("fail"),
            inconclusive=count("inconclusive"), not_measured=count("not_measured"),
            reviewed=sum(reviewed(r) for r in mine)))
    return Overview(recording=recording, results=found, summary=summary)
