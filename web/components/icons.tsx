const paths = {
  overview: "M2 2h5v5H2zM9 2h5v5H9zM2 9h5v5H2zM9 9h5v5H9z",
  logs: "M3 4h10M3 8h10M3 12h6",
  diff: "M5 3v6M2 6h6M8 12h6",
  clock: "M8 2a6 6 0 100 12A6 6 0 008 2zM8 5v3l2 2",
  pause: "M5 3v10M11 3v10",
  play: "M5 3l8 5-8 5z",
  stop: "M4 4h8v8H4z",
  mic: "M8 2a2 2 0 012 2v4a2 2 0 01-4 0V4a2 2 0 012-2zM4 8a4 4 0 008 0M8 12v2",
  chev: "M6 3l5 5-5 5",
  alert: "M8 2l6.5 11.5h-13zM8 6.5v3M8 11.6v.1",
  check: "M3 8.5l3 3 7-7",
  shield: "M8 2l5 2v4c0 3-2 5-5 6-3-1-5-3-5-6V4z",
  recover: "M13 8a5 5 0 11-1.6-3.7M13 2v3h-3",
  dot: "M8 6.5a1.5 1.5 0 100 3 1.5 1.5 0 000-3z",
};
export type IconName = keyof typeof paths;

export const Icon = ({ name, className = "" }: { name: IconName; className?: string }) =>
  <svg className={`i ${className}`} viewBox="0 0 16 16" aria-hidden="true"><path d={paths[name]} /></svg>;

export const statusIcon = (status: string): IconName =>
  status === "healthy" || status === "recovered" ? "check" : status === "recovering" ? "recover"
    : status === "mitigated" ? "shield" : "alert";

export const Logo = () => <svg width="22" height="22" viewBox="0 0 22 22" fill="none" aria-hidden="true">
  <rect x=".5" y=".5" width="21" height="21" rx="5" stroke="#3F3F46" />
  <path d="M5 13h2.5l2-7 3 10 2-6H17" stroke="#FAFAFA" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
  <path d="M5 16.5h6" stroke="#A78BFA" strokeWidth="1.6" strokeLinecap="round" />
</svg>;
