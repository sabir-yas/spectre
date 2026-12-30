"""The curated synthetic examples, read only, safe to show anyone. This module must never import
`files`: recordings and reviews are not reachable from here."""
from fastapi import APIRouter, HTTPException

from . import fixtures
from .cases import BY_ID, CASES, at_version
from .model import Case
from .report import Detail, Overview, overview
from .score import score


def router() -> APIRouter:
    api = APIRouter(prefix="/evals")
    traces = {trace.id: trace for trace in fixtures.build()}
    results = {key: score(trace, BY_ID[trace.case_id], []) for key, trace in traces.items()}

    @api.get("/cases")
    def cases() -> list[Case]:
        return CASES

    @api.get("/results")
    def listing() -> Overview:
        return overview(list(results.values()), recording=False)

    @api.get("/results/{key}")
    def detail(key: str) -> Detail:
        trace = traces.get(key)
        if not trace:
            raise HTTPException(404, "Unknown result")
        return Detail(result=results[key], case=at_version(BY_ID[trace.case_id], trace.case_version),
                      trace=trace, reproduces=None, reviewable=False)

    return api
