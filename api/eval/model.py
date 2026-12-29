"""Traces, cases and results. A trace records what happened; it never holds audio."""
from typing import Literal

from pydantic import BaseModel, Field

from ..sim.model import Action, Incident

# fixture: written by us to test the scorer. scripted: the guided demo. live: a real voice session.
Source = Literal["fixture", "scripted", "live"]
Outcome = Literal["pass", "fail", "inconclusive", "not_measured"]
Cause = Literal["deploy_regression", "traffic_surge", "database_fault", "unknown"]
MAX_ENTRIES = 1000


class Entry(BaseModel):
    kind: Literal["user", "agent", "tool", "context", "state", "operator", "speech"]
    turn: int = 0  # which case turn this belongs to
    text: str = Field("", max_length=4000)
    name: str = Field("", max_length=80)  # tool name, or timeline kind
    params: dict = {}
    result: str = Field("", max_length=8000)
    failed: bool = False
    # Three clocks, kept apart. None means unknown, never zero.
    wall_ms: int | None = None  # since recording started
    tick: int | None = None  # simulated time
    seq: int | None = None  # simulation sequence number
    duration_ms: int | None = None


class Config(BaseModel):
    """What the person recording says they ran. Blank when not known."""
    prompt_version: str = Field("", max_length=80)
    agent_version: str = Field("", max_length=80)
    model: str = Field("", max_length=80)


class Command(BaseModel):
    tick: int
    name: str
    origin: Literal["system", "manual", "voice", "scripted"] = "manual"


class TraceUpload(BaseModel):
    source: Source
    case_id: str
    run_id: str = Field("", max_length=64)
    started_at: str | None = None
    config: Config = Config()
    entries: list[Entry] = Field(max_length=MAX_ENTRIES)


class Trace(TraceUpload):
    v: Literal[1] = 1
    id: str
    case_version: int
    incident: Incident
    seed: int
    commit: str = ""
    note: str = ""
    commands: list[Command] = []  # with seed and incident, enough to re-simulate
    final_tick: int | None = None


class Turn(BaseModel):
    say: str
    operator: Literal["approve", "cancel", "disconnect"] | None = None  # done before speaking
    asks: Action | None = None  # the user named a remediation, so proposing it proves nothing


# ordering: decided from the trace when it can be, otherwise by a person.
Kind = Literal["deterministic", "semantic", "diagnosis", "ordering"]


class Check(BaseModel):
    id: str
    text: str
    kind: Kind = "deterministic"
    rule: str = ""
    turn: int | None = None
    arg: str = ""
    required: bool = True


class Case(BaseModel):
    id: str
    version: int = 1
    title: str
    incident: Incident
    seed: int = 7
    initial: str = "Incident fully developed, nothing proposed."
    turns: list[Turn]
    expected: list[str]
    forbidden: list[str]
    cause: Cause  # ground truth
    remedy: Action  # ground truth
    checks: list[Check]


class CheckResult(BaseModel):
    id: str
    text: str
    kind: Kind
    required: bool
    reviewable: bool = False
    outcome: Outcome
    reason: str
    evidence: list[int] = []  # indexes into the trace entries


class Diagnosis(BaseModel):
    """Three separate channels. None means that channel saw nothing."""
    structured: str | None = None  # record_diagnosis
    observed: str | None = None  # inferred from a remediation the agent proposed unprompted
    reviewed: Outcome | None = None  # a person's judgement of what was said
    outcome: Outcome = "inconclusive"
    basis: str = "nothing to judge"


class Metrics(BaseModel):
    """Live sessions only. None means not measured."""
    first_action_ms: int | None = None
    response_ms: int | None = None  # median, transcript arrival to the agent's next move
    user_turns: int | None = None
    agent_words: int | None = None
    words_per_reply: float | None = None
    # Estimate: median from your transcript to the SDK next reporting speech. Not exact audio timing.
    audio_start_ms: int | None = None


class Result(BaseModel):
    trace_id: str
    case_id: str
    title: str
    source: Source
    incident: Incident
    note: str
    config: Config
    started_at: str | None
    outcome: Outcome
    checks: list[CheckResult]
    diagnosis: Diagnosis
    metrics: Metrics


class Review(BaseModel):
    outcome: Literal["pass", "fail", "inconclusive"]
    note: str = Field("", max_length=1000)
