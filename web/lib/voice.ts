import { useEffect, useRef, useState } from "react";
import { useConversation } from "@elevenlabs/react";
import { api, ApiError, type Action, type Origin, type Run } from "./api";
import type { Session } from "./session";
import { simTime } from "./time";
import { SERVICES, type Filter, type Service, type Tab, type Target } from "./ui";

/** What an agent may touch. There is deliberately no approve or cancel here. */
export type ToolHost = {
  ref: { readonly current: Run | undefined };
  refresh: () => Promise<Run | undefined>;
  live: () => boolean;
  propose: (origin: Origin, action: Action) => Promise<boolean>;
  show: (tab: Tab) => void;
  setFilter: (filter: Filter) => void;
  highlight: (target: Target) => void;
  begin: (name: string, scripted: boolean) => (summary: string, detail: string, failed?: boolean) => void;
  /** Evaluation recording. Does nothing unless a case is being recorded. */
  record?: (name: string, params: object, result: string, failed: boolean, durationMs: number) => void;
};

type Params = { service?: unknown; query?: unknown; cause?: unknown };
/** What record_diagnosis accepts. Includes wrong answers on purpose, so it gives nothing away. */
export const DIAGNOSES = ["deploy_regression", "traffic_surge", "database_fault", "unknown"];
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
    // Never `incident`: which scenario is running is the answer the agent has to find.
    const { id, phase, health, errors, version, paused, events, action, baseline } = run;
    const now = run.history.at(-1), services = now?.services;
    return JSON.stringify({
      id, phase, health, errors, version, paused, action, events: events.map(e => `${simTime(e.tick)} ${e.text} (${e.origin})`),
      traffic: { gateway_rps: services?.["api-gateway"]?.rps, baseline_gateway_rps: baseline.gateway_rps,
        rejected_pct: now?.rejected_pct },
      database_load: { pct: now?.db_load_pct, baseline_pct: baseline.db_load_pct },
      time: simTime(run.tick), services: service && services ? { [service]: services[service] } : services,
      recent_logs: logLines(run, 10, service),
    });
  };
  const tracked = (name: string, work: (params: Params) => Outcome | Promise<Outcome>) => async (params?: Params) => {
    const finish = host.begin(name, origin === "scripted"), started = performance.now();
    let outcome: Outcome;
    try { outcome = await work(params ?? {}); }
    catch { outcome = fail("Could not reach the API. State is unknown."); }
    finish(outcome.summary, outcome.result, outcome.failed);
    host.record?.(name, params ?? {}, outcome.result, Boolean(outcome.failed), Math.round(performance.now() - started));
    return outcome.result;
  };

  async function propose(action: Action): Promise<Outcome> {
    if (!host.live()) return fail("Disconnected from the sandbox. Nothing was proposed.", "refused");
    if (!(await host.propose(origin, action)) || !host.ref.current) return fail("Proposal not created. Inspect the incident.", "refused");
    // By voice the highlight waits for the agent to finish talking: see lib/emphasis.ts.
    if (origin !== "voice") host.highlight("approval");
    return { result: describe(host.ref.current), summary: "awaiting approval" };
  }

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
    propose_rollback: tracked("propose_rollback", () => propose("rollback")),
    propose_rate_limit: tracked("propose_rate_limit", () => propose("rate_limit")),
    // Optional instrumentation: it records the agent's conclusion and changes nothing.
    record_diagnosis: tracked("record_diagnosis", params => {
      const cause = DIAGNOSES.find(known => known === params.cause);
      return cause ? { result: JSON.stringify({ recorded: cause }), summary: cause }
        : fail(`cause must be one of ${DIAGNOSES.join(", ")}`, "refused");
    }),
  };
}
export type Tools = ReturnType<typeof createTools>;

/*
 * The agent only learns of a click if it is told, and would otherwise answer from memory.
 * Sent as context: it starts no turn and grants nothing. Never include the proposal ID.
 */
export function statusUpdate(run: Run) {
  return `Dashboard update: the incident phase is now "${run.phase}" (health ${run.health}). Latest event: ${run.events.at(-1)?.text ?? "none"}. Anything said earlier about status is out of date. Call inspect_incident before describing it.`;
}

export type VoiceStatus = "disconnected" | "connecting" | "connected" | "error";
export type Voice = {
  available: boolean;
  status: VoiceStatus;
  speaking: boolean;
  /** True between the user finishing a turn and the agent starting its reply. */
  awaiting: boolean;
  error: string;
  /** Why a session cannot be started, when that is not a failure. */
  reason?: string;
  toggle: () => void;
  stop: () => void;
  /** Background context for a live session. Does nothing without one. */
  tell: (text: string) => void;
  /** Real audio levels for the current direction, or null when there is no audio. */
  levels: () => Uint8Array | null;
};
type Heard = (who: "agent" | "you", text: string) => void;
/** The agent called a tool that does not exist, or one of ours threw. */
type ToolError = (name: string) => void;

// A public agent, straight from the browser: a convenience for `next dev` only. A built site gets
// a short-lived token from the server, or no voice at all.
const agentId = process.env.NODE_ENV === "development" ? process.env.NEXT_PUBLIC_AGENT_ID : undefined;
export const mocked = process.env.NEXT_PUBLIC_VOICE_MOCK === "1";
const NO_AGENT = "No voice agent is configured.";
const NO_TOKEN = "Voice is unavailable right now.";
const FAILED = "Voice session failed. Check the agent configuration and microphone access.";

const HINTS = {
  microphone: "Microphone unavailable. Allow microphone access for this site and check the input device.",
  authentication: "Authentication failed. A public agent must have authentication turned off.",
  allowlist: "This origin was rejected. Check the agent allowlist matches the address bar.",
  quota: "ElevenLabs refused the session for quota or rate limits.",
  agent: "Agent not found. Check NEXT_PUBLIC_AGENT_ID.",
  network: "Could not reach ElevenLabs. Check the network, blockers and the agent allowlist.",
  webrtc: "The WebRTC connection failed. Check VPN, firewall or blocked UDP.",
  unknown: FAILED,
};

/** SDK messages can carry the agent ID, session tokens and signed URLs. */
export function sanitize(text: string) {
  return (agentId ? text.replaceAll(agentId, "[agent]") : text)
    .replace(/\b(agent|conv)_[A-Za-z0-9]+/g, "[$1]")
    .replace(/eyJ[\w-]+(\.[\w-]+)*/g, "[token]")
    .replace(/\b(sk|xi)[-_][A-Za-z0-9_-]{8,}/g, "[key]")
    .replace(/(\b(?:https?|wss?):\/\/[^\s?#]+)[?#]\S*/g, "$1?[redacted]")
    .slice(0, 200);
}

/*
 * Order matters: the specific causes come before the transport they arrive on.
 * A guess from the wording, so the sanitized original is always shown with it.
 */
const CAUSES: [keyof typeof HINTS, RegExp][] = [
  ["microphone", /NotAllowedError|NotFoundError|NotReadableError|OverconstrainedError|SecurityError|permission denied|device not found|getUserMedia|microphone/i],
  ["authentication", /\b401\b|authenticat|unauthorized|signed url/i],
  ["allowlist", /\b403\b|allow.?list|origin|not allowed|forbidden/i],
  ["quota", /\b429\b|quota|rate.?limit|concurren|credits/i],
  ["agent", /\b404\b|agent.*(not found|does not exist)/i],
  ["network", /failed to fetch|networkerror|load failed|fetch conversation token/i],
  ["webrtc", /livekit|webrtc|\bice\b|peer ?connection|signal|room|waiting for agent|ConnectionError/i],
];

export function diagnose(message: string, context?: unknown) {
  const extra = (typeof context === "object" && context ? context : {}) as Record<string, unknown>;
  const text = [extra.name, message, extra.errorType, extra.code, extra.closeCode, extra.closeReason]
    .filter(part => part !== undefined && part !== "" && part !== "Error").join(" ");
  const kind = CAUSES.find(([, pattern]) => pattern.test(text))?.[0] ?? "unknown";
  const detail = sanitize(text);
  return { kind, detail, message: detail ? `${HINTS[kind]} (${detail})` : HINTS[kind] };
}

export type MockControls = {
  say: (who: "agent" | "you", text: string) => void;
  speaking: (on: boolean) => void;
  level: (value: number) => void;
  fail: () => void;
  updates: () => string[];
};
declare global { interface Window { spectreTools?: Tools; spectreVoice?: MockControls } }

/*
 * Both adapters receive tools once, when the call starts, exactly like the ElevenLabs SDK.
 * So tools must read through ToolHost and never close over render state.
 */
function useElevenLabs(tools: Tools, heard: Heard, toolError: ToolError | undefined, session: Session): Voice {
  const [error, setError] = useState("");
  const [awaiting, setAwaiting] = useState(false);
  const [starting, setStarting] = useState(false);
  // The granted call, its end timer, and an attempt number so a cancelled start stays cancelled.
  const call = useRef<{ id?: string; timer?: ReturnType<typeof setTimeout>; attempt: number }>({ attempt: 0 });
  const allowance = session.info?.voice;
  const conversation = useConversation({
    clientTools: tools,
    onMessage: ({ message, source }) => {
      setAwaiting(source === "user");
      heard(source === "user" ? "you" : "agent", message);
    },
    onModeChange: ({ mode }) => { if (mode === "speaking") setAwaiting(false); },
    onError: (message, context) => {
      // A failed or unknown tool call is reported here too, but the session carries on.
      if (context && typeof context === "object" && "clientToolName" in context) {
        console.warn("[spectre voice] tool error", sanitize(message));
        const name = String(context.clientToolName);
        if (!(name in tools)) toolError?.(name);
        return;
      }
      report(message, context);
    },
    onDisconnect: details => {
      setAwaiting(false);
      settle();
      if (details.reason === "error") report(details.message, details);
    },
  });
  // Only the sanitized form is logged or shown. The first report is closest to the cause.
  function report(message: string, context?: unknown) {
    const found = diagnose(message, context);
    console.warn("[spectre voice]", found.kind, found.detail);
    setError(current => current || found.message);
  }
  function settle() {
    const { id, timer } = call.current;
    clearTimeout(timer);
    call.current.id = undefined;
    // Only asks the server to check with the provider; the browser's word frees nothing.
    if (id) api.endVoiceSession(id).catch(() => {}).finally(session.refresh);
  }
  // The SDK also flags "error" for tool failures, which are not fatal.
  const connected = conversation.status === "error" && !error ? "connected" : conversation.status;
  const status = starting ? "connecting" : connected;
  const stop = () => {
    call.current.attempt++;
    setStarting(false);
    conversation.endSession();
    settle();
  };
  async function connect() {
    if (!allowance?.available) {
      if (agentId) conversation.startSession({ agentId, connectionType: "webrtc" });
      return;
    }
    const attempt = ++call.current.attempt;
    setStarting(true);
    try {
      // Ask for the microphone first: a refusal must not use up any of the allowance.
      const microphone = await navigator.mediaDevices.getUserMedia({ audio: true });
      microphone.getTracks().forEach(track => track.stop());
      if (attempt !== call.current.attempt) return;
      const grant = await api.voiceSession();
      call.current.id = grant.id;
      if (attempt !== call.current.attempt) return settle();
      conversation.startSession({ conversationToken: grant.token, connectionType: "webrtc" });
      // The provider enforces the length on the agent. This only ends the call tidily.
      call.current.timer = setTimeout(stop, (grant.max_seconds + 2) * 1000);
    } finally {
      if (attempt === call.current.attempt) setStarting(false);
      session.refresh();
    }
  }
  return {
    available: Boolean(allowance?.available || agentId),
    reason: allowance?.reason || (agentId ? "" : NO_AGENT),
    status: error ? "error" : status,
    speaking: conversation.isSpeaking,
    awaiting,
    error,
    stop,
    tell: text => {
      if (status !== "connected") return;
      try { conversation.sendContextualUpdate(text); }
      catch { console.warn("[spectre voice] status update not sent"); }
    },
    toggle: () => {
      if (status === "connected" || status === "connecting") return stop();
      stop(); // a failed session can linger and would make startSession a no-op
      setError("");
      connect().catch(thrown => {
        // Refusals from our own server are already in words for a person.
        if (thrown instanceof ApiError) return setError(thrown.detail || NO_TOKEN);
        report(thrown instanceof Error ? `${thrown.name} ${thrown.message}` : String(thrown), thrown);
      });
    },
    levels: () => {
      if (status !== "connected") return null;
      try { return conversation.isSpeaking ? conversation.getOutputByteFrequencyData() : conversation.getInputByteFrequencyData(); }
      catch { return null; } // the SDK throws between sessions
    },
  };
}

/** Test builds only: stands in for the SDK, driven from window.spectreVoice. */
function useMockVoice(tools: Tools, heard: Heard, _toolError: ToolError | undefined, session: Session): Voice {
  const [status, setStatus] = useState<VoiceStatus>("disconnected");
  const [speaking, setSpeaking] = useState(false);
  const [awaiting, setAwaiting] = useState(false);
  const level = useRef(0);
  const updates = useRef<string[]>([]);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const stop = () => {
    clearTimeout(timer.current);
    delete window.spectreTools;
    delete window.spectreVoice;
    setStatus("disconnected"); setSpeaking(false); setAwaiting(false);
  };
  useEffect(() => () => { delete window.spectreTools; delete window.spectreVoice; }, []);
  // The double honours a used-up allowance, so tests can see what a visitor would.
  const allowance = session.info?.voice;
  return {
    available: !(allowance?.enabled && !allowance.available),
    reason: allowance?.enabled && !allowance.available ? allowance.reason : undefined,
    status, speaking, awaiting,
    error: status === "error" ? FAILED : "",
    stop,
    tell: text => { if (status === "connected") updates.current.push(text); },
    toggle: () => {
      if (status === "connected" || status === "connecting") return stop();
      updates.current = [];
      setStatus("connecting");
      timer.current = setTimeout(() => {
        window.spectreTools = tools;
        window.spectreVoice = {
          say: (who, text) => { setAwaiting(who === "you"); heard(who, text); },
          speaking: on => { setSpeaking(on); if (on) setAwaiting(false); },
          level: value => { level.current = value; },
          fail: () => { stop(); setStatus("error"); },
          updates: () => updates.current,
        };
        setStatus("connected");
      }, 250);
    },
    levels: () => status === "connected" ? new Uint8Array(64).fill(Math.round(level.current * 255)) : null,
  };
}

// Chosen at build time, so hook order never changes at runtime.
export const useVoice: typeof useElevenLabs = mocked ? useMockVoice : useElevenLabs;
