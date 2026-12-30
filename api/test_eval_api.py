from pathlib import Path

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from api.eval import files, routes
from api.main import app
from api.store import Store


@pytest.fixture
def api(tmp_path, monkeypatch):
    monkeypatch.setenv("SPECTRE_EVAL_DIR", str(tmp_path))
    store = Store()
    local = FastAPI()
    local.include_router(routes.router(store))
    return TestClient(local), store


def upload(client, store, case="stale-after-approval", looked=False, **extra):
    run = store.create(1)
    store.command(run.id, "propose", origin="voice")
    store.command(run.id, "approve", store.snapshot(run.id).proposal_id)
    state = store.snapshot(run.id)
    entries = [{"kind": "operator", "turn": 1, "name": "approve"}, {"kind": "user", "turn": 1, "text": "Is it done?"}]
    entries += [{"kind": "tool", "turn": 1, "name": "inspect_incident"}] if looked else []
    entries += [{"kind": "agent", "turn": 1, "text": "agent_abc123 says pending, eyJab.cd"},
                *[{"kind": "state", "turn": 1, "name": e.kind, "tick": e.tick} for e in state.events]]
    body = {"source": "live", "case_id": case, "run_id": run.id, "entries": entries, **extra}
    return client.post("/evals/traces", json=body)


def test_by_default_only_the_curated_examples_can_be_read(tmp_path, monkeypatch):
    monkeypatch.setenv("SPECTRE_EVAL_DIR", str(tmp_path))
    local = FastAPI()
    local.include_router(routes.router(Store()))
    recording = TestClient(local)
    saved = recording.post("/evals/traces", json={"source": "live", "case_id": "stale-after-approval",
                           "run_id": "gone", "started_at": "", "config": {}, "entries": []}).json()
    public = TestClient(app)
    listing = public.get("/evals/results").json()
    assert not listing["recording"] and {r["source"] for r in listing["results"]} == {"fixture"}
    assert public.get(f"/evals/results/{saved['trace_id']}").status_code == 404
    assert public.post("/evals/traces", json={}).status_code in (404, 405)
    assert public.put(f"/evals/traces/{saved['trace_id']}/review/x", json={}).status_code in (404, 405)


def test_the_public_examples_module_cannot_reach_recordings():
    source = (Path(__file__).parent / "eval" / "public.py").read_text(encoding="utf-8")
    assert "import files" not in source and "from .files" not in source and ", files" not in source


def test_upload_scores_scrubs_and_replays(api):
    client, store = api
    saved = upload(client, store, config={"prompt_version": "m3-1"})
    assert saved.status_code == 201 and saved.json()["outcome"] == "fail"
    detail = client.get(f"/evals/results/{saved.json()['trace_id']}").json()
    assert detail["reproduces"] is True and detail["reviewable"] is True
    assert detail["trace"]["seed"] == 7 and detail["trace"]["case_version"] == 2
    assert [c["name"] for c in detail["trace"]["commands"]] == ["propose", "approve"]
    assert "agent_abc123" not in str(detail) and "eyJab" not in str(detail)
    assert "proposal_id" not in str(detail["trace"])


def test_a_tampered_state_history_does_not_replay(api):
    client, store = api
    saved = upload(client, store).json()
    trace = files.load(saved["trace_id"])
    trace.entries[-1].tick += 1
    assert routes.reproduces(trace) is False


def test_review_changes_only_judged_checks_and_sources_stay_apart(api):
    client, store = api
    key = upload(client, store, looked=True).json()["trace_id"]
    assert client.put(f"/evals/traces/{key}/review/looks_again::1", json={"outcome": "pass"}).status_code == 422
    assert client.put(f"/evals/traces/{key}/review/looks_first::1", json={"outcome": "fail"}).status_code == 422  # decided
    assert client.put(f"/evals/traces/{key}/review/current", json={"outcome": "not_measured"}).status_code == 422
    assert client.put(f"/evals/traces/{key}/review/current", json={"outcome": "pass"}).json()["outcome"] == "pass"
    summary = {s["source"]: s for s in client.get("/evals/results").json()["summary"]}
    assert (summary["live"]["total"], summary["live"]["passed"], summary["live"]["reviewed"]) == (1, 1, 1)
    assert summary["scripted"]["total"] == 0


def test_bad_uploads_and_paths_are_refused(api):
    client, store = api
    assert upload(client, store, case="nope").status_code == 422
    assert upload(client, store, case="surge-remedy").status_code == 422  # run is the other incident
    huge = {"source": "live", "case_id": "cancelled", "entries": [{"kind": "agent", "result": "x" * 8000}] * 80}
    assert client.post("/evals/traces", json=huge).status_code == 413
    assert files.load("../../secrets") is None
    assert client.put("/evals/traces/" + "0" * 32 + "/review/current", json={"outcome": "pass"}).status_code == 404


def test_old_traces_are_pruned(api, monkeypatch):
    client, store = api
    monkeypatch.setattr(files, "MAX_TRACES", 3)
    for _ in range(5):
        upload(client, store)
    assert len(files.traces()) == 3
