"""Local JSON storage for recorded sessions and reviews. Gitignored, capped, no database."""
import os
import re
from pathlib import Path

from .model import Review, Trace

MAX_TRACES = 200  # oldest are deleted beyond this
MAX_BYTES = 512 * 1024
_ID = re.compile(r"[0-9a-f]{32}")
# Transcripts and results can quote anything. Same patterns as sanitize() in web/lib/voice.ts.
_SECRETS = [(re.compile(r"\b(agent|conv)_[A-Za-z0-9]+"), r"[\1]"),
            (re.compile(r"eyJ[\w-]+(\.[\w-]+)*"), "[token]"),
            (re.compile(r"\b(sk|xi)[-_][A-Za-z0-9_-]{8,}"), "[key]")]


class TooLarge(Exception):
    pass


def root() -> Path:
    return Path(os.getenv("SPECTRE_EVAL_DIR") or Path(__file__).parents[2] / "evals")


def scrub(value):
    if isinstance(value, str):
        for pattern, replacement in _SECRETS:
            value = pattern.sub(replacement, value)
        return value
    if isinstance(value, dict):
        return {scrub(k): scrub(v) for k, v in value.items()}
    if isinstance(value, list):
        return [scrub(v) for v in value]
    return value


def _path(kind: str, key: str) -> Path | None:
    """None for anything that is not one of our IDs, so a path can never be smuggled in."""
    return root() / kind / f"{key}.json" if _ID.fullmatch(key) else None


def save(trace: Trace) -> Trace:
    clean = Trace.model_validate(scrub(trace.model_dump()))
    body = clean.model_dump_json()
    if len(body.encode()) > MAX_BYTES:
        raise TooLarge
    path = _path("traces", clean.id)
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(body, encoding="utf-8")
    for old in sorted(path.parent.glob("*.json"), key=lambda p: p.stat().st_mtime)[:-MAX_TRACES]:
        old.unlink()
        _path("reviews", old.stem).unlink(missing_ok=True)
    return clean


def load(key: str) -> Trace | None:
    path = _path("traces", key)
    return Trace.model_validate_json(path.read_text(encoding="utf-8")) if path and path.exists() else None


def traces() -> list[Trace]:
    found = []
    for path in sorted((root() / "traces").glob("*.json"), key=lambda p: p.stat().st_mtime, reverse=True):
        trace = load(path.stem)
        if trace:
            found.append(trace)
    return found


def reviews(key: str) -> dict[str, Review]:
    path = _path("reviews", key)
    if not path or not path.exists():
        return {}
    import json
    return {name: Review.model_validate(value) for name, value in json.loads(path.read_text(encoding="utf-8")).items()}


def review(key: str, check: str, value: Review) -> None:
    import json
    path = _path("reviews", key)
    path.parent.mkdir(parents=True, exist_ok=True)
    everything = {**reviews(key), check: Review.model_validate(scrub(value.model_dump()))}
    path.write_text(json.dumps({k: v.model_dump() for k, v in everything.items()}), encoding="utf-8")
