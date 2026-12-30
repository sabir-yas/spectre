import type { Run } from "./reducer";
import type { components } from "./schema";

export type { Run };
export type Command = "propose" | "pause" | "resume";
export type Decision = "approve" | "cancel";
export type Origin = "manual" | "voice" | "scripted";
export type Action = NonNullable<Run["action"]>;
export type Incident = NonNullable<Run["incident"]>;
export type SessionInfo = components["schemas"]["SessionInfo"];
export type Grant = components["schemas"]["Grant"];

/*
 * A production build sets "/api": same origin, so no CORS and a first-party cookie.
 * In development the API is on another port. It has to be on the page's own host name, or the
 * browser treats the session cookie as third-party and every run looks like someone else's.
 */
function apiBase() {
  const set = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";
  if (set.startsWith("/") || typeof location === "undefined") return set;
  const url = new URL(set);
  if (url.hostname === "localhost" || url.hostname === "127.0.0.1") url.hostname = location.hostname;
  return url.origin;
}

export const API_BASE = apiBase();
const TIMEOUT_MS = 8000;

export class ApiError extends Error {
  constructor(public status: number, public detail = "") { super(`API ${status}`); }
}

export async function request<T = Run>(path: string, method = "GET", body?: object): Promise<T> {
  const response = await fetch(API_BASE + path, {
    method, signal: AbortSignal.timeout(TIMEOUT_MS), cache: "no-store", credentials: "include",
    ...(body && { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }),
  });
  if (!response.ok)
    throw new ApiError(response.status, await response.json().then(b => typeof b.detail === "string" ? b.detail : "", () => ""));
  return response.status === 204 ? undefined as T : response.json();
}

/* The first call hands out the session cookie, so nothing that needs it may overtake it. */
let hello: Promise<SessionInfo> | undefined;
const session = () => {
  const asked = request<SessionInfo>("/session");
  hello = asked;
  asked.catch(() => { if (hello === asked) hello = undefined; });
  return asked;
};

export const api = {
  session,
  redeem: (token: string) => request<SessionInfo>("/invite", "POST", { token }),
  voiceSession: () => request<Grant>("/voice/sessions", "POST"),
  endVoiceSession: (id: string) => request<void>(`/voice/sessions/${id}/end`, "POST"),
  create: async (incident: Incident = 1) => {
    await (hello ?? session()).catch(() => {}); // the create itself will report a dead API
    return request("/runs", "POST", { incident });
  },
  read: (id: string) => request(`/runs/${id}`),
  command: (id: string, command: Command, origin?: Origin, action?: Action) =>
    request(`/runs/${id}/${command}`, "POST", origin && { origin, action }),
  decide: (id: string, decision: Decision, proposal_id: string) =>
    request(`/runs/${id}/${decision}`, "POST", { proposal_id }),
  streamUrl: (id: string, after: number) => {
    const url = new URL(`${API_BASE}/runs/${id}/stream?after=${after}`, location.href);
    url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
    return url.href;
  },
};
