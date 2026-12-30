"""The only thing on disk: the cookie secret, invitations, the voice switch and what voice time
has been spent. SQLite, so a restart forgets no quota and each reservation is one transaction.
Any database error propagates, and the caller refuses voice."""
import sqlite3
from contextlib import contextmanager
from dataclasses import dataclass
from datetime import datetime, timezone
from hashlib import sha256
from pathlib import Path
from secrets import token_bytes, token_urlsafe
from time import time

from .config import Voice

JOIN_GRACE_S = 30  # a call holds its slot this long past its maximum, unless the provider says it ended
GIVE_UP_S = 2 * 86400  # after this an unconfirmed call is left as reserved

SCHEMA = """
CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value BLOB);
CREATE TABLE IF NOT EXISTS invites (id INTEGER PRIMARY KEY, token_hash TEXT UNIQUE, kind TEXT, label TEXT,
  created REAL, expires REAL, revoked INTEGER DEFAULT 0);
CREATE TABLE IF NOT EXISTS sessions (sid_hash TEXT PRIMARY KEY, invite_id INTEGER, created REAL);
CREATE TABLE IF NOT EXISTS calls (id TEXT PRIMARY KEY, pool TEXT, visitor TEXT, address TEXT, invite_id INTEGER,
  conversation_id TEXT UNIQUE, seconds INTEGER, actual INTEGER, credits REAL, created REAL,
  day TEXT, month TEXT, ended INTEGER DEFAULT 0);
"""

REASONS = {
    "off": "Live voice is switched off.",
    "visitor": "You have used today's voice session.",
    "daily": "Today's live voice time is used up.",
    "monthly": "This month's live voice time is used up.",
    "invite": "This invitation's voice time is used up.",
    "busy": "All voice lines are in use. Try again in a few minutes.",
    "invitation": "Live voice is currently available by invitation.",
    "closed": "Live voice is not open at the moment.",
}


def _offered(cfg: Voice, pool: str) -> bool:
    """Whether the settings leave room for even one call from this pool, whatever has been used."""
    if pool == "public":
        return (min(cfg.monthly_s, cfg.public_monthly_s, cfg.public_daily_s) >= cfg.public_session_s
                and min(cfg.public_sessions_per_day, cfg.public_ip_sessions_per_day) > 0)
    if pool == "reviewer":
        return (min(cfg.monthly_s, cfg.reviewer_monthly_s, cfg.invite_s) >= cfg.reviewer_session_s
                and cfg.invite_sessions > 0)
    return min(cfg.monthly_s, cfg.owner_monthly_s) >= cfg.reviewer_session_s


class Denied(Exception):
    def __init__(self, reason: str):
        super().__init__(REASONS[reason])
        self.reason = reason


@dataclass(frozen=True)
class Invite:
    id: int
    kind: str  # reviewer or owner
    expires: float


def _hash(text: str) -> str:
    return sha256(text.encode()).hexdigest()


def _when(at: float) -> tuple[str, str]:
    day = datetime.fromtimestamp(at, timezone.utc).strftime("%Y-%m-%d")
    return day, day[:7]


class Ledger:
    def __init__(self, path: Path, clock=time):
        self.path, self.clock = Path(path), clock
        self.path.parent.mkdir(parents=True, exist_ok=True)
        db = sqlite3.connect(self.path)
        try:
            db.executescript(SCHEMA)
        finally:
            db.close()
        with self._tx() as db:
            db.execute("INSERT OR IGNORE INTO meta VALUES ('born', ?)", (self.clock(),))

    @contextmanager
    def _tx(self):
        db = sqlite3.connect(self.path, timeout=5, isolation_level=None)
        try:
            db.execute("BEGIN IMMEDIATE")  # one writer at a time, so checking and spending cannot interleave
            try:
                yield db
            except BaseException:
                db.execute("ROLLBACK")
                raise
            db.execute("COMMIT")
        finally:
            db.close()

    # Secret and switch

    def born(self) -> float:
        """When this ledger started keeping count."""
        with self._tx() as db:
            return db.execute("SELECT value FROM meta WHERE key='born'").fetchone()[0]

    def secret(self) -> bytes:
        with self._tx() as db:
            db.execute("INSERT OR IGNORE INTO meta VALUES ('secret', ?)", (token_bytes(32),))
            return db.execute("SELECT value FROM meta WHERE key='secret'").fetchone()[0]

    def switch(self, on: bool, why: str = "") -> None:
        with self._tx() as db:
            db.execute("INSERT OR REPLACE INTO meta VALUES ('voice_off', ?)", ("" if on else why or "manual",))

    def switched_off(self) -> str:
        with self._tx() as db:
            row = db.execute("SELECT value FROM meta WHERE key='voice_off'").fetchone()
            return row[0] if row else ""

    # Invitations

    def invite(self, kind: str, days: int, label: str = "") -> str:
        token = token_urlsafe(32)
        with self._tx() as db:
            now = self.clock()
            db.execute("INSERT INTO invites (token_hash, kind, label, created, expires) VALUES (?,?,?,?,?)",
                       (_hash(token), kind, label, now, now + days * 86400))
        return token

    def invites(self) -> list[tuple]:
        with self._tx() as db:
            return db.execute(
                "SELECT i.id, i.kind, i.label, i.expires, i.revoked, COUNT(c.id), "
                "COALESCE(SUM(COALESCE(c.actual, c.seconds)), 0) FROM invites i "
                "LEFT JOIN calls c ON c.invite_id = i.id GROUP BY i.id ORDER BY i.id").fetchall()

    def revoke(self, invite_id: int) -> bool:
        with self._tx() as db:
            return db.execute("UPDATE invites SET revoked=1 WHERE id=?", (invite_id,)).rowcount == 1

    def redeem(self, token: str, sid: str) -> Invite | None:
        """Tie a browser to an invitation. It spends nothing, so opening a link twice is harmless."""
        with self._tx() as db:
            row = db.execute("SELECT id, kind, expires FROM invites WHERE token_hash=? AND revoked=0 AND expires>?",
                             (_hash(token), self.clock())).fetchone()
            if not row:
                return None
            db.execute("INSERT OR REPLACE INTO sessions VALUES (?,?,?)", (_hash(sid), row[0], self.clock()))
            return Invite(*row)

    def invite_of(self, sid: str) -> Invite | None:
        """Checked on every use, so revoking and expiry take effect at once."""
        if not sid:
            return None
        with self._tx() as db:
            row = db.execute(
                "SELECT i.id, i.kind, i.expires FROM sessions s JOIN invites i ON i.id = s.invite_id "
                "WHERE s.sid_hash=? AND i.revoked=0 AND i.expires>?", (_hash(sid), self.clock())).fetchone()
            return Invite(*row) if row else None

    # Voice time

    def _room(self, db, cfg: Voice, visitor: str, address: str, invite: Invite | None) -> tuple[str, int, int]:
        """(pool, session seconds, sessions still possible). Raises Denied with the binding limit."""
        now = self.clock()
        day, month = _when(now)

        def spent(where: str, *values) -> tuple[int, int]:
            return db.execute(f"SELECT COUNT(*), COALESCE(SUM(COALESCE(actual, seconds)), 0) FROM calls "
                              f"WHERE {where}", values).fetchone()

        off = db.execute("SELECT value FROM meta WHERE key='voice_off'").fetchone()
        if not cfg.enabled or (off and off[0]):
            raise Denied("off")
        pool = invite.kind if invite else "public"
        if not _offered(cfg, pool):  # switched off by configuration: not the same as used up
            raise Denied("invitation" if pool == "public" and _offered(cfg, "reviewer") else "closed")
        length = cfg.reviewer_session_s if invite else cfg.public_session_s
        monthly = {"public": cfg.public_monthly_s, "reviewer": cfg.reviewer_monthly_s,
                   "owner": cfg.owner_monthly_s}[pool]
        # Each pool has its own ceiling and all share the total. Nothing is borrowed.
        limits = [("monthly", (monthly - spent("month=? AND pool=?", month, pool)[1]) // length),
                  ("monthly", (cfg.monthly_s - spent("month=?", month)[1]) // length)]
        if pool == "public":
            limits += [
                ("visitor", cfg.public_sessions_per_day - spent("day=? AND pool='public' AND visitor=?", day, visitor)[0]),
                ("visitor", cfg.public_ip_sessions_per_day - spent("day=? AND pool='public' AND address=?", day, address)[0]),
                ("daily", (cfg.public_daily_s - spent("day=? AND pool='public'", day)[1]) // length)]
        if pool == "reviewer":
            count, seconds = spent("invite_id=?", invite.id)
            limits += [("invite", cfg.invite_sessions - count), ("invite", (cfg.invite_s - seconds) // length)]
        reason, left = min(limits, key=lambda limit: limit[1])
        if left < 1:
            raise Denied(reason)
        active = db.execute("SELECT COUNT(*) FROM calls WHERE ended=0 AND pool!='external' AND created + seconds > ?",
                            (now - JOIN_GRACE_S,)).fetchone()[0]
        if active >= cfg.concurrency:
            raise Denied("busy")
        return pool, length, left

    def allowance(self, cfg: Voice, visitor: str, address: str, invite: Invite | None) -> tuple[int, int]:
        """(session seconds, sessions left), without spending anything."""
        with self._tx() as db:
            _, length, left = self._room(db, cfg, visitor, address, invite)
            return length, left

    def reserve(self, cfg: Voice, visitor: str, address: str, invite: Invite | None) -> tuple[str, str, int]:
        """Spend the whole session up front, atomically. Returns (call id, pool, seconds)."""
        with self._tx() as db:
            pool, length, _ = self._room(db, cfg, visitor, address, invite)
            call, now = token_urlsafe(12), self.clock()
            db.execute("INSERT INTO calls (id, pool, visitor, address, invite_id, seconds, created, day, month) "
                       "VALUES (?,?,?,?,?,?,?,?,?)",
                       (call, pool, visitor, address, invite.id if invite else None, length, now, *_when(now)))
            return call, pool, length

    def attach(self, call: str, conversation_id: str | None) -> None:
        with self._tx() as db:
            db.execute("UPDATE calls SET conversation_id=? WHERE id=?", (conversation_id, call))

    def release(self, call: str) -> None:
        """Only when no credential was handed out."""
        with self._tx() as db:
            db.execute("DELETE FROM calls WHERE id=?", (call,))

    def open_calls(self) -> list[tuple[str, str, int]]:
        """(call, conversation, reserved seconds) still waiting for the provider's account."""
        with self._tx() as db:
            return db.execute("SELECT id, conversation_id, seconds FROM calls WHERE ended=0 "
                              "AND conversation_id IS NOT NULL AND created > ?", (self.clock() - GIVE_UP_S,)).fetchall()

    def open_call(self, call: str) -> tuple[str, int] | None:
        with self._tx() as db:
            return db.execute("SELECT conversation_id, seconds FROM calls WHERE id=? AND ended=0 "
                              "AND conversation_id IS NOT NULL", (call,)).fetchone()

    def owns_call(self, call: str, visitor: str) -> bool:
        with self._tx() as db:
            return bool(db.execute("SELECT 1 FROM calls WHERE id=? AND visitor=?", (call, visitor)).fetchone())

    def observe(self, conversation_id: str, seconds: int) -> tuple[bool, int | None]:
        """(do we know it, the reservation if what we count just grew). A conversation longer than
        what is counted, settled or still open, is counted at its new length."""
        with self._tx() as db:
            row = db.execute("SELECT seconds, actual FROM calls WHERE conversation_id=?",
                             (conversation_id,)).fetchone()
            if not row:
                return False, None
            reserved, actual = row
            if seconds <= (reserved if actual is None else actual):  # open or settled, never downwards
                return True, None
            db.execute("UPDATE calls SET actual=? WHERE conversation_id=?", (seconds, conversation_id))
            return True, reserved

    def settle(self, call: str, seconds: int, credits: float | None) -> None:
        with self._tx() as db:
            db.execute("UPDATE calls SET actual=?, credits=?, ended=1 WHERE id=?", (seconds, credits, call))

    def external(self, conversation_id: str, seconds: int, started: float) -> None:
        """A call on our agents that we did not hand out. It still counts against the total."""
        with self._tx() as db:
            db.execute("INSERT OR IGNORE INTO calls (id, pool, conversation_id, seconds, actual, created, day, month, "
                       "ended) VALUES (?,'external',?,?,?,?,?,?,1)",
                       (token_urlsafe(12), conversation_id, seconds, seconds, started, *_when(started)))

    def usage(self) -> list[tuple[str, int, int, float]]:
        """This month by pool: (pool, calls, seconds, provider credits where reported)."""
        with self._tx() as db:
            return db.execute("SELECT pool, COUNT(*), SUM(COALESCE(actual, seconds)), COALESCE(SUM(credits), 0) "
                              "FROM calls WHERE month=? GROUP BY pool", (_when(self.clock())[1],)).fetchall()
