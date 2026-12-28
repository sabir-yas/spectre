import localFont from "next/font/local";
import "./style.css";

const sans = localFont({ src: "./fonts/geist-latin.woff2", variable: "--sans", weight: "100 900" });
const mono = localFont({ src: "./fonts/geist-mono-latin.woff2", variable: "--mono", weight: "100 900" });

export const metadata = { title: "Spectre · Incident lab" };
export const viewport = { themeColor: "#09090B" };

export default function Layout({ children }: { children: React.ReactNode }) {
  return <html lang="en" className={`${sans.variable} ${mono.variable}`}><body>{children}</body></html>;
}
