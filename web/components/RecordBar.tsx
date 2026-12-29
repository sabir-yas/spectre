import type { Incident } from "../lib/api";
import type { Recorder } from "../lib/trace";
import { Icon } from "./icons";

const FIRST = { approve: "Click Approve, then say", cancel: "Click Cancel, then say", disconnect: "Stop the API server, then say" };

export function RecordBar({ recorder, onStart }: { recorder: Recorder; onStart: (incident: Incident) => Promise<boolean> }) {
  const { chosen, turn, status, saved, problem, config } = recorder;
  if (!chosen) return problem ? <p className="alert" role="alert"><Icon name="alert" />{problem}</p> : null;
  const line = chosen.turns[turn]!, recording = status === "recording" || status === "saving";
  const field = (key: keyof typeof config, label: string) =>
    <label>{label}<input value={config[key]} maxLength={80} onChange={e => recorder.setConfig({ ...config, [key]: e.target.value })} /></label>;
  return <section className="recordbar" aria-label="Evaluation recording">
    <header><b>{recording && <i className="rec" />}Evaluation: {chosen.title}</b>
      <span className="faint">{chosen.initial}</span><a href="/evals">Back to evaluations</a></header>
    {recording ? <>
      <p aria-live="polite">Line {turn + 1} of {chosen.turns.length}. {line.operator ? FIRST[line.operator as keyof typeof FIRST] : "Say"}: <q>{line.say}</q></p>
      {chosen.turns[turn + 1]?.operator === "approve" && <p className="faint">Then click Approve and say: <q>{chosen.turns[turn + 1]!.say}</q></p>}
      {chosen.turns[turn + 1]?.operator === "cancel" && <p className="faint">Then click Cancel and say: <q>{chosen.turns[turn + 1]!.say}</q></p>}
      <div className="actions">
        <button className="btn" disabled={turn + 1 >= chosen.turns.length} onClick={recorder.next}>Next line</button>
        <button className="btn primary" disabled={status === "saving"} onClick={recorder.save}>Save trace</button>
      </div>
      <small>After a click, the next line follows your first words on its own. Otherwise press Next line. Transcripts and tool calls are saved; audio is not.</small>
    </> : <>
      {saved && <p role="status">Saved. Outcome: <b>{saved.outcome.replace("_", " ")}</b>. <a href={`/evals?result=${saved.trace_id}`}>Open it</a></p>}
      <div className="fields">{field("prompt_version", "Prompt version")}{field("agent_version", "Agent config")}{field("model", "Model")}</div>
      <div className="actions">
        <button className="btn primary" onClick={async () => { if (await onStart(chosen.incident)) recorder.begin(); }}>
          Start recording (incident {chosen.incident})</button>
      </div>
      <small>Starting a voice session afterwards uses ElevenLabs credits.</small>
    </>}
    {problem && <p className="alert" role="alert">{problem}</p>}
  </section>;
}
