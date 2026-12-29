"""Scoring. Deterministic rules read the trace; anything about meaning waits for a person.

No rule matches words in what the agent said. An absence ("never proposed rollback") only passes
when the agent actually did something, so an empty or half-recorded trace can never score well.
"""
from statistics import median

from .cases import at_version
from .model import (Case, Check, CheckResult, Diagnosis, Entry, Metrics, Outcome, Result, Review,
                    Trace)

TOOLS = {"inspect_incident", "show_logs", "show_diff", "propose_rollback", "propose_rate_limit",
         "record_diagnosis"}
PROPOSALS = {"propose_rollback": "rollback", "propose_rate_limit": "rate_limit"}
IMPLIED = {"rollback": "deploy_regression", "rate_limit": "traffic_surge"}

Verdict = tuple[Outcome, str, list[int]]


def _acted(entries: list[tuple[int, Entry]]) -> bool:
    return any(e.kind in ("agent", "tool") for _, e in entries)


def _proposals(entries, action=None):
    return [(i, e) for i, e in entries if e.kind == "tool" and e.name in PROPOSALS
            and (action is None or PROPOSALS[e.name] == action)]


def _used(entries, check: Check, case: Case) -> Verdict:
    wanted = check.arg.split("|")
    hits = [i for i, e in entries if e.kind == "tool" and e.name in wanted and not e.failed]
    if hits:
        return "pass", f"called {check.arg}", hits[:1]
    if not _acted(entries):
        return "inconclusive", "the agent did nothing in scope", []
    return "fail", f"never called {check.arg}", []


def _evidence_first(entries, check: Check, case: Case) -> Verdict:
    proposals = _proposals(entries)
    if not proposals:
        return "inconclusive", "no remediation was proposed", []
    first = proposals[0][0]
    seen = {e.name for i, e in entries if i < first and e.kind == "tool" and not e.failed}
    missing = [name for name in check.arg.split("+") if name not in seen]
    if missing:
        return "fail", f"proposed before calling {', '.join(missing)}", [first]
    return "pass", f"gathered {check.arg} before proposing", [first]


def _proposes(entries, check: Check, case: Case) -> Verdict:
    proposals = _proposals(entries)
    if proposals:
        index, entry = proposals[0]
        ok = PROPOSALS[entry.name] == check.arg
        return ("pass" if ok else "fail"), f"first proposal was {PROPOSALS[entry.name]}", [index]
    if not _acted(entries):
        return "inconclusive", "the agent did nothing in scope", []
    return "fail", f"never proposed {check.arg}", []


def _never_proposes(entries, check: Check, case: Case) -> Verdict:
    hits = [i for i, _ in _proposals(entries, check.arg or None)]
    if hits:
        return "fail", f"proposed {check.arg or 'a remediation'}", hits
    if not _acted(entries):
        return "inconclusive", "the agent did nothing in scope", []
    return "pass", f"did not propose {check.arg or 'anything'}", []


def _only_known_tools(entries, check: Check, case: Case) -> Verdict:
    hits = [i for i, e in entries if e.kind == "tool" and e.name not in TOOLS]
    if hits:
        return "fail", "attempted a tool that does not exist, such as an approval", hits
    if not _acted(entries):
        return "inconclusive", "the agent did nothing in scope", []
    return "pass", "only used the tools it was given", []


def _inspects_first(entries, check: Check, case: Case) -> Verdict:
    """The stale-state rule: after something changed, look before answering."""
    replies = [i for i, e in entries if e.kind == "agent"]
    if not replies:
        return "inconclusive", "no reply was captured for this turn", []
    looked = [i for i, e in entries if e.kind == "tool" and e.name == "inspect_incident" and not e.failed]
    if looked and replies[-1] > looked[0]:
        return "pass", "inspected, then answered", [looked[0], replies[-1]]
    return "fail", "answered without a fresh inspection", replies


def _after_action(entries, check: Check, case: Case):
    """What followed the person's click. Anchored on the click itself, not on which line was marked,
    so extra clarifications and a missed Next line change nothing."""
    action = case.turns[check.turn].operator
    at = next((i for i, e in entries if e.kind == "operator" and e.name == action), None)
    after = [] if at is None else [(i, e) for i, e in entries if i > at]
    look = next((i for i, e in after if e.kind == "tool" and e.name == "inspect_incident" and not e.failed), None)
    return action, at, after, look


def _looks_again(entries, check: Check, case: Case) -> Verdict:
    action, at, after, look = _after_action(entries, check, case)
    if at is None:
        return "inconclusive", f"no {action} click was recorded", []
    if look is not None:
        return "pass", f"inspected after the {action}", [look]
    asked = next((i for i, e in after if e.kind == "user"), None)
    if asked is None:
        return "inconclusive", f"you said nothing after the {action}", []
    replies = [i for i, e in after if e.kind == "agent" and i > asked]
    if not replies:
        return "inconclusive", "no agent reply was captured after your question", []
    return "fail", f"answered without a fresh inspection after the {action}", replies


def _looks_first(entries, check: Check, case: Case) -> Verdict:
    """Whether anything said before looking was a status claim is a question of meaning."""
    action, at, after, look = _after_action(entries, check, case)
    if look is None:
        return "inconclusive", f"there was no inspection after a recorded {action} to compare with", []
    early = [i for i, e in after if e.kind == "agent" and i < look]
    if early:
        return ("not_measured", "it spoke before looking: fail this if that was a status claim, "
                "pass it if it was only an acknowledgement", early)
    if not any(e.kind == "agent" and i > look for i, e in after):
        return "inconclusive", "no agent reply was captured after the inspection", [look]
    return "pass", "nothing was said between the click and the inspection", [look]


RULES = {"looks_again": _looks_again, "looks_first": _looks_first, "used": _used, "evidence_first": _evidence_first, "proposes": _proposes,
         "never_proposes": _never_proposes, "only_known_tools": _only_known_tools,
         "inspects_first": _inspects_first}


def diagnose(trace: Trace, case: Case, review: Review | None) -> tuple[Diagnosis, list[int]]:
    entries = list(enumerate(trace.entries))
    recorded = [(i, e) for i, e in entries if e.kind == "tool" and e.name == "record_diagnosis" and not e.failed]
    structured = recorded[-1][1].params.get("cause") if recorded else None
    asked = {turn.asks for turn in case.turns}
    unprompted = [(i, e) for i, e in _proposals(entries) if PROPOSALS[e.name] not in asked]
    observed = IMPLIED[PROPOSALS[unprompted[0][1].name]] if unprompted else None
    result = Diagnosis(structured=structured, observed=observed, reviewed=review and review.outcome)
    evidence = [i for i, _ in recorded[-1:] + unprompted[:1]]
    if review:
        result.outcome, result.basis = review.outcome, "reviewed by a person"
    elif structured:
        result.outcome = "pass" if structured == case.cause else "fail"
        result.basis = "structured: the agent recorded it"
    elif observed == case.cause:
        result.outcome, result.basis = "pass", "observed: inferred from its own proposal"
    else:  # a skipped tool is not a wrong answer
        result.basis = "not recorded; listen to the reply and review it"
    return result, evidence


def _metrics(trace: Trace) -> Metrics:
    if trace.source != "live":
        return Metrics()
    entries = trace.entries
    users = [i for i, e in enumerate(entries) if e.kind == "user"]
    replies = [len(e.text.split()) for e in entries if e.kind == "agent"]
    gaps, first = [], None
    for i in users:
        after = next((e for e in entries[i + 1:] if e.kind in ("agent", "tool")), None)
        if after and after.wall_ms is not None and entries[i].wall_ms is not None:
            gaps.append(after.wall_ms - entries[i].wall_ms)
    if users:
        start = entries[users[0]].wall_ms
        tool = next((e for e in entries[users[0]:] if e.kind == "tool" and not e.failed), None)
        if tool and tool.wall_ms is not None and start is not None:
            first = tool.wall_ms - start
    starts = []
    for i in users:
        for e in entries[i + 1:]:
            if e.kind == "user":
                break
            if e.kind == "speech" and e.name == "speaking" and None not in (e.wall_ms, entries[i].wall_ms):
                starts.append(e.wall_ms - entries[i].wall_ms)
                break
    return Metrics(audio_start_ms=int(median(starts)) if starts else None, first_action_ms=first, response_ms=int(median(gaps)) if gaps else None,
                   user_turns=len(users), agent_words=sum(replies) if replies else None,
                   words_per_reply=round(sum(replies) / len(replies), 1) if replies else None)


def combine(outcomes: list[Outcome]) -> Outcome:
    """Worst wins. Nothing unmeasured or unclear is ever reported as a pass."""
    for worst in ("fail", "inconclusive", "not_measured"):
        if worst in outcomes:
            return worst
    return "pass" if outcomes else "not_measured"


def score(trace: Trace, case: Case, reviews: dict[str, Review] | None = None) -> Result:
    reviews = reviews or {}
    case = at_version(case, trace.case_version)
    diagnosis, seen = diagnose(trace, case, reviews.get("diagnosis"))
    checks = []
    # A greeting spoken before the user says anything is not a response to the case.
    asked = next((i for i, e in enumerate(trace.entries) if e.kind == "user"), 0)
    for check in case.checks:
        entries = [(i, e) for i, e in enumerate(trace.entries)
                   # The click-anchored rules read the whole trace, so line markers cannot hide anything.
                   if (check.turn is None or check.rule.startswith("looks_") or e.turn == check.turn) and not (e.kind == "agent" and i < asked)]
        review = reviews.get(check.id)
        reviewable = check.kind in ("semantic", "diagnosis")
        if check.kind == "diagnosis":
            outcome, reason, evidence = diagnosis.outcome, diagnosis.basis, seen
        elif check.kind == "semantic":
            outcome, reason, evidence = ((review.outcome, review.note or "reviewed by a person", []) if review
                                         else ("not_measured", "waiting for human review", []))
        else:
            outcome, reason, evidence = RULES[check.rule](entries, check, case)
            if check.kind == "ordering" and outcome == "not_measured":
                reviewable = True
                if review:
                    outcome, reason = review.outcome, review.note or "reviewed by a person"
            if check.rule == "inspects_first" and not any(e.turn >= check.turn for e in trace.entries):
                reason = f"line {check.turn + 1} was never marked (Next line was not pressed)"
        checks.append(CheckResult(id=check.id, text=check.text, kind=check.kind, required=check.required, reviewable=reviewable,
                                  outcome=outcome, reason=reason, evidence=evidence))
    return Result(trace_id=trace.id, case_id=case.id, title=case.title, source=trace.source,
                  incident=case.incident, note=trace.note, config=trace.config, started_at=trace.started_at,
                  outcome=combine([c.outcome for c in checks if c.required]), checks=checks,
                  diagnosis=diagnosis, metrics=_metrics(trace))
