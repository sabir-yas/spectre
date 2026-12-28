"""Event envelope and run state. Events are the only way state changes."""
from typing import Annotated, Literal, Union

from pydantic import BaseModel, Field

SCHEMA_VERSION = 1
HISTORY_LIMIT = 300  # metric samples kept in a snapshot
LOG_LIMIT = 200

ServiceName = Literal["api-gateway", "checkout", "payments", "database"]
Source = Literal["api-gateway", "checkout", "payments", "database", "operator", "simulator"]
# Who asked. Claimed by the client, so it is a record, not proof; see docs/decisions.md.
Origin = Literal["system", "manual", "voice", "scripted"]
Phase = Literal["degraded", "pending", "recovering", "recovered"]
Health = Literal["healthy", "degraded", "critical", "recovering", "recovered"]


class ServiceMetrics(BaseModel):
    rps: float
    error_pct: float
    p95_ms: float
    status: Literal["healthy", "degraded", "critical"]


class Sample(BaseModel):
    tick: int
    pool_size: int
    pool_in_use: float
    pool_waiting: float
    services: dict[ServiceName, ServiceMetrics]


class LogLine(BaseModel):
    tick: int
    service: ServiceName
    level: Literal["info", "warn", "error"]
    message: str


class TimelineEntry(BaseModel):
    tick: int
    kind: Literal["deploy", "alert", "request", "approve", "cancel", "recovered"]
    origin: Origin
    text: str


class Reading(BaseModel):
    error_pct: float
    p95_ms: float
    pool_size: int


class Report(BaseModel):
    """Set once, at recovery. Metric history rolls off, so this cannot be derived later."""
    before: Reading
    worst: Reading
    failed_requests: int
    recovered_tick: int


class RunFields(BaseModel):
    """The scalar part of a run. A run.changed event carries all of it."""
    revision: int
    phase: Phase
    health: Health
    proposal_id: str | None
    version: str
    paused: bool
    report: Report | None = None


class Run(RunFields):
    id: str
    seq: int
    tick: int
    errors: int
    speed: float
    events: list[TimelineEntry]
    logs: list[LogLine]
    diff: str
    history: list[Sample]


class Envelope(BaseModel):
    v: Literal[1] = SCHEMA_VERSION
    run_id: str
    seq: int
    tick: int
    source: Source
    origin: Origin = "system"


class MetricsEvent(Envelope):
    type: Literal["metrics.sampled"] = "metrics.sampled"
    payload: Sample


class LogEvent(Envelope):
    type: Literal["log.appended"] = "log.appended"
    payload: LogLine


class TimelineEvent(Envelope):
    type: Literal["timeline.added"] = "timeline.added"
    payload: TimelineEntry


class RunEvent(Envelope):
    type: Literal["run.changed"] = "run.changed"
    payload: RunFields


Event = Annotated[Union[MetricsEvent, LogEvent, TimelineEvent, RunEvent], Field(discriminator="type")]
