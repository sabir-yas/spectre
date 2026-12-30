"""Live voice on a budget. The browser never sees an API key or chooses an agent: it asks here,
time is reserved, and only then is a conversation token fetched.

Endpoints and fields follow the ElevenLabs documentation and have not yet met the real service:
see docs/deployment.md for what to verify first."""
import asyncio
import logging
from datetime import datetime, timezone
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


class ElevenLabs:
    def __init__(self, api_key: str, transport: httpx.BaseTransport | None = None):
        self.http = httpx.Client(base_url=API, headers={"xi-api-key": api_key}, timeout=8, transport=transport)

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


def reconcile(config: Config, ledger: Ledger, provider: ElevenLabs) -> None:
    """Replace reservations with what the provider says happened, and notice what we did not issue.
    Anything it cannot confirm stays reserved."""
    for call, conversation_id, reserved in ledger.open_calls():
        try:
            body = provider.conversation(conversation_id)
        except httpx.HTTPError:
            continue  # not started yet, or unreachable
        if body.get("status") not in ENDED:
            continue
        meta = body.get("metadata") or {}
        seconds = int(meta.get("call_duration_secs", reserved))
        ledger.settle(call, seconds, meta.get("cost"))
        if seconds > reserved + OVERRUN_S:
            log.error("a call ran %ss with %ss reserved: voice switched off", seconds, reserved)
            ledger.switch(False, "a call exceeded its limit; check the agent's max duration")

    month = datetime.now(timezone.utc).replace(day=1, hour=0, minute=0, second=0, microsecond=0)
    for agent in {config.voice.public_agent, config.voice.reviewer_agent}:
        for item in provider.conversations(agent, int(month.timestamp())):
            if item.get("status") in ENDED and not ledger.knows(item["conversation_id"]):
                log.warning("counted a conversation this server did not issue")
                ledger.external(item["conversation_id"], int(item.get("call_duration_secs", 0)),
                                float(item.get("start_time_unix_secs", month.timestamp())))


async def run_reconciler(config: Config, ledger: Ledger, provider: ElevenLabs) -> None:
    while True:
        await asyncio.sleep(config.voice.reconcile_s)
        try:
            await asyncio.to_thread(reconcile, config, ledger, provider)
        except Exception as error:  # type only: messages can carry URLs and IDs
            log.warning("reconcile failed: %s", type(error).__name__)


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
           provider: ElevenLabs) -> APIRouter:
    api = APIRouter()
    cfg = config.voice

    def describe(sid: str, address: str, invite: Invite | None) -> SessionInfo:
        role = invite.kind if invite else "public"
        try:
            seconds, left = ledger.allowance(cfg, sid, address, invite)
        except Denied as denied:
            return SessionInfo(role=role, voice=Allowance(available=False, enabled=denied.reason != "off",
                                                          reason=str(denied)))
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
        invite = ledger.invite_of(sid)
        try:
            call, pool, seconds = ledger.reserve(cfg, sid, address, invite)
        except Denied as denied:
            raise HTTPException(409, str(denied))
        try:
            token, conversation_id = provider.token(cfg.public_agent if pool == "public" else cfg.reviewer_agent)
        except (httpx.HTTPError, KeyError, ValueError) as error:
            ledger.release(call)
            log.warning("token request failed: %s", type(error).__name__)
            raise HTTPException(502, "Voice is unavailable right now.")
        ledger.attach(call, conversation_id)
        return Grant(id=call, token=token, max_seconds=seconds)

    @api.post("/voice/sessions/{call}/end", status_code=204)
    def end(call: str, request: Request) -> None:
        """A hint to check with the provider now. The browser's word changes nothing."""
        limiter.check(f"end {visitors.address(request)}", 6)
        if not ledger.owns_call(call, visitors.read(request.cookies)):
            raise HTTPException(404, "Unknown session")
        if cfg.enabled:
            try:
                reconcile(config, ledger, provider)
            except Exception as error:
                log.warning("reconcile failed: %s", type(error).__name__)

    return api
