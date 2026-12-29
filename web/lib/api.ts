import type { Run } from "./reducer";

export type { Run };
export type Command = "propose" | "pause" | "resume";
export type Decision = "approve" | "cancel";
export type Origin = "manual" | "voice" | "scripted";
export type Action = NonNullable<Run["action"]>;
export type Incident = NonNullable<Run["incident"]>;

export const API_BASE = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";
const base = API_BASE;
const TIMEOUT_MS = 8000;

export class ApiError extends Error {
  constructor(public status: number) { super(`API ${status}`); }
}

async function request(path: string, method = "GET", body?: object): Promise<Run> {
  const response = await fetch(base + path, {
    method, signal: AbortSignal.timeout(TIMEOUT_MS), cache: "no-store",
    ...(body && { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }),
  });
  if (!response.ok) throw new ApiError(response.status);
  return response.json();
}

export const api = {
  create: (incident: Incident = 1) => request("/runs", "POST", { incident }),
  read: (id: string) => request(`/runs/${id}`),
  command: (id: string, command: Command, origin?: Origin, action?: Action) =>
    request(`/runs/${id}/${command}`, "POST", origin && { origin, action }),
  decide: (id: string, decision: Decision, proposal_id: string) =>
    request(`/runs/${id}/${decision}`, "POST", { proposal_id }),
  streamUrl: (id: string, after: number) => `${base.replace(/^http/, "ws")}/runs/${id}/stream?after=${after}`,
};
