"""HTTP and WebSocket transport. State lives in the store; rules live in the engine; who may do
what is decided here: a run answers only to the browser that started it."""
import asyncio
import gc
import logging
from contextlib import asynccontextmanager

from typing import Literal

from fastapi import Depends, FastAPI, HTTPException, Request, Response, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from pydantic import BaseModel

from . import voice
from .config import Config
from .ledger import Ledger
from .messages import HeartbeatMessage, StreamMessage
from .runner import run_clock
from .security import Limiter, Visitors
from .sim.engine import Refused
from .sim.model import Action, Incident, Run
from .store import Busy, Store, UnknownRun

POLL_S = 0.02
HEARTBEAT_S = 3.0
UNSAFE = {"POST", "PUT", "PATCH", "DELETE"}
log = logging.getLogger("spectre")


class Actor(BaseModel):
    # A label for the timeline. The client says it, so nothing is ever permitted because of it.
    origin: Literal["manual", "voice", "scripted"] = "manual"


class Proposal(Actor):
    action: Action = "rollback"


class NewRun(BaseModel):
    incident: Incident = 1


class Decision(Actor):
    proposal_id: str


def create_app(config: Config, provider: voice.ElevenLabs | None = None) -> FastAPI:
    ledger = Ledger(config.data_dir / "spectre.db")
    visitors = Visitors(ledger.secret(), config.secure_cookies)
    limiter = Limiter(config.rate_limits)
    provider = provider or voice.ElevenLabs(config.voice.api_key)
    reconciler = voice.Reconciler(config, ledger, provider)
    store = Store(speed=config.speed, max_runs=config.max_runs, per_owner=config.runs_per_visitor,
                  per_address=config.runs_per_address, idle_s=config.run_idle_s, max_s=config.run_max_s)
    tasks: list[asyncio.Task] = []

    @asynccontextmanager
    async def lifespan(_: FastAPI):
        store.warm()
        gc.freeze()  # startup objects live for ever: keep the collector from walking them every time
        if not config.manual_clock:
            tasks.append(asyncio.create_task(run_clock(store)))
        if config.voice.enabled:
            tasks.append(asyncio.create_task(voice.run_reconciler(reconciler)))
        yield
        for task in tasks:
            task.cancel()

    hidden = {"docs_url": None, "redoc_url": None, "openapi_url": None} if config.production else {}
    app = FastAPI(title="Spectre sandbox", lifespan=lifespan, **hidden)
    app.state.store, app.state.ledger, app.state.reconciler = store, ledger, reconciler

    @app.middleware("http")
    async def guard(request: Request, call_next):
        # Against cross-site requests, with the SameSite cookie. Browsers always send Origin on these.
        if request.method in UNSAFE:
            origin = request.headers.get("origin")
            if origin not in config.origins if origin else config.production:
                return JSONResponse({"detail": "Origin not allowed"}, status_code=403)
        try:
            limiter.check(f"all {visitors.address(request)}", 120)
        except HTTPException as error:
            return JSONResponse({"detail": error.detail}, status_code=429, headers=error.headers)
        response = await call_next(request)
        response.headers["Cache-Control"] = "no-store"
        return response

    # Added last, so it wraps the guard and refusals still carry the headers a browser needs to read them.
    app.add_middleware(CORSMiddleware, allow_origins=list(config.origins), allow_credentials=True,
                       allow_methods=["GET", "POST", "PUT"], allow_headers=["Content-Type"])

    if config.evaluation:  # local only: transcripts, ground truth, no authentication
        from .eval.routes import router as evals
        app.include_router(evals(store))
    else:  # the curated examples, which cannot reach a recording
        from .eval.public import router as examples
        app.include_router(examples())
    app.include_router(voice.router(config, ledger, visitors, limiter, provider, reconciler))

    @app.exception_handler(UnknownRun)
    def unknown_run(_: Request, __: UnknownRun):
        return JSONResponse({"detail": "Unknown run"}, status_code=404)

    @app.exception_handler(Refused)
    def refused(_: Request, error: Refused):
        return JSONResponse({"detail": str(error)}, status_code=409)

    @app.exception_handler(Busy)
    def busy(_: Request, __: Busy):
        return JSONResponse({"detail": "The sandbox is busy. Try again in a minute."}, status_code=503,
                            headers={"Retry-After": "60"})

    def owned(key: str, request: Request) -> str:
        store.require(key, visitors.read(request.cookies))
        if request.method in UNSAFE:
            limiter.check(f"act {visitors.address(request)}", 60)
        return key

    Owned = Depends(owned)

    @app.get("/healthz", include_in_schema=False)
    def health():
        if any(task.done() for task in tasks):
            raise HTTPException(503, "A background task stopped")
        ledger.switched_off()  # the database answers
        return {"ok": True}

    @app.post("/runs", status_code=201)
    def create(request: Request, response: Response, new: NewRun | None = None) -> Run:
        address = visitors.address(request)
        limiter.check(f"create {address}", 10)
        return store.create(new.incident if new else 1, visitors.ensure(request, response), address)

    @app.get("/runs/{key}")
    def read(key: str = Owned) -> Run:
        return store.snapshot(key)

    @app.post("/runs/{key}/propose")
    def propose(key: str = Owned, proposal: Proposal | None = None) -> Run:
        proposal = proposal or Proposal()
        name = "propose" if proposal.action == "rollback" else "propose_limit"
        return store.command(key, name, origin=proposal.origin)

    @app.post("/runs/{key}/approve")
    def approve(decision: Decision, key: str = Owned) -> Run:
        return store.command(key, "approve", decision.proposal_id, decision.origin)

    @app.post("/runs/{key}/cancel")
    def cancel(decision: Decision, key: str = Owned) -> Run:
        return store.command(key, "cancel", decision.proposal_id, decision.origin)

    @app.post("/runs/{key}/pause")
    def pause(key: str = Owned) -> Run:
        return store.command(key, "pause")

    @app.post("/runs/{key}/resume")
    def resume(key: str = Owned) -> Run:
        return store.command(key, "resume")

    @app.get("/runs/{key}/events")
    def events(key: str = Owned, after: int = -1) -> StreamMessage:
        """One-off version of the stream."""
        return store.since(key, after) or HeartbeatMessage(run_id=key, seq=after)

    if config.manual_clock:  # tests only, refused in production
        @app.post("/runs/{key}/advance")
        def advance(key: str, ticks: int = 1) -> Run:
            if not 0 < ticks <= 1000:
                raise HTTPException(422, "ticks must be 1-1000")
            return store.advance(key, ticks)

    @app.websocket("/runs/{key}/stream")
    async def stream(socket: WebSocket, key: str, after: int = -1):
        """Read-only. Commands go over HTTP. Closes 4404 if there is no such run for this visitor."""
        if socket.headers.get("origin") not in config.origins:  # CORS does not cover WebSockets
            await socket.close(1008)
            return
        try:  # the HTTP middleware never sees a WebSocket, and each connection costs a snapshot
            limiter.check(f"stream {visitors.address(socket)}", 60)
        except HTTPException:
            await socket.close(1013)
            return
        await socket.accept()
        loop = asyncio.get_running_loop()
        incoming = asyncio.ensure_future(socket.receive())
        sent, quiet_since = after, loop.time() - HEARTBEAT_S  # greet at once
        try:
            store.require(key, visitors.read(socket.cookies))
            with store.watch(key):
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
        except Busy:
            await socket.close(1013)
        except (WebSocketDisconnect, RuntimeError):
            pass  # the client went away mid-send
        finally:
            incoming.cancel()

    return app


config = Config.from_env()
app = create_app(config)
store: Store = app.state.store
