/* What is on screen. Buttons and agent tools both drive it through these functions. */
import { useEffect, useState } from "react";
import type { components } from "./schema";

export type Tab = "logs" | "diff" | "timeline";
export type View = "overview" | "evidence" | "voice";
export type Service = components["schemas"]["LogLine"]["service"];
export type Filter = { service: Service | ""; query: string; errorsOnly: boolean };
export type Target = Service | "logs" | "diff" | "approval";

export const SERVICES: Service[] = ["api-gateway", "checkout", "payments", "database"];
const NO_FILTER: Filter = { service: "", query: "", errorsOnly: false };
const FOCUS_MS = 2600;

export function useUi() {
  const [tab, setTab] = useState<Tab>("logs");
  const [view, setView] = useState<View>("overview");
  const [filter, setFilter] = useState<Filter>(NO_FILTER);
  const [cursor, setCursor] = useState<number>();
  const [focus, setFocus] = useState<{ target: Target; n: number }>();

  useEffect(() => {
    if (!focus) return;
    const timer = setTimeout(() => setFocus(undefined), FOCUS_MS);
    return () => clearTimeout(timer);
  }, [focus]);

  // Every member below is stable or a setter, so tools captured at session start stay correct.
  return {
    tab, view, filter, cursor, focus: focus?.target,
    setView, setFilter, setCursor,
    show: (next: Tab) => { setTab(next); setView("evidence"); },
    highlight: (target: Target) => setFocus(previous => ({ target, n: (previous?.n ?? 0) + 1 })),
    reset: () => { setTab("logs"); setView("overview"); setFilter(NO_FILTER); setCursor(undefined); setFocus(undefined); },
  };
}
export type Ui = ReturnType<typeof useUi>;
