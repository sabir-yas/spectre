import { expect, test } from "@playwright/test";
import { diagnose, sanitize } from "../lib/voice";

test("tells the failure causes apart", () => {
  const kind = (message: string, context?: object) => diagnose(message, context).kind;
  expect(kind("Permission denied", { name: "NotAllowedError" })).toBe("microphone");
  expect(kind("Requested device not found", { name: "NotFoundError" })).toBe("microphone");
  expect(kind("Failed to fetch conversation token for agent x: Your agent has authentication enabled")).toBe("authentication");
  expect(kind("Failed to fetch conversation token for agent x: ElevenLabs API returned 403 Forbidden")).toBe("allowlist");
  expect(kind("Server error: origin not in allowlist")).toBe("allowlist");
  expect(kind("Failed to fetch conversation token for agent x: Failed to fetch")).toBe("network");
  expect(kind("could not establish pc connection", { name: "ConnectionError" })).toBe("webrtc");
  expect(kind("LiveKit room disconnected: JOIN_FAILURE")).toBe("webrtc");
  expect(kind("something odd")).toBe("unknown");
});

test("removes identifiers and tokens before anything is shown", () => {
  const out = sanitize("agent_abc123 conv_9zz wss://host/rtc?access_token=eyJab.cd.ef bearer eyJhbGci.x.y sk_1234567890ab");
  for (const secret of ["abc123", "9zz", "access_token", "eyJ", "1234567890"]) expect(out).not.toContain(secret);
});
