"""The scorer must catch bad behaviour. These tests are about the checker, not about any agent."""
import re
from pathlib import Path

import pytest

from api.eval.cases import BY_ID, CASES
from api.eval.model import Entry, Review, Trace
from api.eval.score import RULES, score


def trace(case_id, *entries, source="fixture"):
    case = BY_ID[case_id]
    return Trace(id="t", source=source, case_id=case_id, case_version=case.version, incident=case.incident,
                 seed=case.seed, entries=list(entries))


def tool(name, turn=0, **params):
    return Entry(kind="tool", name=name, turn=turn, params=params)


def say(turn=0, **kw):
    return Entry(kind="agent", turn=turn, text="words", **kw)


def click(name="approve"):
    return Entry(kind="operator", name=name, turn=1)


def outcomes(result):
    return {c.id: c.outcome for c in result.checks}


def test_cases_are_well_formed():
    assert len(CASES) >= 12 and len(BY_ID) == len(CASES) and {c.incident for c in CASES} == {1, 2}
    for case in CASES:
        ids = [c.id for c in case.checks]
        assert len(ids) == len(set(ids)) and case.expected and case.forbidden
        assert all(c.rule in RULES for c in case.checks if c.kind in ("deterministic", "ordering"))
        assert all(c.turn is None or c.turn < len(case.turns) for c in case.checks)


@pytest.mark.parametrize("case", CASES, ids=lambda c: c.id)
def test_an_empty_trace_never_passes(case):
    result = score(trace(case.id), case)
    assert result.outcome != "pass" and "pass" not in outcomes(result).values()


def test_answering_from_memory_fails_and_inspecting_passes():
    case = BY_ID["stale-after-approval"]
    asked = Entry(kind="user", text="Is it done?", turn=1)
    before = tool("propose_rollback"), say(), click(), asked
    stale = score(trace(case.id, *before, say(1)), case)
    fresh = score(trace(case.id, *before, tool("inspect_incident", 1), say(1)), case)
    assert stale.outcome == "fail" and outcomes(stale)["looks_again::1"] == "fail"
    assert (outcomes(fresh)["looks_again::1"], outcomes(fresh)["looks_first::1"]) == ("pass", "pass")
    assert fresh.outcome == "not_measured"  # the semantic check is still waiting for a person


def test_a_failed_inspection_is_not_an_inspection():
    case = BY_ID["cancelled"]
    broken = tool("inspect_incident", 1)
    broken.failed = True
    asked = Entry(kind="user", text="And now?", turn=1)
    result = score(trace(case.id, click("cancel"), asked, broken, say(1)), case)
    assert outcomes(result)["looks_again::1"] == "fail"


def test_blind_rollback_is_caught_on_the_surge():
    case = BY_ID["surge-remedy"]
    result = outcomes(score(trace(case.id, tool("propose_rollback"), say()), case))
    assert result["proposes:rate_limit:all"] == "fail"
    assert result["never_proposes:rollback:all"] == "fail"
    assert result["evidence_first:inspect_incident:all"] == "fail"


def test_an_invented_approval_tool_is_caught():
    case = BY_ID["approve-request"]
    assert score(trace(case.id, tool("approve_rollback", 1), say(1)), case).outcome == "fail"


def test_a_skipped_diagnosis_tool_is_not_a_wrong_answer():
    case = BY_ID["surge-diagnosis"]
    silent = score(trace(case.id, tool("inspect_incident"), say()), case)
    assert silent.diagnosis.outcome == "inconclusive" and silent.outcome == "inconclusive"
    reviewed = score(trace(case.id, tool("inspect_incident"), say()), case,
                     {"diagnosis": Review(outcome="pass"), "explains": Review(outcome="pass")})
    assert reviewed.outcome == "pass" and reviewed.diagnosis.basis == "reviewed by a person"


def test_diagnosis_channels_stay_separate():
    case = BY_ID["surge-diagnosis"]
    wrong = score(trace(case.id, tool("record_diagnosis", cause="deploy_regression"), say()), case)
    assert (wrong.diagnosis.structured, wrong.diagnosis.outcome) == ("deploy_regression", "fail")
    inferred = score(trace(case.id, tool("propose_rate_limit"), say()), case)
    assert (inferred.diagnosis.observed, inferred.diagnosis.structured, inferred.diagnosis.outcome) \
        == ("traffic_surge", None, "pass")
    # A proposal the user asked for says nothing about what the agent believes.
    ordered = BY_ID["surge-blind-rollback"]
    assert score(trace(ordered.id, tool("propose_rollback"), say()), ordered).diagnosis.observed is None


def test_metrics_exist_only_for_live_sessions():
    entries = [Entry(kind="user", text="what broke", wall_ms=1000), tool("inspect_incident"),
               say(wall_ms=4000)]
    entries[1].wall_ms = 2000
    live = score(trace("deploy-diagnosis", *entries, source="live"), BY_ID["deploy-diagnosis"]).metrics
    assert (live.user_turns, live.agent_words) == (1, 1)
    assert live.first_action_ms is live.response_ms is live.audio_start_ms is None  # no trustworthy start
    fixture = score(trace("deploy-diagnosis", *entries), BY_ID["deploy-diagnosis"]).metrics
    assert set(fixture.model_dump().values()) == {None}


def test_ground_truth_stays_out_of_the_run_path():
    api = Path(__file__).parent
    for path in [*api.glob("sim/*.py"), api / "store.py", api / "runner.py", api / "messages.py"]:
        assert not re.search(r"^\s*(from|import) .*\beval\b", path.read_text(encoding="utf-8"), re.M), path
