/* The evaluation endpoints, which exist only when the API runs with SPECTRE_EVAL=1. */
import { request } from "./api";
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

const call = <T>(path: string, method = "GET", body?: object) => request<T>(`/evals${path}`, method, body);

export const evals = {
  cases: () => call<Case[]>("/cases"),
  overview: () => call<Overview>("/results"),
  detail: (id: string) => call<Detail>(`/results/${encodeURIComponent(id)}`),
  upload: (trace: Upload) => call<Result>("/traces", "POST", trace),
  review: (id: string, check: string, review: Review) =>
    call<Result>(`/traces/${id}/review/${encodeURIComponent(check)}`, "PUT", review),
};
