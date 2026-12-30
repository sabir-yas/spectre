"""Live voice on a budget. The browser never sees an API key or chooses an agent: it asks here,
time is reserved, and only then is a conversation token fetched.

Endpoints and fields follow the ElevenLabs documentation and have not yet met the real service:
see docs/deployment.md for what to verify first."""
import asyncio
import logging
from datetime import datetime, timezone
from threading import Lock
from time import monotonic
from typing import Literal

import httpx
from fastapi import APIRouter, HTTPException, Request, Response
from pydantic import BaseModel, Field

from .config import Config
from .ledger import Denied, Invite, Ledger
from .security import Limiter, Visitors

log = logging.getLogger("spectre.voice")
API = "https://api.elevenlabs.io/v1/convai"
ENDED = {"done", "failed"}
OVERRUN_S = 15  # longer than reserved by more than this means the agent's limit is not what we think
UNCHECKED = "Live voice is paused while usage cannot be checked."


class ElevenLabs:
    def __init__(self, api_key: str, transport: httpx.BaseTransport | None = None):
        self.http = httpx.Client(base_url=API, headers={"xi-api-key": api_key}, timeout=4, transport=transport)

    def _get(self, path: str, **params) -> dict:
        response = self.http.get(path, params=params)
        response.raise_for_status()
        return response.json()

    def token(self, agent_id: str) -> tuple[str, str | None]:
        body = self._get("/conversation/token", agent_id=agent_id)
        return body["token"], body.get("conversation_id")

    def conversation(self, conversation_id: str) -> dict:
        return self._get(f"/conversations/{conversation_id}")

    def conversations(self, agent_id: str, after: int):
        cursor = {}
        while True:
            body = self._get("/conversations", agent_id=agent_id, call_start_after_unix=after,
                             page_size=100, **cursor)
            yield from body["conversations"]
            if not body.get("has_more"):
                return
            cursor = {"cursor": body["next_cursor"]}


def _seconds(value, otherwise: int) -> int:
    return int(value) if isinstance(value, (int, float)) else otherwise


def _check_overrun(ledger: Ledger, seconds: int, reserved: int) -> None:
    if seconds > reserved + OVERRUN_S:
        log.error("a call ran %ss with %ss reserved: voice switched off", seconds, reserved)
        ledger.switch(False, "a call exceeded its limit; check the agent's max duration")


def settle(ledger: Ledger, provider: ElevenLabs, call: str, conversation_id: str, reserved: int) -> None:
    """Replace one reservation with the provider's figure, if it has one yet."""
    try:
        body = provider.conversation(conversation_id)
    except httpx.HTTPStatusError as error:
        if error.response.status_code == 404:
            return  # not started, or never will be: the reservation stays
        raise
    if body.get("status") not in ENDED:
        return
    meta = body.get("metadata") or {}
    seconds = _seconds(meta.get("call_duration_secs"), reserved)
    ledger.settle(call, seconds, meta.get("cost"))
    _check_overrun(ledger, seconds, reserved)


def reconcile(config: Config, ledger: Ledger, provider: ElevenLabs) -> None:
    """Bring the ledger up to the provider's account, and notice what we did not issue.
    Anything unconfirmed stays reserved. Raises if any part could not be read."""
    failed = None
    for call, conversation_id, reserved in ledger.open_calls():
        try:
            settle(ledger, provider, call, conversation_id, reserved)
        except Exception as error:  # one bad record must not hide the rest
            failed = error

    month = datetime.now(timezone.utc).replace(day=1, hour=0, minute=0, second=0, microsecond=0)
    since = int(month.timestamp()) - 86400  # a call that started just before the month turned
    for agent in {config.voice.public_agent, config.voice.reviewer_agent}:
        for item in provider.conversations(agent, since):
            if item.get("status") not in ENDED:
                continue
            reported = item.get("call_duration_secs")
            # A stranger with no duration is assumed to be the longest we allow. For a call of ours,
            # no figure means nothing new: it never raises what is already counted.
            seconds = _seconds(reported, config.voice.reviewer_session_s)
            known, grew_from = ledger.observe(item["conversation_id"], _seconds(reported, 0))
            if grew_from is not None:
                _check_overrun(ledger, seconds, grew_from)
            if not known:
                # An unknown start is treated as now: it must not slip under "before this ledger".
                started = float(item.get("start_time_unix_secs") or ledger.clock())
                ledger.external(item["conversation_id"], seconds, started)
                log.warning("counted a conversation this server did not issue")
                # Nothing spoken, nothing spent: a token request that timed out could leave such a record.
                if seconds > 0 and started >= ledger.born():
                    ledger.switch(False, "a conversation appeared that this server did not issue")
    if failed:
        raise failed


class Reconciler:
    """Runs reconcile, and remembers whether it can. Voice is refused while it cannot."""

    def __init__(self, config: Config, ledger: Ledger, provider: ElevenLabs, clock=monotonic):
        self.config, self.ledger, self.provider, self.clock = config, ledger, provider, clock
        self.stale_s = max(600, 3 * config.voice.reconcile_s)
        self.good = self.tried = None
        self._lock = Lock()

    def run(self) -> None:
        if not self._lock.acquire(blocking=False):
            return  # one pass at a time
        try:
            self.tried = self.clock()
            reconcile(self.config, self.ledger, self.provider)
            self.good = self.clock()
        except Exception as error:  # type only: messages can carry URLs and IDs
            log.warning("reconcile failed: %s", type(error).__name__)
        finally:
            self._lock.release()

    def _fresh(self) -> bool:
        return self.good is not None and self.clock() - self.good <= self.stale_s

    def healthy(self) -> bool:
        if not self._fresh() and (self.tried is None or self.clock() - self.tried > 30):
            self.run()
        return self._fresh()


async def run_reconciler(reconciler: Reconciler) -> None:
    while True:
        await asyncio.to_thread(reconciler.run)
        await asyncio.sleep(reconciler.config.voice.reconcile_s)


class Allowance(BaseModel):
    available: bool
    enabled: bool = True  # false: live voice is not offered at all
    reason: str = ""  # why not, in words for a person
    max_seconds: int = 0
    sessions_left: int = 0


class SessionInfo(BaseModel):
    role: Literal["public", "reviewer", "owner"]
    voice: Allowance


class Grant(BaseModel):
    id: str
    token: str
    max_seconds: int


class Redeem(BaseModel):
    token: str = Field(min_length=20, max_length=100)


def router(config: Config, ledger: Ledger, visitors: Visitors, limiter: Limiter,
           provider: ElevenLabs, reconciler: Reconciler) -> APIRouter:
    api = APIRouter()
    cfg = config.voice

    def describe(sid: str, address: str, invite: Invite | None) -> SessionInfo:
        role = invite.kind if invite else "public"
        try:
            seconds, left = ledger.allowance(cfg, sid, address, invite)
        except Denied as denied:
            return SessionInfo(role=role, voice=Allowance(available=False, enabled=denied.reason != "off",
                                                          reason=str(denied)))
        if not reconciler.healthy():
            return SessionInfo(role=role, voice=Allowance(available=False, reason=UNCHECKED))
        return SessionInfo(role=role, voice=Allowance(available=True, max_seconds=seconds, sessions_left=left))

    @api.get("/session")
    def session(request: Request, response: Response) -> SessionInfo:
        sid = visitors.ensure(request, response)
        return describe(sid, visitors.address(request), ledger.invite_of(sid))

    @api.post("/invite")
    def redeem(new: Redeem, request: Request, response: Response) -> SessionInfo:
        limiter.check(f"invite {visitors.address(request)}", 10)
        sid = visitors.issue(response)  # a fresh ID, so a browser cannot be handed someone else's
        invite = ledger.redeem(new.token, sid)
        if not invite:
            raise HTTPException(404, "This invitation is not valid. It may have expired or been withdrawn.")
        return describe(sid, visitors.address(request), invite)

    @api.post("/voice/sessions", status_code=201)
    def start(request: Request, response: Response) -> Grant:
        address = visitors.address(request)
        limiter.check(f"voice {address}", 6)
        sid = visitors.read(request.cookies)
        if not sid:
            raise HTTPException(401, "Reload the page and try again.")
        if cfg.enabled and not reconciler.healthy():
            raise HTTPException(503, UNCHECKED)
        invite = ledger.invite_of(sid)  # after the check above, which can take seconds: revocation counts
        try:
            call, pool, seconds = ledger.reserve(cfg, sid, address, invite)
        except Denied as denied:
            raise HTTPException(409, str(denied))
        try:
            token, conversation_id = provider.token(cfg.public_agent if pool == "public" else cfg.reviewer_agent)
            if not conversation_id:  # it could never be matched to what the provider reports
                raise KeyError("conversation_id")
        except (httpx.HTTPError, KeyError, ValueError) as error:
            ledger.release(call)
            log.warning("token request failed: %s", type(error).__name__)
            raise HTTPException(502, "Voice is unavailable right now.")
        ledger.attach(call, conversation_id)
        return Grant(id=call, token=token, max_seconds=seconds)

    @api.post("/voice/sessions/{call}/end", status_code=204)
    def end(call: str, request: Request) -> None:
        """A hint to look this one call up now. The browser's word changes nothing."""
        limiter.check(f"end {visitors.address(request)}", 6)
        if not ledger.owns_call(call, visitors.read(request.cookies)):
            raise HTTPException(404, "Unknown session")
        found = ledger.open_call(call) if cfg.enabled else None
        if found:
            try:
                settle(ledger, provider, call, *found)
            except Exception as error:
                log.warning("usage lookup failed: %s", type(error).__name__)

    return api
