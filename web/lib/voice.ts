import { useEffect, useState } from "react";
import { useConversation } from "@elevenlabs/react";
import type { Run } from "./api";
import { simTime } from "./time";
import type { View } from "./incident";

/** What an agent may touch. There is deliberately no approve or cancel here. */
export type ToolHost = {
  ref: { readonly current: Run | undefined };
  refresh: () => Promise<Run | undefined>;
  show: (view: View) => void;
  propose: () => Promise<boolean>;
};

export function logLines(run: Run, count: number) {
  return run.logs.slice(-count).map(line => `${simTime(line.tick)} ${line.service} ${line.message}`);
}

export function createTools(host: ToolHost) {
  // The proposal ID is the approval handle, so it never reaches the agent.
  const describe = (run?: Run) => {
    if (!run) return JSON.stringify({ error: "No active simulation" });
    // A summary, not the whole run: no metric history, and never the proposal ID (the approval handle).
    const { id, phase, health, errors, version, paused, events } = run;
    return JSON.stringify({
      id, phase, health, errors, version, paused, events,
      time: simTime(run.tick), services: run.history.at(-1)?.services, recent_logs: logLines(run, 10),
    });
  };
  return {
    inspect_incident: async () => {
      try { return describe(await host.refresh()); }
      catch { return JSON.stringify({ error: "Could not reach the API. State is unknown." }); }
    },
    show_logs: () => { host.show("logs"); return JSON.stringify(host.ref.current ? logLines(host.ref.current, 20) : []); },
    show_diff: () => { host.show("diff"); return host.ref.current?.diff ?? "No active simulation"; },
    propose_rollback: async () => (await host.propose())
      ? describe(host.ref.current)
      : JSON.stringify({ error: "Proposal not created. Inspect the incident." }),
  };
}
export type Tools = ReturnType<typeof createTools>;

export type Voice = {
  available: boolean;
  status: "disconnected" | "connecting" | "connected" | "error";
  toggle: () => void;
};

const agentId = process.env.NEXT_PUBLIC_AGENT_ID;
const mocked = process.env.NEXT_PUBLIC_VOICE_MOCK === "1";

declare global { interface Window { spectreTools?: Tools } }

/*
 * Both adapters receive tools once, when the call starts, exactly like the ElevenLabs SDK.
 * So tools must read through ToolHost and never close over render state.
 */
function useElevenLabs(tools: Tools, fail: (message: string) => void): Voice {
  const conversation = useConversation({
    clientTools: tools,
    onError: () => fail("Voice unavailable. Check the agent configuration and microphone."),
  });
  return {
    available: Boolean(agentId),
    status: conversation.status,
    toggle: async () => {
      if (!agentId) return;
      try {
        if (conversation.status === "connected") conversation.endSession();
        else conversation.startSession({ agentId, connectionType: "webrtc" });
      } catch { fail("Could not connect to voice. Check microphone access."); }
    },
  };
}

function useMockVoice(tools: Tools): Voice {
  const [status, setStatus] = useState<Voice["status"]>("disconnected");
  useEffect(() => () => { delete window.spectreTools; }, []);
  return {
    available: true,
    status,
    toggle: () => {
      const connect = status !== "connected";
      window.spectreTools = connect ? tools : undefined;
      setStatus(connect ? "connected" : "disconnected");
    },
  };
}

// Chosen at build time, so hook order never changes at runtime.
export const useVoice: typeof useElevenLabs = mocked ? useMockVoice : useElevenLabs;
