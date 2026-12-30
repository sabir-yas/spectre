import { useEffect, useRef } from "react";
import type { SessionInfo } from "../lib/api";
import type { DemoStatus } from "../lib/demo";
import type { FeedItem } from "../lib/feed";
import { simTime } from "../lib/time";
import type { Voice } from "../lib/voice";
import { Icon } from "./icons";

export type VoiceState = "idle" | "off" | "connecting" | "listening" | "thinking" | "speaking" | "error";

const LABEL: Record<VoiceState, [string, string]> = {
  idle: ["Idle", "Start a session or play the demo"],
  off: ["Voice off", "The guided demo and manual controls work"],
  connecting: ["Connecting", "Opening audio"],
  listening: ["Listening", "Mic on"],
  thinking: ["Thinking", "Working on it"],
  speaking: ["Speaking", "Spectre is talking"],
  error: ["Voice unavailable", "Manual mode and demo still work"],
};
const DEMO_LABEL: Record<Exclude<DemoStatus, "off">, [string, string]> = {
  running: ["Scripted demo", "No audio. Real tools, real data"],
  waiting: ["Waiting for you", "Only your click can approve"],
  done: ["Demo finished", "No audio was used"],
};

export function voiceState(voice: Voice, toolRunning: boolean): VoiceState {
  if (voice.status === "connecting") return "connecting";
  if (voice.status === "connected") return voice.speaking ? "speaking" : toolRunning || voice.awaiting ? "thinking" : "listening";
  return voice.status === "error" ? "error" : !voice.available ? "off" : "idle";
}

/** What a visitor should know before pressing the button. */
function allowanceNote(info: SessionInfo | undefined) {
  const voice = info?.voice;
  if (!info || !voice?.available) return voice ? "" : "Voice uses your microphone and ElevenLabs credits.";
  const left = `${voice.sessions_left} session${voice.sessions_left === 1 ? "" : "s"} left${info.role === "public" ? " today" : ""}`;
  return `Live voice sends your microphone audio to ElevenLabs. ${left}, up to ${voice.max_seconds} s.`;
}

const BARS = 48;

/** Bars driven by the session's actual audio. Flat when there is nothing to measure. */
function Waveform({ levels, active }: { levels: Voice["levels"]; active: boolean }) {
  const svg = useRef<SVGSVGElement>(null);
  const read = useRef(levels);
  read.current = levels;
  useEffect(() => {
    const bars = Array.from(svg.current!.children) as SVGRectElement[];
    const draw = (data: Uint8Array | null) => bars.forEach((bar, i) => {
      // Mirrored, so speech (mostly low bins) sits in the middle.
      const bin = data ? data[Math.floor((Math.abs(i - (BARS - 1) / 2) / BARS) * data.length)] / 255 : 0;
      const height = Math.max(2, bin * 32);
      bar.setAttribute("height", String(height));
      bar.setAttribute("y", String((32 - height) / 2));
    });
    draw(null);
    if (!active || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let frame = requestAnimationFrame(function tick() { draw(read.current()); frame = requestAnimationFrame(tick); });
    return () => { cancelAnimationFrame(frame); draw(null); };
  }, [active]);
  return <svg ref={svg} className="wave" viewBox={`0 0 ${BARS * 6} 32`} preserveAspectRatio="none" aria-hidden="true" data-testid="wave">
    {Array.from({ length: BARS }, (_, i) => <rect key={i} x={i * 6} y={15} width={3} height={2} rx={1.5} />)}
  </svg>;
}

function Item({ item }: { item: FeedItem }) {
  const chip = item.scripted && <span className="chip">scripted</span>;
  if (item.kind === "tool") return <li>
    <details className={`tool ${item.status}`}>
      <summary>{item.status === "running" ? <span className="spin" /> : <Icon name={item.status === "failed" ? "alert" : "chev"} className="chev" />}
        <span>{item.name}</span>{chip}<span className="res">{item.summary}</span></summary>
      <pre>{item.detail}</pre>
    </details>
  </li>;
  if (item.kind === "note") return <li className="msg"><span className="who"><Icon name="check" />{item.text} · {simTime(item.tick)}</span></li>;
  return <li className={`msg ${item.who}`}>
    <span className="who"><b>{item.who === "agent" ? "Spectre" : "You"}</b>
      {item.tick !== undefined && <span className="mono">{simTime(item.tick)}</span>}{chip}</span>
    <p>{item.text}</p>
  </li>;
}

export function VoiceRail({ voice, info, demo, items, busy, home, onVoice, onDemo, children }: {
  voice: Voice; info: SessionInfo | undefined; demo: DemoStatus; items: FeedItem[]; busy: boolean; home: boolean;
  onVoice: () => void; onDemo: () => void; children?: React.ReactNode;
}) {
  const scripted = demo !== "off";
  const toolRunning = items.some(item => item.kind === "tool" && item.status === "running");
  const state = voiceState(voice, toolRunning);
  const tone = scripted ? (demo === "running" ? "thinking" : "idle") : state;
  const [title, detail] = scripted ? DEMO_LABEL[demo] : LABEL[state];
  // Invited reviewers came to talk to it. Everyone else is offered the demo first.
  const invited = Boolean(info && info.role !== "public");
  const note = allowanceNote(info) || voice.reason || "";
  const explain = scripted ? detail : state === "error" && voice.error ? `${voice.error} ${detail}.`
    : state === "off" && voice.reason ? `${voice.reason} ${detail}.` : detail;
  const session = voice.status === "connected" || voice.status === "connecting";
  const playing = demo === "running" || demo === "waiting";
  const last = items.findLast(item => item.kind === "say");

  const talk = useRef<HTMLOListElement>(null);
  useEffect(() => { talk.current?.scrollTo({ top: talk.current.scrollHeight }); }, [items.length]);

  return <aside className="voice" aria-label="Voice assistant">
    <div className="voicehead"><h2>Assistant</h2><span className="spacer" />
      <span className={`badge ${scripted ? "" : state === "error" ? "critical" : session ? "healthy" : ""}`} data-testid="voice-mode">
        {scripted ? "Scripted" : state === "error" ? "Unavailable" : session ? "Live voice" : "Offline"}</span>
    </div>
    <div className={`stage v-${tone === "off" ? "idle" : tone}`} data-testid="stage" data-state={scripted ? `scripted-${demo}` : state}>
      <Waveform levels={voice.levels} active={voice.status === "connected"} />
      <div className="stagetext" aria-live="polite"><b>{title}</b><span>{explain}</span></div>
    </div>
    {last?.kind === "say" && <p className="said">{last.who === "agent" ? "Spectre: " : "You: "}{last.text}</p>}
    <ol className="talk" ref={talk} aria-label="Conversation" tabIndex={0}>
      {items.length ? items.map(item => <Item key={item.id} item={item} />)
        : <li className="empty">Start a session and ask:
          <ul><li>“What broke?”</li><li>“Show me the deployment change.”</li><li>“Roll it back.”</li></ul>
          It can propose a fix. It cannot approve one.</li>}
    </ol>
    {children}
    <div className={`voiceactions ${invited ? "invited" : ""}`}>
      <button className={`btn start ${session ? "on" : ""}`} disabled={(!voice.available && !session) || (busy && !session)} onClick={onVoice}>
        <Icon name={session ? "stop" : "mic"} />{session ? "End voice session" : voice.status === "error" ? "Retry voice session" : "Start voice session"}
      </button>
      {!home && <button className="btn demo" onClick={onDemo}>
        <Icon name={playing ? "stop" : "play"} />{playing ? "Stop demo" : demo === "done" ? "Replay demo" : "Play guided demo"}<small>scripted · no mic</small>
      </button>}
      {!session && state !== "off" && note && <p className="cost">{note}</p>}
    </div>
  </aside>;
}
