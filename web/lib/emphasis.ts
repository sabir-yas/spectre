/* When to draw the eye to a proposal made by voice. The card and its buttons are already there;
 * only the highlight waits, so it does not run ahead of what the person is hearing.
 *
 * A heuristic: the SDK says whether the agent is speaking, not which sentence. So wait for the
 * reply that follows the proposal, then for a pause, and give up after a bounded time. */
import { useEffect, useRef, useState } from "react";
import type { Run } from "./api";

const QUIET_MS = 1500;
const NO_SIGNAL_MS = 4000;
const LIMIT_MS = 20_000;

export function useApprovalEmphasis(run: Run | undefined,
  voice: { connected: boolean; speaking: boolean; agent: number; user: number }, highlight: () => void) {
  const proposal = run?.phase === "pending" && run.events.findLast(e => e.kind === "request")?.origin === "voice"
    ? `${run.id}:${run.proposal_id}` : "";
  const [shown, setShown] = useState("");
  // What had been heard when this proposal appeared. The agent cannot reply to it any earlier.
  const since = useRef({ proposal: "", agent: 0, user: 0, spoke: false });
  if (proposal && since.current.proposal !== proposal)
    since.current = { proposal, agent: voice.agent, user: voice.user, spoke: false };
  const waiting = proposal !== "" && shown !== proposal;
  const emphasise = () => { setShown(proposal); highlight(); };

  // Timers belong to one proposal. Approving, cancelling or replacing it, or a new run, clears them.
  useEffect(() => {
    if (!waiting) return;
    const limit = setTimeout(emphasise, LIMIT_MS);
    const silent = setTimeout(() => { if (!since.current.spoke) emphasise(); }, NO_SIGNAL_MS);
    return () => { clearTimeout(limit); clearTimeout(silent); };
  }, [proposal, waiting]);

  useEffect(() => {
    if (!waiting) return;
    if (voice.speaking) since.current.spoke = true;
    if (!voice.connected || voice.user > since.current.user) return emphasise();
    if (voice.speaking || voice.agent <= since.current.agent) return;
    const quiet = setTimeout(emphasise, QUIET_MS);
    return () => clearTimeout(quiet);
  }, [proposal, waiting, voice.connected, voice.speaking, voice.agent, voice.user]);

  return waiting;
}
