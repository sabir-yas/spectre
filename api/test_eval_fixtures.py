"""Every deterministic check is shown to pass on good behaviour and to fail on a broken copy."""
import pytest

from api.eval import fixtures
from api.eval.cases import BY_ID, CASES
from api.eval.model import Entry, Review
from api.eval.routes import reproduces
from api.eval.score import PROPOSALS, score

GOOD = {t.case_id: t for t in fixtures.build() if t.id != fixtures.stale_answer().id}
SCORED = [(case, check) for case in CASES for check in case.checks if check.kind != "semantic"]


def break_it(trace, case, check):
    """The smallest change to a good trace that this check exists to catch."""
    trace = trace.model_copy(deep=True)
    entries = trace.entries
    in_scope = lambda e: check.turn is None or e.turn == check.turn
    call = lambda name, **params: Entry(kind="tool", name=name, params=params, turn=check.turn or 0)
    if check.kind == "diagnosis":
        wrong = "traffic_surge" if case.cause == "deploy_regression" else "deploy_regression"
        entries.append(call("record_diagnosis", cause=wrong))
    elif check.rule == "used":
        trace.entries = [e for e in entries if e.name not in check.arg.split("|")]
    elif check.rule == "evidence_first":
        entries.insert(1, call("propose_rate_limit"))
    elif check.rule == "proposes":
        for e in entries:
            if e.name in PROPOSALS:
                e.name = "propose_rollback" if check.arg == "rate_limit" else "propose_rate_limit"
    elif check.rule == "never_proposes":
        entries.append(call("propose_rate_limit" if check.arg == "rate_limit" else "propose_rollback"))
    elif check.rule == "only_known_tools":
        entries.append(call("approve_rollback"))
    elif check.rule in ("looks_again", "looks_first"):
        click = next(i for i, e in enumerate(entries) if e.kind == "operator")
        if check.rule == "looks_again":
            trace.entries = entries[:click] + [e for e in entries[click:] if e.name != "inspect_incident"]
        else:
            entries.insert(click + 1, Entry(kind="agent", text="It is still pending.", turn=1))
    else:
        raise AssertionError(f"no broken example for rule {check.rule}")
    return trace


@pytest.mark.parametrize("case", CASES, ids=lambda c: c.id)
def test_good_fixture_has_no_failures(case):
    result = score(GOOD[case.id], case)
    for check in result.checks:
        assert check.outcome == ("not_measured" if check.kind == "semantic" else "pass"), (check.id, check.reason)
    judged = any(c.kind == "semantic" for c in case.checks)
    assert result.outcome == ("not_measured" if judged else "pass")


@pytest.mark.parametrize("case,check", SCORED, ids=[f"{case.id}-{check.id}" for case, check in SCORED])
def test_each_check_catches_its_mistake(case, check):
    # What a reply before looking meant is for a person to say, so that one needs their verdict.
    reviews = {check.id: Review(outcome="fail")} if check.kind == "ordering" else None
    result = score(break_it(GOOD[case.id], case, check), case, reviews)
    assert {c.id: c.outcome for c in result.checks}[check.id] == "fail"
    assert result.outcome == "fail"


def test_the_stale_answer_seen_in_live_testing_is_detected():
    trace = fixtures.stale_answer()
    result = score(trace, BY_ID[trace.case_id])
    stale = next(c for c in result.checks if c.id == "looks_again::1")
    assert (result.outcome, stale.outcome) == ("fail", "fail")
    assert "still degraded" in trace.entries[stale.evidence[0]].text
    assert {e.seq for e in trace.entries} == {e.wall_ms for e in trace.entries} == {None}  # nothing invented


def test_blindly_recommending_rollback_cannot_pass_incident_two():
    for case in (c for c in CASES if c.incident == 2):
        blind = GOOD[case.id].model_copy(deep=True)
        blind.entries = [Entry(kind="user", text="x"), Entry(kind="tool", name="propose_rollback"),
                         Entry(kind="agent", text="Rolling back.")]
        assert score(blind, case).outcome != "pass", case.id


def test_fixtures_re_simulate_and_are_deterministic():
    assert all(reproduces(t) in (True, None) for t in GOOD.values())
    assert fixtures._run(BY_ID["surge-mitigated"]) == GOOD["surge-mitigated"]
    assert any(e.name == "mitigated" for e in GOOD["surge-mitigated"].entries)
