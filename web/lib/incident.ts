import { useEffect, useRef, useState } from "react";
import { api, ApiError, type Action, type Command, type Decision, type Incident, type Origin, type Run } from "./api";
import { acceptSnapshot, reduce } from "./reducer";
import { openStream, type Connection } from "./stream";

const GONE = "This simulation no longer exists: it expired or the API restarted. Start a new one.";

/** Run state. `ref` updates the moment a response arrives, so voice tools never read a stale render. */
export function useIncident() {
  const ref = useRef<Run | undefined>(undefined);
  const inFlight = useRef(false);
  const [run, setRun] = useState<Run>();
  const [error, setError] = useState("");
  const [pending, setPending] = useState("");
  const [{ connection, attempt }, setLink] = useState<{ connection: Connection; attempt: number }>(
    { connection: "connecting", attempt: 0 });
  const stale = useRef(false); // what we show may be old: no remediation until the stream is back

  function put(next?: Run) { ref.current = next; setRun(next); }

  // A slow response that is older than the stream, or belongs to a replaced run, is ignored.
  function accept(next: Run) {
    const current = ref.current;
    if (current && acceptSnapshot(current, next) !== current) put(next);
  }

  function lose(id: string) {
    if (ref.current?.id === id) { put(undefined); setError(GONE); }
  }

  const runId = run?.id;
  useEffect(() => {
    if (!runId) return;
    return openStream(runId, {
      cursor: () => ref.current!.seq,
      message: message => {
        const current = ref.current;
        if (current?.id !== runId) return false;
        const { run: next, resync } = reduce(current, message);
        if (next !== current) put(next);
        return resync;
      },
      status: (status, tries) => {
        stale.current = status === "reconnecting";
        setLink({ connection: status, attempt: tries });
      },
      gone: () => lose(runId),
    });
  }, [runId]);

  async function refresh(): Promise<Run | undefined> {
    const id = ref.current?.id;
    if (!id) return;
    try {
      accept(await api.read(id));
    } catch (e) {
      if (!(e instanceof ApiError && e.status === 404)) throw e;
      lose(id);
    }
    return ref.current;
  }

  /** One mutation at a time; the ref blocks double clicks before React re-renders. */
  async function mutate(label: string, work: () => Promise<void>): Promise<boolean> {
    if (inFlight.current) return false;
    inFlight.current = true;
    setPending(label);
    setError("");
    try {
      await work();
      return true;
    } catch (e) {
      // The request may have landed (timeout) or the state moved on (409), so ask the server.
      let message = "Request failed. Check that the API is running, then try again.";
      if (e instanceof ApiError && e.status === 409) message = "That request was out of date. Showing the latest state.";
      if (e instanceof ApiError && (e.status === 429 || e.status === 503) && e.detail) message = e.detail;
      try { if (ref.current && !(await refresh())) message = GONE; } catch { /* API unreachable */ }
      setError(message);
      return false;
    } finally {
      inFlight.current = false;
      setPending("");
    }
  }

  const command = (label: string, name: Command, origin?: Origin, action?: Action) => mutate(label, async () => {
    if (ref.current) accept(await api.command(ref.current.id, name, origin, action));
  });

  return {
    ref, run, error, setError, pending, refresh, connection, attempt,
    live: () => !stale.current,
    start: (incident: Incident = ref.current?.incident ?? 1) => mutate("Starting simulation", async () => {
      put(await api.create(incident));
      stale.current = false;
      setLink({ connection: "connecting", attempt: 0 });
    }),
    propose: (origin: Origin = "manual", action: Action = "rollback") => stale.current ? Promise.resolve(false)
      : command(action === "rollback" ? "Requesting rollback" : "Requesting rate limit", "propose", origin, action),
    togglePause: () => ref.current?.paused
      ? command("Resuming simulation", "resume") : command("Pausing simulation", "pause"),
    // proposalId comes from the render the user clicked, never from the latest state.
    decide: (decision: Decision, proposalId: string) => stale.current ? Promise.resolve(false) :
      mutate(decision === "approve" ? "Approving" : "Cancelling request", async () => {
        if (ref.current) accept(await api.decide(ref.current.id, decision, proposalId));
      }),
  };
}
