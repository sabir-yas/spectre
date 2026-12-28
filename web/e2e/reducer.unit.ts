import { execFileSync } from "node:child_process";
import { expect, test } from "@playwright/test";
import { acceptSnapshot, reduce, type Run, type RunEvent } from "../lib/reducer";

const fixture: { start: Run; events: RunEvent[]; end: Run } = JSON.parse(execFileSync(
  "uv", ["run", "--no-project", "python", "-m", "api.sim.fixture"], { cwd: "..", encoding: "utf8" }));
const { start, events, end } = fixture;
const batch = (items: RunEvent[]) => ({ kind: "events" as const, sent_at: 0, events: items });
const feed = (run: Run, items: RunEvent[]) => reduce(run, batch(items));

test("replaying the server's events reproduces its state exactly", () => {
  expect(feed(start, events)).toEqual({ run: end, resync: false });
});

test("duplicate and delayed events are never applied twice", () => {
  let run = start;
  for (let i = 0; i < events.length; i += 5) {
    run = feed(run, events.slice(Math.max(0, i - 7), i + 5)).run; // overlaps what was already applied
    const before = run;
    expect(feed(run, events.slice(0, i + 1)).run).toBe(before); // a late copy changes nothing at all
  }
  expect(run).toEqual(end);
});

test("a missing event stops application and asks for a resync", () => {
  const holed = events.filter((_, i) => i !== 10);
  const { run, resync } = feed(start, holed);
  expect(resync).toBe(true);
  expect(run.seq).toBe(events[9].seq);
  expect(feed(run, events.filter(e => e.seq > run.seq)).run).toEqual(end);
});

test("older snapshots and responses never overwrite newer state", () => {
  expect(acceptSnapshot(end, start)).toBe(end);
  expect(reduce(end, { kind: "snapshot", sent_at: 0, run: start }).run).toBe(end);
  expect(acceptSnapshot(start, end)).toBe(end);
  expect(acceptSnapshot(start, { ...end, id: "another" })).toBe(start);
});

test("events for another run are ignored; a heartbeat exposes a lost tail", () => {
  expect(feed(start, [{ ...events[0], run_id: "another" }]).run).toBe(start);
  expect(reduce(start, { kind: "heartbeat", sent_at: 0, run_id: start.id, seq: start.seq + 1 }).resync).toBe(true);
  expect(reduce(start, { kind: "heartbeat", sent_at: 0, run_id: start.id, seq: start.seq }).resync).toBe(false);
});
