/*
 * One ordering rule for every source of state (REST response, snapshot, stream event): `seq`.
 * Nothing with a lower seq ever replaces what we hold. Folding must match api/sim/fold.py.
 */
import type { components } from "./schema";

export type Run = components["schemas"]["Run"];
export type StreamMessage =
  | components["schemas"]["SnapshotMessage"]
  | components["schemas"]["EventsMessage"]
  | components["schemas"]["HeartbeatMessage"];
export type RunEvent = components["schemas"]["EventsMessage"]["events"][number];

const HISTORY_LIMIT = 300;
const LOG_LIMIT = 200;

/** A response for another run, or older than what we hold, changes nothing. */
export function acceptSnapshot(current: Run, next: Run): Run {
  return next.id === current.id && next.seq >= current.seq ? next : current;
}

function apply(run: Run, event: RunEvent): Run {
  const next = { ...run, seq: event.seq, tick: event.tick };
  switch (event.type) {
    case "metrics.sampled":
      next.history = [...run.history, event.payload].slice(-HISTORY_LIMIT);
      next.errors = Math.floor(event.payload.services.payments!.error_pct + 0.5);
      return next;
    case "log.appended":
      next.logs = [...run.logs, event.payload].slice(-LOG_LIMIT);
      return next;
    case "timeline.added":
      next.events = [...run.events, event.payload];
      return next;
    case "run.changed":
      return { ...next, ...event.payload };
    default:
      return next; // an event type from a newer server: keep the sequence moving
  }
}

/** `resync` means something is missing and the caller must resubscribe from `run.seq`. */
export function reduce(run: Run, message: StreamMessage): { run: Run; resync: boolean } {
  if (message.kind === "snapshot") return { run: acceptSnapshot(run, message.run), resync: false };
  if (message.kind === "heartbeat")
    return { run, resync: message.run_id === run.id && message.seq > run.seq };
  let next = run;
  for (const event of message.events) {
    if (event.run_id !== next.id || event.seq <= next.seq) continue; // duplicate or late
    if (event.seq !== next.seq + 1) return { run: next, resync: true };
    next = apply(next, event);
  }
  return { run: next, resync: false };
}
