"use client";
/* Where an invitation link lands. The token is after "#", so no server or log ever sees the link
 * with it, and it is taken out of the address bar before anything else happens. Opening the link
 * spends nothing, so a mail scanner that follows it uses up nothing. */
import { useEffect, useRef, useState } from "react";
import { api, ApiError, type SessionInfo } from "../../lib/api";

export default function Invite() {
  const [info, setInfo] = useState<SessionInfo>();
  const [problem, setProblem] = useState("");
  const asked = useRef(false);

  useEffect(() => {
    if (asked.current) return;
    asked.current = true;
    const token = location.hash.slice(1);
    history.replaceState(null, "", location.pathname);
    if (!token) return setProblem("This page needs an invitation link.");
    api.redeem(token).then(setInfo, error => setProblem(error instanceof ApiError && error.detail
      ? error.detail : "The invitation could not be checked. Open the link again in a moment."));
  }, []);

  const voice = info?.voice;
  return <main className="notice">
    <h1>Spectre</h1>
    <p role="status">{problem || (!info ? "Checking your invitation…"
      : voice?.available ? `Reviewer access is ready: ${voice.sessions_left} voice sessions of up to ${voice.max_seconds / 60} minutes.`
      : `Invitation accepted. ${voice?.reason} The dashboard and guided demo work without it.`)}</p>
    <a className="btn primary" href="/">Open the dashboard</a>
  </main>;
}
