import type { Run } from "../lib/api";
import type { Voice } from "../lib/voice";
import { Icon } from "./icons";

export function Approval({ run, busy, onDecide, onPropose }: {
  run: Run; busy: boolean; onPropose: () => void; onDecide: (decision: "approve" | "cancel", id: string) => void;
}) {
  const id = run.proposal_id;
  if (run.phase === "pending" && id) return <section className="approval" aria-label="Approval required">
    <h2><Icon name="shield" />Approval required</h2>
    <p>Restore payments to v2.3.1 in this simulation?</p>
    <div className="actions">
      <button key={id} className="btn primary" disabled={busy} onClick={() => onDecide("approve", id)}>Approve rollback</button>
      <button className="btn" disabled={busy} onClick={() => onDecide("cancel", id)}>Cancel</button>
    </div>
  </section>;
  if (run.phase !== "degraded") return null;
  return <section className="approval" aria-label="Remediation">
    <button className="btn" disabled={busy} onClick={onPropose}>Propose rollback</button>
  </section>;
}

export function Rail({ voice, busy, children }: { voice: Voice; busy: boolean; children?: React.ReactNode }) {
  const connected = voice.status === "connected";
  return <aside className="voice" aria-label="Voice assistant">
    <div className="voicehead"><h2>Spectre voice</h2><span className="faint">ElevenLabs</span></div>
    <div className="voiceactions">
      <button className="btn start" disabled={!voice.available || busy || voice.status === "connecting"} onClick={voice.toggle}>
        <Icon name="mic" />{connected ? "End voice session" : "Start voice session"}
      </button>
    </div>
    {children}
  </aside>;
}
