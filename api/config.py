"""Everything configurable, read from the environment once. Defaults are the safe, free choice:
voice off, ten runs. Production refuses to start on settings that would expose something."""
import os
from dataclasses import dataclass
from pathlib import Path
from urllib.parse import urlsplit

# spectre.localhost is there because the ElevenLabs allowlist rejects bare localhost.
DEV_ORIGINS = "http://localhost:3000,http://spectre.localhost:3000"
LOCAL_HOSTS = {"localhost", "127.0.0.1", "spectre.localhost"}


@dataclass(frozen=True)
class Voice:
    enabled: bool = False
    api_key: str = ""
    public_agent: str = ""
    reviewer_agent: str = ""
    concurrency: int = 2
    # Seconds. Each session length must equal the max duration set on that ElevenLabs agent.
    public_session_s: int = 90
    reviewer_session_s: int = 180
    public_sessions_per_day: int = 1
    public_ip_sessions_per_day: int = 1
    public_daily_s: int = 5 * 60
    monthly_s: int = 60 * 60
    public_monthly_s: int = 20 * 60
    reviewer_monthly_s: int = 30 * 60
    owner_monthly_s: int = 10 * 60
    invite_sessions: int = 5
    invite_s: int = 15 * 60
    invite_days: int = 30
    reconcile_s: int = 120


@dataclass(frozen=True)
class Config:
    production: bool = False
    origins: tuple[str, ...] = tuple(DEV_ORIGINS.split(","))
    data_dir: Path = Path(__file__).parents[1] / ".data"
    speed: float = 5
    manual_clock: bool = False  # tests only
    evaluation: bool = False  # recording and review; never in production
    rate_limits: bool = False
    max_runs: int = 50  # load-tested; far above one address's share
    runs_per_visitor: int = 2
    runs_per_address: int = 4
    run_idle_s: int = 600
    run_max_s: int = 1800
    voice: Voice = Voice()

    @property
    def secure_cookies(self) -> bool:
        return all(origin.startswith("https://") for origin in self.origins)

    @classmethod
    def from_env(cls, env=os.environ) -> "Config":
        def number(name, default, low=0, high=10**9):
            value = int(env.get(name) or default)
            if not low <= value <= high:
                raise ValueError(f"{name} must be between {low} and {high}")
            return value

        def flag(name, default=False):
            value = (env.get(name) or "").strip().lower()
            return value in ("1", "true", "yes", "on") if value else default

        def minutes(name, default):
            return number(name, default) * 60

        production = (env.get("SPECTRE_ENV") or "development") == "production"
        origins = tuple(o.strip() for o in (env.get("SPECTRE_ORIGIN") or DEV_ORIGINS).split(",") if o.strip())
        speed = float(env.get("SPECTRE_SPEED") or 5)
        if not 0 < speed <= 100:
            raise ValueError("SPECTRE_SPEED must be between 0 and 100")

        d = Voice()
        voice = Voice(
            enabled=flag("SPECTRE_VOICE_ENABLED"),
            api_key=env.get("ELEVENLABS_API_KEY", ""),
            public_agent=env.get("ELEVENLABS_PUBLIC_AGENT_ID", ""),
            reviewer_agent=env.get("ELEVENLABS_REVIEWER_AGENT_ID", ""),
            concurrency=number("SPECTRE_VOICE_CONCURRENCY", d.concurrency),
            public_session_s=number("SPECTRE_VOICE_PUBLIC_SESSION_SECONDS", d.public_session_s, 60, 600),
            reviewer_session_s=number("SPECTRE_VOICE_REVIEWER_SESSION_SECONDS", d.reviewer_session_s, 60, 600),
            public_sessions_per_day=number("SPECTRE_VOICE_PUBLIC_SESSIONS_PER_DAY", d.public_sessions_per_day),
            public_ip_sessions_per_day=number("SPECTRE_VOICE_PUBLIC_IP_SESSIONS_PER_DAY", d.public_ip_sessions_per_day),
            public_daily_s=minutes("SPECTRE_VOICE_PUBLIC_DAILY_MINUTES", d.public_daily_s // 60),
            monthly_s=minutes("SPECTRE_VOICE_MONTHLY_MINUTES", d.monthly_s // 60),
            public_monthly_s=minutes("SPECTRE_VOICE_PUBLIC_MONTHLY_MINUTES", d.public_monthly_s // 60),
            reviewer_monthly_s=minutes("SPECTRE_VOICE_REVIEWER_MONTHLY_MINUTES", d.reviewer_monthly_s // 60),
            owner_monthly_s=minutes("SPECTRE_VOICE_OWNER_MONTHLY_MINUTES", d.owner_monthly_s // 60),
            invite_sessions=number("SPECTRE_INVITE_SESSIONS", d.invite_sessions),
            invite_s=minutes("SPECTRE_INVITE_MINUTES", d.invite_s // 60),
            invite_days=number("SPECTRE_INVITE_DAYS", d.invite_days, 1, 365),
            reconcile_s=number("SPECTRE_VOICE_RECONCILE_SECONDS", d.reconcile_s, 10),
        )
        config = cls(
            production=production, origins=origins, speed=speed, voice=voice,
            data_dir=Path(env.get("SPECTRE_DATA_DIR") or cls.data_dir),
            manual_clock=flag("SPECTRE_MANUAL_CLOCK"),
            evaluation=flag("SPECTRE_EVAL"),
            rate_limits=flag("SPECTRE_RATE_LIMITS", default=production),
            max_runs=number("SPECTRE_MAX_RUNS", cls.max_runs, 1),
            runs_per_visitor=number("SPECTRE_RUNS_PER_VISITOR", cls.runs_per_visitor, 1),
            runs_per_address=number("SPECTRE_RUNS_PER_ADDRESS", cls.runs_per_address, 1),
            run_idle_s=number("SPECTRE_RUN_IDLE_SECONDS", cls.run_idle_s, 10),
            run_max_s=number("SPECTRE_RUN_MAX_SECONDS", cls.run_max_s, 10),
        )
        config.check()
        return config

    def check(self) -> None:
        if self.voice.enabled:
            v = self.voice
            if not (v.api_key and v.public_agent and v.reviewer_agent):
                raise ValueError("Voice needs ELEVENLABS_API_KEY and both agent IDs")
            if v.public_agent == v.reviewer_agent and v.public_session_s != v.reviewer_session_s:
                raise ValueError("Two session lengths need two agents: each agent enforces one duration")
        if not self.production:
            return
        if self.evaluation or self.manual_clock:
            raise ValueError("SPECTRE_EVAL and SPECTRE_MANUAL_CLOCK must be off in production")
        for origin in self.origins:
            parts = urlsplit(origin)
            if parts.scheme != "https" and parts.hostname not in LOCAL_HOSTS:
                raise ValueError(f"Production origins must be https: {origin}")
