"""HTTP and WebSocket transport. State lives in the store; rules live in the engine."""
import asyncio
import os
from contextlib import asynccontextmanager

from typing import Literal

from fastapi import FastAPI, HTTPException, Request, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from pydantic import BaseModel

from .messages import HeartbeatMessage, StreamMessage
from .runner import run_clock
from .sim.engine import Refused
from .sim.model import Action, Incident, Run
from .store import Store, UnknownRun

# Comma separated. spectre.localhost is there because the ElevenLabs allowlist rejects bare localhost.
ORIGINS = os.getenv("SPECTRE_ORIGIN", "http://localhost:3000,http://spectre.localhost:3000").split(",")
SPEED = float(os.getenv("SPECTRE_SPEED", "5"))
MANUAL_CLOCK = os.getenv("SPECTRE_MANUAL_CLOCK") == "1"  # tests only
POLL_S = 0.02
HEARTBEAT_S = 3.0

if not 0 < SPEED <= 100:
    raise ValueError("SPECTRE_SPEED must be between 0 and 100")

store = Store(speed=SPEED)


@asynccontextmanager
async def lifespan(_: FastAPI):
    clock = None if MANUAL_CLOCK else asyncio.create_task(run_clock(store))
    yield
    if clock:
        clock.cancel()


app = FastAPI(title="Spectre sandbox", lifespan=lifespan)
app.add_middleware(CORSMiddleware, allow_origins=ORIGINS,
                   allow_methods=["GET", "POST", "PUT"], allow_headers=["Content-Type"])


if os.getenv("SPECTRE_EVAL") == "1":  # local only: transcripts, ground truth, no authentication
    from .eval.routes import router as evals
    app.include_router(evals(store))


@app.exception_handler(UnknownRun)
def unknown_run(_: Request, __: UnknownRun):
    return JSONResponse({"detail": "Unknown run"}, status_code=404)


@app.exception_handler(Refused)
def refused(_: Request, error: Refused):
    return JSONResponse({"detail": str(error)}, status_code=409)


class Actor(BaseModel):
    origin: Literal["manual", "voice", "scripted"] = "manual"


class Proposal(Actor):
    action: Action = "rollback"


class NewRun(BaseModel):
    incident: Incident = 1


class Decision(Actor):
    proposal_id: str


@app.post("/runs", status_code=201)
def create(new: NewRun | None = None) -> Run:
    return store.create(new.incident if new else 1)


@app.get("/runs/{key}")
def read(key: str) -> Run:
    return store.snapshot(key)


@app.post("/runs/{key}/propose")
def propose(key: str, proposal: Proposal | None = None) -> Run:
    proposal = proposal or Proposal()
    name = "propose" if proposal.action == "rollback" else "propose_limit"
    return store.command(key, name, origin=proposal.origin)


@app.post("/runs/{key}/approve")
def approve(key: str, decision: Decision) -> Run:
    return store.command(key, "approve", decision.proposal_id, decision.origin)


@app.post("/runs/{key}/cancel")
def cancel(key: str, decision: Decision) -> Run:
    return store.command(key, "cancel", decision.proposal_id, decision.origin)


@app.post("/runs/{key}/pause")
def pause(key: str) -> Run:
    return store.command(key, "pause")


@app.post("/runs/{key}/resume")
def resume(key: str) -> Run:
    return store.command(key, "resume")


@app.get("/runs/{key}/events")
def events(key: str, after: int = -1) -> StreamMessage:
    """One-off version of the stream."""
    return store.since(key, after) or HeartbeatMessage(run_id=key, seq=after)


if MANUAL_CLOCK:
    @app.post("/runs/{key}/advance")
    def advance(key: str, ticks: int = 1) -> Run:
        if not 0 < ticks <= 1000:
            raise HTTPException(422, "ticks must be 1-1000")
        return store.advance(key, ticks)


@app.websocket("/runs/{key}/stream")
async def stream(socket: WebSocket, key: str, after: int = -1):
    """Read-only. Commands go over HTTP. Closes 4404 if the run does not exist."""
    if socket.headers.get("origin") not in ORIGINS:  # CORS does not cover WebSockets
        await socket.close(1008)
        return
    await socket.accept()
    loop = asyncio.get_running_loop()
    incoming = asyncio.ensure_future(socket.receive())
    sent, quiet_since = after, loop.time() - HEARTBEAT_S  # greet at once
    try:
        while not incoming.done():
            # ponytail: polls every 20 ms per socket; push through queues if sockets reach hundreds
            message = store.since(key, sent)
            if message:
                sent = message.run.seq if message.kind == "snapshot" else message.events[-1].seq
            elif loop.time() - quiet_since >= HEARTBEAT_S:
                message = HeartbeatMessage(run_id=key, seq=sent)
            if message:
                await socket.send_text(message.model_dump_json())
                quiet_since = loop.time()
            await asyncio.wait({incoming}, timeout=POLL_S)
        if incoming.result()["type"] != "websocket.disconnect":
            await socket.close(1008)
    except UnknownRun:
        await socket.close(4404)
    except (WebSocketDisconnect, RuntimeError):
        pass  # the client went away mid-send
    finally:
        incoming.cancel()
