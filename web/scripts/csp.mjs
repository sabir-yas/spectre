/* Writes the Content-Security-Policy for a static export. Next puts small inline scripts in every
 * page; each is allowed by its hash, so nothing else inline can run. Run after every build. */
import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const root = process.argv[2] ?? "out";
const hashes = new Set();
for (const name of readdirSync(root, { recursive: true }))
  if (name.endsWith(".html"))
    for (const [, attributes, body] of readFileSync(join(root, name), "utf8").matchAll(/<script([^>]*)>([\s\S]*?)<\/script>/g))
      if (body && !/\ssrc=/.test(attributes)) hashes.add(`'sha256-${createHash("sha256").update(body).digest("base64")}'`);
if (!hashes.size) throw new Error(`no inline scripts found under ${root}: is this a static export?`);

// The voice SDK loads audio worklets from blob: URLs, and in some browsers one resampler from jsdelivr.
const worklet = "https://cdn.jsdelivr.net/npm/@alexanderolsen/libsamplerate-js@2.1.2/dist/libsamplerate.worklet.js";
const voice = ["api.elevenlabs.io", "livekit.rtc.elevenlabs.io"].flatMap(host => [`https://${host}`, `wss://${host}`]);
const policy = [
  "default-src 'self'",
  `script-src 'self' ${[...hashes].sort().join(" ")} 'wasm-unsafe-eval' blob: ${worklet}`,
  "style-src 'self' 'unsafe-inline'", // React style attributes
  "img-src 'self' data:",
  `connect-src 'self' ${voice.join(" ")}`,
  "media-src 'self' blob:",
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ");
console.log(`header Content-Security-Policy "${policy}"`);
