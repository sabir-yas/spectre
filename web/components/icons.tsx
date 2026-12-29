// One family: 24px grid, 1.6 stroke, round joins.
const paths = {
  incidents: "M12 3 2.5 20h19L12 3Zm0 6.5v5m0 3v.01",
  overview: "M3 3h7v7H3zm11 0h7v7h-7zM3 14h7v7H3zm11 0h7v7h-7z",
  logs: "M4 6h16M4 12h16M4 18h10",
  diff: "M7 3v12m0 0-3-3m3 3 3-3M17 21V9m0 0-3 3m3-3 3 3",
  clock: "M12 7v5l3 2M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z",
  evals: "M9 11l3 3 8-9M20 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h11",
  collapse: "M4 4h16v16H4zM9 4v16",
  pause: "M8 5v14M16 5v14",
  play: "M7 4v16l13-8z",
  stop: "M7 7h10v10H7z",
  mic: "M12 3a3 3 0 0 0-3 3v5a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3ZM5 11a7 7 0 0 0 14 0M12 18v3",
  chev: "m9 6 6 6-6 6",
  arrow: "M5 12h14m-6-6 6 6-6 6",
  alert: "M12 3 2.5 20h19L12 3Zm0 6.5v5m0 3v.01",
  check: "M5 12l5 5 9-10",
  shield: "M12 3 4 6v6c0 5 3.5 8 8 9 4.5-1 8-4 8-9V6l-8-3Z",
  recover: "M20 12a8 8 0 1 1-2.6-5.9M20 3v4h-4",
  dot: "M12 10a2 2 0 1 0 0 4 2 2 0 0 0 0-4Z",
};
export type IconName = keyof typeof paths;

export const Icon = ({ name, className = "" }: { name: IconName; className?: string }) =>
  <svg className={`i ${className}`} viewBox="0 0 24 24" aria-hidden="true"><path d={paths[name]} /></svg>;

export const statusIcon = (status: string): IconName =>
  status === "healthy" || status === "recovered" ? "check" : status === "recovering" ? "recover"
    : status === "mitigated" ? "shield" : "alert";

/** The mark: a signal that fades as it goes, a trace left by something that passed. */
export const Logo = () => <svg className="logo" width="24" height="24" viewBox="0 0 24 24" aria-hidden="true">
  <rect x="2" y="9" width="3" height="6" rx="1.5" /><rect x="7" y="3" width="3" height="18" rx="1.5" />
  <rect x="12" y="6" width="3" height="12" rx="1.5" opacity=".62" /><rect x="17" y="9" width="3" height="6" rx="1.5" opacity=".34" />
  <rect x="21.5" y="11" width="1.5" height="2" rx=".75" opacity=".2" />
</svg>;
