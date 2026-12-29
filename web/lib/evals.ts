/* The evaluation endpoints, which exist only when the API runs with SPECTRE_EVAL=1. */
import { API_BASE, ApiError } from "./api";
import type { components } from "./schema";

type S = components["schemas"];
export type Case = S["Case"];
export type Result = S["Result"];
export type Overview = S["Overview"];
export type Detail = S["Detail"];
export type Entry = S["Entry"];
export type Upload = S["TraceUpload"];
export type Review = S["Review"];
export type Outcome = Result["outcome"];

async function request<T>(path: string, method = "GET", body?: object): Promise<T> {
  const response = await fetch(`${API_BASE}/evals${path}`, {
    method, signal: AbortSignal.timeout(8000), cache: "no-store",
    ...(body && { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }),
  });
  if (!response.ok) throw new ApiError(response.status);
  return response.json();
}

export const evals = {
  cases: () => request<Case[]>("/cases"),
  overview: () => request<Overview>("/results"),
  detail: (id: string) => request<Detail>(`/results/${encodeURIComponent(id)}`),
  upload: (trace: Upload) => request<Result>("/traces", "POST", trace),
  review: (id: string, check: string, review: Review) =>
    request<Result>(`/traces/${id}/review/${encodeURIComponent(check)}`, "PUT", review),
};
