import { useRef, useState } from "react";
import { api, ApiError, type Decision, type Run } from "./api";

export type View = "logs" | "diff";
const GONE = "This simulation no longer exists, probably because the API restarted. Start a new one.";

/** Run state. `ref` updates the moment a response arrives, so voice tools never read a stale render. */
export function useIncident() {
  const ref = useRef<Run | undefined>(undefined);
  const inFlight = useRef(false);
  const [run, setRun] = useState<Run>();
  const [view, show] = useState<View>("logs");
  const [error, setError] = useState("");
  const [pending, setPending] = useState("");

  function put(next?: Run) { ref.current = next; setRun(next); }

  // Ignore a slow response that is older than what we already hold, or from a replaced run.
  function accept(next: Run) {
    const current = ref.current;
    if (current && current.id === next.id && next.revision >= current.revision) put(next);
  }

  async function refresh(): Promise<Run | undefined> {
    const id = ref.current?.id;
    if (!id) return;
    try {
      accept(await api.read(id));
    } catch (e) {
      if (!(e instanceof ApiError && e.status === 404)) throw e;
      if (ref.current?.id === id) { put(undefined); setError(GONE); }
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
      try { if (ref.current && !(await refresh())) message = GONE; } catch { /* API unreachable */ }
      setError(message);
      return false;
    } finally {
      inFlight.current = false;
      setPending("");
    }
  }

  return {
    ref, run, view, show, error, setError, pending, refresh,
    start: () => mutate("Starting simulation", async () => { put(await api.create()); show("logs"); }),
    propose: () => mutate("Requesting rollback", async () => {
      if (ref.current) accept(await api.propose(ref.current.id));
    }),
    // proposalId comes from the render the user clicked, never from the latest state.
    decide: (decision: Decision, proposalId: string) =>
      mutate(decision === "approve" ? "Approving rollback" : "Cancelling request", async () => {
        if (ref.current) accept(await api.decide(ref.current.id, decision, proposalId));
      }),
  };
}
