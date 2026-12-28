from concurrent.futures import ThreadPoolExecutor
from threading import Barrier

from fastapi.testclient import TestClient

from api.main import app, store
from api.sim import engine

client = TestClient(app)


def start():
    return "/runs/" + client.post("/runs").json()["id"]


def propose(url):
    return {"proposal_id": client.post(url + "/propose").json()["proposal_id"]}


def test_rollback():
    url = start()
    first = propose(url)
    assert client.post(url + "/propose").status_code == 409  # duplicate keeps the first
    assert client.get(url).json()["proposal_id"] == first["proposal_id"]
    assert client.post(url + "/cancel", json=first).json()["phase"] == "degraded"
    assert client.post(url + "/approve", json=first).status_code == 409
    approved = client.post(url + "/approve", json=propose(url)).json()
    assert (approved["phase"], approved["errors"], approved["proposal_id"]) == ("recovering", 47, None)
    assert approved["revision"] == 4
    done = store.advance(url.rsplit("/", 1)[1], 80)
    assert (done.phase, done.errors, done.version) == ("recovered", 0, "2.3.1")
    assert client.post(url + "/propose").status_code == 409


def test_stale_proposal_cannot_act_on_a_newer_one():
    url = start()
    old = propose(url)
    client.post(url + "/cancel", json=old)
    new = propose(url)
    assert old != new
    assert client.post(url + "/approve", json=old).status_code == 409
    assert client.post(url + "/cancel", json=old).status_code == 409
    assert client.get(url).json()["phase"] == "pending"


def test_invalid_ids():
    url = start()
    current = propose(url)
    assert client.post(url + "/approve").status_code == 422
    assert client.post(url + "/approve", json={}).status_code == 422
    assert client.post(url + "/approve", json={"proposal_id": "nope"}).status_code == 409
    assert client.get("/runs/missing").status_code == 404
    assert client.post("/runs/missing/propose").status_code == 404
    assert client.post("/runs/missing/approve", json=current).status_code == 404


def test_runs_are_independent():
    a, b = start(), start()
    proposal_a, proposal_b = propose(a), propose(b)
    assert client.post(b + "/approve", json=proposal_a).status_code == 409
    assert client.post(a + "/approve", json=proposal_a).status_code == 200
    assert client.get(b).json()["phase"] == "pending"
    assert client.post(b + "/approve", json=proposal_b).status_code == 200


def test_exactly_one_concurrent_approval_wins():
    workers = 16
    for _ in range(20):
        url = start()
        body = propose(url)
        gate = Barrier(workers)

        def approve(_):
            gate.wait()
            return client.post(url + "/approve", json=body).status_code

        with ThreadPoolExecutor(workers) as pool:
            codes = sorted(pool.map(approve, range(workers)))
        assert codes == [200] + [409] * (workers - 1)
        assert len(client.get(url).json()["events"]) == 4


def test_api_records_origin_and_refuses_non_human_approval():
    url = start()
    body = {"proposal_id": client.post(url + "/propose", json={"origin": "scripted"}).json()["proposal_id"]}
    assert client.get(url).json()["events"][-1]["origin"] == "scripted"
    for origin in ("voice", "scripted"):
        assert client.post(url + "/approve", json={**body, "origin": origin}).status_code == 409
    assert client.post(url + "/approve", json={**body, "origin": "admin"}).status_code == 422
    assert client.post(url + "/propose", json={"origin": "system"}).status_code == 422
    assert client.get(url).json()["phase"] == "pending"
    assert client.post(url + "/approve", json=body).status_code == 200
