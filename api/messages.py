"""What the server sends a client. `sent_at` is wall-clock ms for latency measurement only."""
from time import time
from typing import Annotated, Literal, Union

from pydantic import BaseModel, Field

from .sim.model import Event, Run


class Message(BaseModel):
    sent_at: float = Field(default_factory=lambda: time() * 1000)


class SnapshotMessage(Message):
    kind: Literal["snapshot"] = "snapshot"
    run: Run


class EventsMessage(Message):
    kind: Literal["events"] = "events"
    events: list[Event]


class HeartbeatMessage(Message):
    kind: Literal["heartbeat"] = "heartbeat"
    run_id: str
    seq: int


StreamMessage = Annotated[Union[SnapshotMessage, EventsMessage, HeartbeatMessage],
                          Field(discriminator="kind")]
