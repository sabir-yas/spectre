"""Who is asking: an anonymous signed cookie, a hashed address, and how often."""
import hmac
from datetime import date
from hashlib import sha256
from secrets import token_urlsafe
from threading import Lock
from time import monotonic

from fastapi import HTTPException, Request, Response

COOKIE = "spectre_sid"
COOKIE_AGE = 30 * 24 * 3600


class Visitors:
    """The cookie is a random ID the server signed. It grants nothing by itself: it is what
    runs, quotas and invitations are tied to."""

    def __init__(self, secret: bytes, secure: bool):
        self.secret, self.secure = secret, secure

    def _mac(self, text: str) -> str:
        return hmac.new(self.secret, text.encode(), sha256).hexdigest()

    def read(self, cookies) -> str:
        """The visitor's ID, or "" for none or a forged one."""
        sid, _, mac = cookies.get(COOKIE, "").partition(".")
        return sid if sid and hmac.compare_digest(mac.encode(), self._mac(sid).encode()) else ""

    def issue(self, response: Response) -> str:
        sid = token_urlsafe(24)
        response.set_cookie(COOKIE, f"{sid}.{self._mac(sid)}", max_age=COOKIE_AGE, httponly=True,
                            secure=self.secure, samesite="strict", path="/")
        return sid

    def ensure(self, request: Request, response: Response) -> str:
        return self.read(request.cookies) or self.issue(response)

    def address(self, request: Request) -> str:
        """The caller's address as a hash that changes daily. The address itself is never stored.
        Behind the proxy this is the real client: see the container command."""
        host = request.client.host if request.client else ""
        return self._mac(f"{date.today()} {host}")[:24]


class Limiter:
    """Token buckets in memory: a restart forgets them, which only ever errs towards letting someone in."""

    def __init__(self, enabled: bool, clock=monotonic):
        self.enabled, self.clock = enabled, clock
        self._buckets: dict[str, tuple[float, float]] = {}
        self._lock = Lock()

    def check(self, key: str, per_minute: int) -> None:
        if not self.enabled:
            return
        with self._lock:
            now = self.clock()
            if len(self._buckets) > 10_000:  # ponytail: forget everyone idle for a minute
                self._buckets = {k: v for k, v in self._buckets.items() if now - v[1] < 60}
            left, then = self._buckets.get(key, (per_minute, now))
            left = min(per_minute, left + (now - then) * per_minute / 60)
            self._buckets[key] = (left - 1 if left >= 1 else left, now)
        if left < 1:
            raise HTTPException(429, "Too many requests. Wait a moment.", {"Retry-After": "30"})
