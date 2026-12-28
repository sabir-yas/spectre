import type { Run } from "../lib/api";
import { simTime } from "../lib/time";
import type { Voice } from "../lib/voice";
import { Icon } from "./icons";
import { starvedReplicas } from "./Graph";

type Decide = (decision: "approve" | "cancel", id: string) => void;

export function Approval({ run, busy, stale, focused, onDecide, onPropose }: {
  run: Run; busy: boolean; stale: boolean; focused: boolean; onPropose: () => void; onDecide: Decide;
}) {
  const id = run.proposal_id, blocked = busy || stale, focus = focused ? "agent-focus" : "";
  if (run.phase === "pending" && id) return <section className={`approval ${focus}`} aria-label="Approval required">
    <h2><Icon name="shield" />Approval required</h2>
    <dl>
      <dt>Action</dt><dd>Roll back payments</dd>
      <dt>Version</dt><dd>v2.3.2 → v2.3.1</dd>
      <dt className="extra">Effect</dt><dd className="extra">pool 4 → 40, one replica at a time</dd>
    </dl>
    <div className="actions">
      <button key={id} className="btn primary" disabled={blocked} onClick={() => onDecide("approve", id)}>Approve rollback</button>
      <button className="btn" disabled={blocked} onClick={() => onDecide("cancel", id)}>Cancel</button>
    </div>
    <small>{stale ? "Disabled until the connection is restored." : "Only this button approves. Saying “yes” does not."}</small>
  </section>;
  if (run.phase === "recovering") {
    const restored = 4 - starvedReplicas(run);
    const approval = run.events.find(e => e.kind === "approve");
    return <section className={`approval progress ${focus}`} aria-label="Rollback progress">
      <h2><Icon name="recover" />Rolling back to v2.3.1</h2>
      <div className="bar" role="progressbar" aria-label="Replicas restored" aria-valuemin={0} aria-valuemax={4} aria-valuenow={restored}>
        {[0, 1, 2, 3].map(i => <i key={i} className={i < restored ? "done" : ""} />)}
      </div>
      <dl>
        <dt>Replicas</dt><dd>{restored} of 4 restored{restored === 4 && ", verifying"}</dd>
        {approval && <><dt>Approved</dt><dd>{simTime(approval.tick)} by click</dd></>}
      </dl>
    </section>;
  }
  if (run.phase !== "degraded") return null;
  return <section className={`approval ${focus}`} aria-label="Remediation">
    <button className="btn" disabled={blocked} onClick={onPropose}>Propose rollback</button>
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
