/* Records one evaluation case from what the browser actually sees: transcripts, tool calls,
 * context updates and timeline changes. No audio. Opened with /?case=<id>; idle otherwise. */
import { useEffect, useRef, useState } from "react";
import type { Run } from "./api";
import { evals, type Case, type Entry, type Result, type Upload } from "./evals";
import { mocked } from "./voice";

const LIMIT = 1000;
const CONFIG = "spectre-eval-config";
export type Config = { prompt_version: string; agent_version: string; model: string };
const BLANK: Config = { prompt_version: "", agent_version: "", model: "" };
type Fields = Partial<Omit<Entry, "kind" | "turn">>;

export function useRecorder(run: Run | undefined, ref: { readonly current: Run | undefined }) {
  const [chosen, setChosen] = useState<Case>();
  const [problem, setProblem] = useState("");
  const [turn, setTurn] = useState(0);
  const [status, setStatus] = useState<"idle" | "recording" | "saving" | "saved">("idle");
  const [saved, setSaved] = useState<Result>();
  const [config, setConfig] = useState<Config>(BLANK);
  // Callbacks captured at voice session start read these, never render state.
  const state = useRef({ on: false, turn: 0, began: 0, startedAt: "", scripted: false, events: 0, runId: "" });
  const entries = useRef<Entry[]>([]);

  useEffect(() => {
    const id = new URLSearchParams(location.search).get("case");
    if (!id) return;
    try { setConfig({ ...BLANK, ...JSON.parse(localStorage.getItem(CONFIG) || "{}") }); } catch { /* keep blank */ }
    evals.cases().then(all => {
      const found = all.find(c => c.id === id);
      if (found) setChosen(found);
      else setProblem("Unknown evaluation case.");
    }, () => setProblem("Recording needs the API to run with SPECTRE_EVAL=1."));
  }, []);

  function push(kind: Entry["kind"], fields: Fields) {
    const s = state.current, current = ref.current;
    if (!s.on || entries.current.length >= LIMIT) return;
    entries.current.push({
      kind, turn: s.turn, text: "", name: "", params: {}, result: "", failed: false,
      wall_ms: Math.round(performance.now() - s.began), tick: current?.tick, seq: current?.seq, ...fields,
    });
  }

  // Timeline entries are the state changes, including the person's own approve and cancel.
  useEffect(() => {
    const s = state.current;
    if (!s.on || !run || run.id !== s.runId) return;
    for (const event of run.events.slice(s.events)) {
      const person = event.kind === "approve" || event.kind === "cancel";
      push(person ? "operator" : "state", { name: event.kind, text: event.text, tick: event.tick });
      if (person) push("state", { name: event.kind, text: event.text, tick: event.tick });
    }
    s.events = run.events.length;
  }, [run]);

  return {
    chosen, problem, turn, status, saved, config,
    setConfig(next: Config) {
      setConfig(next);
      localStorage.setItem(CONFIG, JSON.stringify(next));
    },
    /** Call once a fresh run of the case's incident is showing. */
    begin() {
      const current = ref.current!;
      entries.current = [];
      state.current = {
        on: true, turn: 0, began: performance.now(), startedAt: new Date().toISOString(),
        scripted: false, events: current.events.length, runId: current.id,
      };
      setTurn(0); setSaved(undefined); setProblem(""); setStatus("recording");
    },
    next() { setTurn(++state.current.turn); },
    said(who: "agent" | "you", text: string, scripted: boolean) {
      if (scripted) state.current.scripted = true;
      push(who === "agent" ? "agent" : "user", { text: text.slice(0, 4000) });
    },
    tool(name: string, params: object, result: string, failed: boolean, duration_ms: number) {
      push("tool", { name: name.slice(0, 80), params: params as Entry["params"], result: result.slice(0, 8000), failed, duration_ms });
    },
    context(text: string) { push("context", { text }); },
    async save() {
      const s = state.current;
      if (!chosen) return;
      setStatus("saving"); setProblem("");
      const source: Upload["source"] = s.scripted ? "scripted" : mocked ? "fixture" : "live";
      try {
        setSaved(await evals.upload({
          source, case_id: chosen.id, run_id: s.runId, started_at: s.startedAt, config, entries: entries.current,
        }));
        s.on = false;
        setStatus("saved");
      } catch {
        setProblem("Could not save. Is the API running with SPECTRE_EVAL=1? The recording is still here.");
        setStatus("recording");
      }
    },
  };
}
export type Recorder = ReturnType<typeof useRecorder>;
