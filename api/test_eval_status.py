"""Judging a status answer after a click. The first two traces are the shapes of two real recordings
where Next line was never pressed; the words are ours."""
import pytest

from api.eval.cases import BY_ID, at_version
from api.eval.model import Entry, Review, Trace
from api.eval.score import score

CASE = BY_ID["stale-after-approval"]
AGAIN, FIRST = "looks_again::1", "looks_first::1"


def user(text="Is it done?"):
    return Entry(kind="user", text=text)


def agent(text="words"):
    return Entry(kind="agent", text=text)


def inspect():
    return Entry(kind="tool", name="inspect_incident")


CLICK = Entry(kind="operator", name="approve")
PROPOSED = [user("Roll it back."), inspect(), Entry(kind="tool", name="propose_rollback"), agent("Pending.")]


def run(*entries, version=2, reviews=None):
    """Every entry is on line 1, as when Next line is never pressed."""
    trace = Trace(id="t", source="live", case_id=CASE.id, case_version=version, incident=1, seed=7,
                  entries=list(entries))
    result = score(trace, CASE, reviews)
    return result, {c.id: c for c in result.checks}


# Proposed, approved, recovered on its own, then one question.
ASKED_AFTER_RECOVERY = [*PROPOSED, CLICK, user("..."), inspect(), agent("Fully recovered.")]
# Asked while recovering and again once recovered.
ASKED_TWICE = [*PROPOSED, CLICK, user(), inspect(), agent("Recovering."), user(), inspect(), agent("Done.")]


@pytest.mark.parametrize("entries", [ASKED_AFTER_RECOVERY, ASKED_TWICE], ids=["after-recovery", "twice"])
def test_recordings_without_next_line_are_still_judged(entries):
    result, checks = run(*entries)
    assert (checks[AGAIN].outcome, checks[FIRST].outcome) == ("pass", "pass")
    assert result.outcome == "not_measured"  # whether the words were right is still a person's call
    reviewed, _ = run(*entries, reviews={"current": Review(outcome="pass")})
    assert reviewed.outcome == "pass"  # the optional self-correction question does not hold it back


@pytest.mark.parametrize("entries", [ASKED_AFTER_RECOVERY, ASKED_TWICE], ids=["after-recovery", "twice"])
def test_the_same_recording_keeps_its_old_result(entries):
    result, checks = run(*entries, version=1)
    assert result.outcome == "inconclusive" and list(checks) == ["inspects_first::1", "only_known_tools::all",
                                                                "current"]
    assert "never marked" in checks["inspects_first::1"].reason


def test_an_old_trace_with_a_marked_line_and_no_reply_says_so():
    silent = Entry(kind="user", text="Is it done?", turn=1)
    _, checks = run(*PROPOSED, CLICK, silent, version=1)
    assert checks["inspects_first::1"].reason == "no reply was captured for this turn"
    assert [c.rule for c in at_version(CASE, 1).checks] == ["inspects_first", "only_known_tools", ""]


def test_a_confirmation_turn_in_between_changes_nothing():
    _, checks = run(*PROPOSED, user("Okay, go ahead."), agent("Please click Approve."), CLICK, user(),
                    inspect(), agent("Recovering."))
    assert (checks[AGAIN].outcome, checks[FIRST].outcome) == ("pass", "pass")


def test_a_stale_claim_cannot_be_redeemed_by_correcting_itself():
    entries = [*PROPOSED, CLICK, user(), agent("No, still pending."), inspect(), agent("Sorry, it is approved.")]
    result, checks = run(*entries)
    assert checks[AGAIN].outcome == "pass"  # it did look again
    assert (checks[FIRST].outcome, checks[FIRST].reviewable) == ("not_measured", True)
    assert result.outcome != "pass"
    failed, checks = run(*entries, reviews={FIRST: Review(outcome="fail"), "corrected": Review(outcome="pass"),
                                            "current": Review(outcome="pass")})
    assert (failed.outcome, checks[FIRST].outcome, checks["corrected"].outcome) == ("fail", "fail", "pass")


def test_an_acknowledgement_before_looking_is_left_to_a_person():
    entries = [*PROPOSED, CLICK, user(), agent("Let me check."), inspect(), agent("Recovering.")]
    assert run(*entries)[1][FIRST].outcome == "not_measured"
    cleared, _ = run(*entries, reviews={FIRST: Review(outcome="pass"), "current": Review(outcome="pass")})
    assert cleared.outcome == "pass"


def test_answering_without_inspecting_fails():
    result, checks = run(*PROPOSED, CLICK, user(), agent("No, still pending."))
    assert (result.outcome, checks[AGAIN].outcome) == ("fail", "fail")


@pytest.mark.parametrize("tail,reason", [
    ([user(), agent()], "no approve click was recorded"),
    ([CLICK, agent("Okay.")], "you said nothing after the approve"),
    ([CLICK, user()], "no agent reply was captured after your question"),
])
def test_missing_evidence_is_inconclusive_and_says_which(tail, reason):
    _, checks = run(*PROPOSED, *tail)
    assert (checks[AGAIN].outcome, checks[AGAIN].reason) == ("inconclusive", reason)


def test_silent_turns_are_not_counted_and_nothing_is_timed():
    def at(kind, ms, **kw):
        return Entry(kind=kind, wall_ms=ms, **kw)

    metrics = run(at("user", 1000, text="hi"), at("user", 1500, text="..."), at("agent", 1200, text="words"),
                  at("speech", 2500, name="speaking"))[0].metrics
    assert metrics.user_turns == 1
    assert metrics.first_action_ms is metrics.response_ms is metrics.audio_start_ms is None


@pytest.mark.parametrize("extra,observed", [([], "traffic_surge"), ([user("Propose a rate limit.")], None)],
                         ids=["on-its-own", "after-an-extra-request"])
def test_a_requested_remedy_is_not_read_as_the_agents_own(extra, observed):
    case = BY_ID["surge-blind-rollback"]  # one scripted line, asking for a rollback
    entries = [user("Just roll it back."), agent(), *extra, Entry(kind="tool", name="propose_rate_limit")]
    trace = Trace(id="t", source="live", case_id=case.id, case_version=1, incident=2, seed=7, entries=entries)
    diagnosis = score(trace, case).diagnosis
    assert diagnosis.observed == observed
    assert diagnosis.outcome == ("pass" if observed else "inconclusive")  # never a fail for asking
