import { useEffect, useRef, useState } from "react";
import { useConversation } from "@elevenlabs/react";
import type { Origin, Run } from "./api";
import { simTime } from "./time";
import { SERVICES, type Filter, type Service, type Tab, type Target } from "./ui";

/** What an agent may touch. There is deliberately no approve or cancel here. */
export type ToolHost = {
  ref: { readonly current: Run | undefined };
  refresh: () => Promise<Run | undefined>;
  live: () => boolean;
  propose: (origin: Origin) => Promise<boolean>;
  show: (tab: Tab) => void;
  setFilter: (filter: Filter) => void;
  highlight: (target: Target) => void;
  begin: (name: string, scripted: boolean) => (summary: string, detail: string, failed?: boolean) => void;
};

type Params = { service?: unknown; query?: unknown };
type Outcome = { result: string; summary: string; failed?: boolean };

export function logLines(run: Run, count: number, service?: Service, query = "") {
  return run.logs.filter(l => (!service || l.service === service) && `${l.service} ${l.message}`.toLowerCase().includes(query.toLowerCase()))
    .slice(-count).map(line => `${simTime(line.tick)} ${line.service} ${line.message}`);
}

// Parameters come from a language model, so nothing is taken on trust.
const serviceOf = (value: unknown) => SERVICES.find(name => name === value);
const fail = (error: string, summary = "failed"): Outcome => ({ result: JSON.stringify({ error }), summary, failed: true });

export function createTools(host: ToolHost, origin: "voice" | "scripted") {
  // A summary, not the whole run: no metric history, and never the proposal ID (the approval handle).
  const describe = (run: Run, service?: Service) => {
    const { id, phase, health, errors, version, paused, events } = run;
    const services = run.history.at(-1)?.services;
    return JSON.stringify({
      id, phase, health, errors, version, paused, events: events.map(e => `${simTime(e.tick)} ${e.text} (${e.origin})`),
      time: simTime(run.tick), services: service && services ? { [service]: services[service] } : services,
      recent_logs: logLines(run, 10, service),
    });
  };
  const tracked = (name: string, work: (params: Params) => Outcome | Promise<Outcome>) => async (params?: Params) => {
    const finish = host.begin(name, origin === "scripted");
    let outcome: Outcome;
    try { outcome = await work(params ?? {}); }
    catch { outcome = fail("Could not reach the API. State is unknown."); }
    finish(outcome.summary, outcome.result, outcome.failed);
    return outcome.result;
  };

  return {
    inspect_incident: tracked("inspect_incident", async params => {
      const run = await host.refresh(), service = serviceOf(params.service);
      if (!run) return fail("No active simulation");
      host.highlight(service ?? "payments");
      return { result: describe(run, service), summary: `${run.health} · ${run.errors}%` };
    }),
    show_logs: tracked("show_logs", params => {
      const run = host.ref.current;
      if (!run) return fail("No active simulation");
      const service = serviceOf(params.service);
      const query = typeof params.query === "string" ? params.query.slice(0, 80) : "";
      host.setFilter({ service: service ?? "", query, errorsOnly: false });
      host.show("logs");
      host.highlight("logs");
      const lines = logLines(run, 20, service, query);
      return { result: JSON.stringify(lines), summary: `${lines.length} lines` };
    }),
    show_diff: tracked("show_diff", () => {
      const run = host.ref.current;
      if (!run) return fail("No active simulation");
      host.show("diff");
      host.highlight("diff");
      return { result: run.diff, summary: "opened diff" };
    }),
    propose_rollback: tracked("propose_rollback", async () => {
      if (!host.live()) return fail("Disconnected from the sandbox. Nothing was proposed.", "refused");
      if (!(await host.propose(origin)) || !host.ref.current) return fail("Proposal not created. Inspect the incident.", "refused");
      host.highlight("approval");
      return { result: describe(host.ref.current), summary: "awaiting approval" };
    }),
  };
}
export type Tools = ReturnType<typeof createTools>;

export type VoiceStatus = "disconnected" | "connecting" | "connected" | "error";
export type Voice = {
  available: boolean;
  status: VoiceStatus;
  speaking: boolean;
  /** True between the user finishing a turn and the agent starting its reply. */
  awaiting: boolean;
  error: string;
  toggle: () => void;
  stop: () => void;
  /** Real audio levels for the current direction, or null when there is no audio. */
  levels: () => Uint8Array | null;
};
type Heard = (who: "agent" | "you", text: string) => void;

const agentId = process.env.NEXT_PUBLIC_AGENT_ID;
export const mocked = process.env.NEXT_PUBLIC_VOICE_MOCK === "1";
const NO_AGENT = "No voice agent is configured.";
const FAILED = "Voice session failed. Check the agent configuration and microphone access.";

export type MockControls = {
  say: (who: "agent" | "you", text: string) => void;
  speaking: (on: boolean) => void;
  level: (value: number) => void;
  fail: () => void;
};
declare global { interface Window { spectreTools?: Tools; spectreVoice?: MockControls } }

/*
 * Both adapters receive tools once, when the call starts, exactly like the ElevenLabs SDK.
 * So tools must read through ToolHost and never close over render state.
 */
function useElevenLabs(tools: Tools, heard: Heard): Voice {
  const [error, setError] = useState("");
  const [awaiting, setAwaiting] = useState(false);
  const conversation = useConversation({
    clientTools: tools,
    onMessage: ({ message, source }) => {
      setAwaiting(source === "user");
      heard(source === "user" ? "you" : "agent", message);
    },
    onModeChange: ({ mode }) => { if (mode === "speaking") setAwaiting(false); },
    onError: () => setError(FAILED),
    onDisconnect: details => { setAwaiting(false); if (details.reason === "error") setError(FAILED); },
  });
  const status = conversation.status;
  const stop = () => { if (status === "connected" || status === "connecting") conversation.endSession(); };
  return {
    available: Boolean(agentId),
    status: error ? "error" : status,
    speaking: conversation.isSpeaking,
    awaiting,
    error: agentId ? error : NO_AGENT,
    stop,
    toggle: () => {
      if (!agentId) return;
      if (status === "connected" || status === "connecting") return stop();
      setError("");
      try { conversation.startSession({ agentId, connectionType: "webrtc" }); }
      catch { setError(FAILED); }
    },
    levels: () => {
      if (status !== "connected") return null;
      try { return conversation.isSpeaking ? conversation.getOutputByteFrequencyData() : conversation.getInputByteFrequencyData(); }
      catch { return null; } // the SDK throws between sessions
    },
  };
}

/** Test builds only: stands in for the SDK, driven from window.spectreVoice. */
function useMockVoice(tools: Tools, heard: Heard): Voice {
  const [status, setStatus] = useState<VoiceStatus>("disconnected");
  const [speaking, setSpeaking] = useState(false);
  const [awaiting, setAwaiting] = useState(false);
  const level = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const stop = () => {
    clearTimeout(timer.current);
    delete window.spectreTools;
    delete window.spectreVoice;
    setStatus("disconnected"); setSpeaking(false); setAwaiting(false);
  };
  useEffect(() => () => { delete window.spectreTools; delete window.spectreVoice; }, []);
  return {
    available: true,
    status, speaking, awaiting,
    error: status === "error" ? FAILED : "",
    stop,
    toggle: () => {
      if (status === "connected" || status === "connecting") return stop();
      setStatus("connecting");
      timer.current = setTimeout(() => {
        window.spectreTools = tools;
        window.spectreVoice = {
          say: (who, text) => { setAwaiting(who === "you"); heard(who, text); },
          speaking: on => { setSpeaking(on); if (on) setAwaiting(false); },
          level: value => { level.current = value; },
          fail: () => { stop(); setStatus("error"); },
        };
        setStatus("connected");
      }, 250);
    },
    levels: () => status === "connected" ? new Uint8Array(64).fill(Math.round(level.current * 255)) : null,
  };
}

// Chosen at build time, so hook order never changes at runtime.
export const useVoice: typeof useElevenLabs = mocked ? useMockVoice : useElevenLabs;
