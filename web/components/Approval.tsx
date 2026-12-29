import type { Action, Run } from "../lib/api";
import { simTime } from "../lib/time";
import { Icon } from "./icons";

type Decide = (decision: "approve" | "cancel", id: string) => void;

// Keep in step with api/sim/engine.py: ticks per replica, and per quarter of the limit.
const STEP_TICKS = 8;
const TEXT = {
  rollback: { name: "rollback", action: "Roll back payments", change: ["Version", "v2.3.2 → v2.3.1"],
    effect: "one replica at a time", progress: "Rolling back to v2.3.1", unit: "replicas restored" },
  rate_limit: { name: "rate limit", action: "Rate limit traffic", change: ["Preset", "admit 60% of requests"],
    effect: "the rest get a 429", progress: "Applying rate limit", unit: "steps applied" },
} satisfies Record<Action, object>;

export function Approval({ run, busy, stale, focused, waiting, onDecide, onPropose }: {
  run: Run; busy: boolean; stale: boolean; focused: boolean; waiting: boolean; onPropose: (action: Action) => void; onDecide: Decide;
}) {
  const id = run.proposal_id, blocked = busy || stale, focus = focused ? "agent-focus" : "";
  const text = TEXT[run.action ?? "rollback"];
  if (run.phase === "pending" && id) return <section className={`approval ${focus} ${waiting ? "waiting" : ""}`} aria-label="Approval required">
    <h2><Icon name="shield" />{waiting ? "Awaiting your approval" : "Approval required"}</h2>
    <dl>
      <dt>Action</dt><dd>{text.action}</dd>
      <dt>{text.change[0]}</dt><dd>{text.change[1]}</dd>
      <dt className="extra">Effect</dt><dd className="extra">{text.effect}</dd>
    </dl>
    <div className="actions">
      <button key={id} className="btn primary" disabled={blocked} onClick={() => onDecide("approve", id)}>Approve {text.name}</button>
      <button className="btn" disabled={blocked} onClick={() => onDecide("cancel", id)}>Cancel</button>
    </div>
    <small>{stale ? "Disabled until the connection is restored." : "Only this button approves. Saying “yes” does not."}</small>
  </section>;
  if (run.phase === "recovering") {
    const approval = run.events.findLast(e => e.kind === "approve");
    const done = Math.max(0, Math.min(4, Math.floor((run.tick - (approval?.tick ?? run.tick)) / STEP_TICKS)));
    return <section className={`approval progress ${focus}`} aria-label={`${text.name} progress`}>
      <h2><Icon name="recover" />{text.progress}</h2>
      <div className="bar" role="progressbar" aria-label={text.unit} aria-valuemin={0} aria-valuemax={4} aria-valuenow={done}>
        {[0, 1, 2, 3].map(i => <i key={i} className={i < done ? "done" : ""} />)}
      </div>
      <dl>
        <dt>Progress</dt><dd>{done} of 4 {text.unit}{done === 4 && ", verifying"}</dd>
        {approval && <><dt>Approved</dt><dd>{simTime(approval.tick)} by click</dd></>}
      </dl>
    </section>;
  }
  if (run.phase !== "degraded") return null;
  const failed = run.events.at(-1)?.kind === "failed" ? run.events.at(-1)!.text : "";
  return <section className={`approval ${focus}`} aria-label="Remediation">
    {failed && <p className="failed" role="status">{failed}</p>}
    <div className="actions">
      <button className="btn" disabled={blocked || run.events.some(e => e.text.startsWith("Rollback") && e.kind === "approve")}
        onClick={() => onPropose("rollback")}>Propose rollback</button>
      <button className="btn" disabled={blocked} onClick={() => onPropose("rate_limit")}>Propose rate limit</button>
    </div>
  </section>;
}
