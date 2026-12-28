/* The conversation panel. It only ever holds things that happened: real transcripts from the
 * voice session, labelled script lines from the demo, tool calls, and the user's own approval. */
import { useRef, useState } from "react";

export type FeedItem = { id: number; scripted: boolean } & (
  | { kind: "say"; who: "agent" | "you"; text: string; tick?: number }
  | { kind: "tool"; name: string; status: "running" | "done" | "failed"; summary: string; detail: string }
  | { kind: "note"; text: string; tick: number });

const LIMIT = 100;

export function useFeed() {
  const [items, setItems] = useState<FeedItem[]>([]);
  const next = useRef(0);
  const add = (item: DistributiveOmit<FeedItem, "id">) => {
    const id = ++next.current;
    setItems(list => [...list, { ...item, id } as FeedItem].slice(-LIMIT));
    return id;
  };
  // Every function here is safe to call from a closure captured at session start.
  return {
    items,
    clear: () => setItems([]),
    say: (who: "agent" | "you", text: string, scripted = false, tick?: number) => { add({ kind: "say", who, text, tick, scripted }); },
    note: (text: string, tick: number) => { add({ kind: "note", text, tick, scripted: false }); },
    begin: (name: string, scripted: boolean) => {
      const id = add({ kind: "tool", name, status: "running", summary: "running", detail: "", scripted });
      return (summary: string, detail: string, failed = false) => setItems(list => list.map(item =>
        item.id === id && item.kind === "tool" ? { ...item, status: failed ? "failed" : "done", summary, detail } : item));
    },
  };
}
export type Feed = ReturnType<typeof useFeed>;
type DistributiveOmit<T, K extends keyof never> = T extends unknown ? Omit<T, K> : never;
