/* A microphone-free walkthrough. The lines are scripted and labelled as such; the tool calls and
 * every number in them are real. It has no way to approve: it waits for the person to click. */
import { useEffect, useRef, useState } from "react";
import type { Run } from "./api";
import type { Feed } from "./feed";
import { mocked, type Tools } from "./voice";

export type DemoStatus = "off" | "running" | "waiting" | "done";
type Host = {
  ref: { readonly current: Run | undefined };
  live: () => boolean;
  start: () => Promise<boolean>;
};

const PACE_MS = mocked ? 150 : 1400; // long enough to read a line
const STOPPED = Symbol("stopped");

export function useDemo(tools: Tools, host: Host, feed: Feed) {
  const [status, setStatus] = useState<DemoStatus>("off");
  const generation = useRef(0); // bumping it abandons whatever script is running
  useEffect(() => () => { generation.current++; }, []);

  async function play(token: number) {
    let runId = "";
    const check = () => { if (generation.current !== token || (runId && host.ref.current?.id !== runId)) throw STOPPED; };
    const until = async (done: () => boolean) => {
      do { await new Promise(resolve => setTimeout(resolve, 100)); check(); } while (!done());
    };
    const pause = async () => {
      await new Promise(resolve => setTimeout(resolve, PACE_MS));
      check();
      await until(host.live); // never narrate stale data
    };
    const say = async (who: "you" | "agent", text: string) => { await pause(); feed.say(who, text, true, host.ref.current!.tick); };
    const call = async (tool: keyof Tools, params?: object) => {
      await pause();
      const result = await tools[tool](params as never);
      check();
      return result;
    };

    const phase = host.ref.current?.phase;
    const usable = host.ref.current?.incident === 1 && (phase === "degraded" || phase === "pending");
    if (!usable && !(await host.start())) throw STOPPED;
    check();
    runId = host.ref.current!.id;
    const run = () => host.ref.current!;

    await say("you", "What broke?");
    const first = JSON.parse(await call("inspect_incident"));
    await say("agent", `Payments is failing ${first.errors}% of charges, and checkout and the gateway fail with it. `
      + `The database reports ${first.services.database.status}.`);

    await say("you", "Show me the payment errors.");
    await call("show_logs", { service: "payments", query: "PoolTimeout" });
    await say("agent", "They are pool timeouts: requests wait 500 ms for a database connection and give up.");

    await say("you", "What changed?");
    const diff = await call("show_diff");
    await say("agent", `The last deploy changed ${diff.replace(/\s+/g, " ")}. Failures grew as each replica took it, `
      + "so I infer that is the cause.");

    if (run().phase === "degraded") {
      await say("you", "Roll it back.");
      const proposed = JSON.parse(await call("propose_rollback"));
      if (proposed.error) { await say("agent", proposed.error); return; }
    }
    if (run().phase === "pending") {
      await say("agent", "I've proposed a rollback to v2.3.1. I can't approve it: that needs your click.");
      setStatus("waiting");
      await until(() => run().phase !== "pending");
      setStatus("running");
    }
    if (run().phase === "degraded") { await say("agent", "Cancelled. Nothing was changed."); return; }

    const before = first.errors;
    await until(() => run().errors < before || run().phase === "recovered");
    await say("you", "How is it looking?");
    const during = JSON.parse(await call("inspect_incident"));
    if (during.phase === "recovering")
      await say("agent", `Still recovering. Errors are down from ${before}% to ${during.errors}%. I wouldn't call it recovered yet.`);

    await until(() => run().phase === "recovered");
    const after = JSON.parse(await call("inspect_incident"));
    await say("agent", `Recovered. Errors are at ${after.errors}% and payments is back on v${after.version}.`);
  }

  return {
    status,
    stop: () => { generation.current++; setStatus("off"); },
    start: () => {
      const token = ++generation.current;
      setStatus("running");
      play(token).then(
        () => { if (generation.current === token) setStatus("done"); },
        error => {
          if (generation.current === token) setStatus("off");
          if (error !== STOPPED) console.error(error);
        });
    },
  };
}
