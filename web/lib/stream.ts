/* A read-only socket that reconnects from the last applied seq. Timing here is wall-clock only:
 * pausing the simulation does not affect it, because the server keeps sending heartbeats. */
import { api } from "./api";
import type { StreamMessage } from "./reducer";

export type Connection = "connecting" | "live" | "reconnecting";

const CONNECT_TIMEOUT_MS = 2000;
const SILENCE_TIMEOUT_MS = 8000; // server heartbeat is 3 s
const MAX_BACKOFF_MS = 2000; // keeps reconnection under 3 s once the network is back
const UNKNOWN_RUN = 4404;

export function openStream(runId: string, handlers: {
  cursor: () => number;
  /** Returns true if events are missing and the stream should resubscribe. */
  message: (message: StreamMessage) => boolean;
  status: (status: Connection, attempt: number) => void;
  gone: () => void;
}): () => void {
  let socket: WebSocket | undefined;
  let watchdog: ReturnType<typeof setTimeout>;
  let retry: ReturnType<typeof setTimeout>;
  let attempts = 0;

  function drop() {
    clearTimeout(watchdog);
    clearTimeout(retry);
    if (!socket) return;
    socket.onmessage = socket.onclose = null;
    socket.close();
    socket = undefined;
  }

  function reconnect(delay: number) {
    drop();
    handlers.status("reconnecting", Math.max(attempts, 1));
    retry = setTimeout(connect, delay);
  }

  const backoff = () => reconnect(Math.min(250 * 2 ** attempts++, MAX_BACKOFF_MS));

  function arm(timeout: number) {
    clearTimeout(watchdog);
    watchdog = setTimeout(backoff, timeout);
  }

  function connect() {
    drop();
    const current = new WebSocket(api.streamUrl(runId, handlers.cursor()));
    socket = current;
    arm(CONNECT_TIMEOUT_MS);
    current.onmessage = ({ data }) => {
      arm(SILENCE_TIMEOUT_MS);
      attempts = 0;
      handlers.status("live", 0);
      if (handlers.message(JSON.parse(data))) reconnect(100);
    };
    current.onclose = ({ code }) => {
      if (code !== UNKNOWN_RUN) return backoff();
      drop();
      handlers.gone();
    };
  }

  // The server answers a new subscription with data or, within 3 s, a heartbeat.
  const online = () => { attempts = 0; connect(); };
  addEventListener("online", online);
  handlers.status("connecting", 0);
  connect();
  return () => { removeEventListener("online", online); drop(); };
}
