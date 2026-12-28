"""Event envelope and run state. Events are the only way state changes."""
from typing import Annotated, Literal, Union

from pydantic import BaseModel, Field

SCHEMA_VERSION = 1
HISTORY_LIMIT = 300  # metric samples kept in a snapshot
LOG_LIMIT = 200

ServiceName = Literal["api-gateway", "checkout", "payments", "database"]
Source = Literal["api-gateway", "checkout", "payments", "database", "operator", "simulator"]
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


class RunFields(BaseModel):
    """The scalar part of a run. A run.changed event carries all of it."""
    revision: int
    phase: Phase
    health: Health
    proposal_id: str | None
    version: str
    paused: bool


class Run(RunFields):
    id: str
    seq: int
    tick: int
    errors: int
    speed: float
    events: list[str]
    logs: list[LogLine]
    diff: str
    history: list[Sample]


class Envelope(BaseModel):
    v: Literal[1] = SCHEMA_VERSION
    run_id: str
    seq: int
    tick: int
    source: Source


class MetricsEvent(Envelope):
    type: Literal["metrics.sampled"] = "metrics.sampled"
    payload: Sample


class LogEvent(Envelope):
    type: Literal["log.appended"] = "log.appended"
    payload: LogLine


class TimelineEvent(Envelope):
    type: Literal["timeline.added"] = "timeline.added"
    payload: str


class RunEvent(Envelope):
    type: Literal["run.changed"] = "run.changed"
    payload: RunFields


Event = Annotated[Union[MetricsEvent, LogEvent, TimelineEvent, RunEvent], Field(discriminator="type")]
