# Phase B: go-live checklist

Every step here is done by a person. Costs, limits and teardown are in [deployment.md](deployment.md).
ElevenLabs labels were read from its documentation on 2026-12-29 and may have moved.

## 1. Configure the two agents

Create `spectre-public` and `spectre-reviewer`. Give both the first message, system prompt and six client
tools from [voice-setup.md](voice-setup.md) (Tools > Add Tool > **Client**, tick **Wait for response**).

| Where | Setting | Public | Reviewer |
| --- | --- | --- | --- |
| Security tab | Authentication (`platform_settings.auth.enable_auth`) | **on** | **on** |
| Security tab | Allowlist | empty (the docs say not to combine it with authentication) | empty |
| Security tab | Overrides, every toggle | off (the default) | off |
| Security tab > Limits | Concurrent calls (`agent_concurrency_limit`) | 1 | 1 |
| Security tab > Limits | Daily call limit (`daily_limit`) | 3 | 4 |
| Security tab > Limits | **Enable bursting** | off (bursts bill double) | off |
| Security tab > Limits | **Enable call queuing** | **off** (on by default for new agents) | off |
| Advanced tab > Call limits | **Max conversation duration** | 90 | 180 |
| Advanced tab | Silence before ending the call | 30 s | 30 s |
| Advanced tab > Data Retention | Days (unlimited by default) | 30 | 30 |
| Advanced tab > Privacy Settings | Audio saving | off | off |
| Advanced tab > Client Events | Same list as the development agent, which works with the app | | |

Keep retention at 30 days or more: the server reads this month's conversations to check its count.
Turn off, or delete, the development agent: it has no authentication.

## 2. Key and billing

- [ ] New API key `spectre-server`, used by nothing else. **Scope restriction**: only the ElevenAgents
      (conversational AI) permissions. The documentation does not name what the token and conversation
      endpoints need: start with read only and widen if the test below says voice is unavailable.
- [ ] **Credit quota** on that key. Start low; after test 1 set it to about 60 minutes at the measured
      credits per minute. Its reset period, and whether it counts calls started with a token, are not documented.
- [ ] **IP allowlisting**: only after the server exists, with its fixed IP.
- [ ] Subscription page: **Auto Top Up** off, a monthly spend cap set in Top Up settings, no spare prepaid
      balance, and usage-based billing off if your account shows it (older accounts).
- [ ] Note the minutes and credits already used this month.

## 3. Controlled live test, on your own machine

Uses about five minutes of voice and no AWS resource. Voice works on `localhost` without HTTPS.

Setup:

1. Copy `deploy/creator.env.example` to `.env` in the repository root and fill in the key and agent IDs.
   Git and Docker both ignore it.
2. For the test only, set the reviewer agent's daily limit to 20, its **concurrent calls to 2** (otherwise
   test 4 fails for the wrong reason) and its max duration to **60**, with
   `SPECTRE_VOICE_REVIEWER_SESSION_SECONDS=60` in `.env`.
3. `docker compose up -d --build --wait`, then
   `docker compose exec api python -m api.admin invite --owner` and open the link.

In the page's developer console, paste this. It keeps the browser from hanging up by itself, and can replay a
token:

```js
const realTimeout = window.setTimeout, realFetch = window.fetch;
window.setTimeout = (f, ms, ...a) => (ms > 55000 ? 0 : realTimeout(f, ms, ...a));
var saved, replay = false;
window.fetch = async (url, options) => {
  if (!String(url).endsWith("/voice/sessions")) return realFetch(url, options);
  if (replay) return new Response(saved, { status: 201, headers: { "Content-Type": "application/json" } });
  const response = await realFetch(url, options);
  saved = await response.clone().text();
  return response;
};
```

`status` below means `docker compose exec api python -m api.admin voice status`.

| # | Do | Pass |
| --- | --- | --- |
| 1 | Start voice, ask "What broke?", ask it to show the logs and propose a rollback, stop | It answers, the dashboard follows, saying "yes" approves nothing. After 3 minutes `status` shows one owner call with its real length and credits, and **switch: on** |
| 2 | Start voice and keep talking past 60 s | The call is ended for you by about 75 s. **If not, stop: voice stays off** |
| 3 | Start, talk for 10 s, stop. Type `replay = true`, press start again | The second connection fails |
| 4 | Start a call with `replay = false`. In a second tab paste the snippet, set `saved` to the first tab's `saved` and `replay = true`, press start while the first call is live | The second connection fails |
| 5 | In a new tab: `const t = await (await fetch("/api/voice/sessions", {method: "POST"})).text()`. Wait 15 minutes, then paste the snippet, `saved = t; replay = true`, press start | Record whether it connects: this is how long an unused token lasts |
| 6 | Private window, no invitation: one public call, kept going past 90 s with the snippet | Ends by about 105 s |

If tests 3 or 4 connect, `status` should show within a few minutes that voice switched itself off.

Afterwards: restore the reviewer agent to 180 s, 1 concurrent call and a daily limit of 4, `status`, compare its credits with the
ElevenLabs usage page, `docker compose down -v`, and remove `.env` if you do not want the key on this machine.

## 4. Go / no-go

| Gate | Go only if | If not |
| --- | --- | --- |
| **A. Push** | you approve it | |
| **B. CI** | both jobs pass on GitHub | fix before anything else |
| **C. Provision** | `terraform plan` shows exactly 6 resources to add, `micro_3_0`, `ip_address_type = "ipv4"`; you accept the bandwidth risk below | do not apply |
| **D. Deployed, voice off** | smoke test passes on the domain over HTTPS; `free -m` shows at least 250 MB available while you use it; no out-of-memory kill; web logs show no visitor address | roll back or `terraform destroy` |
| **E. Recruiter and owner voice** | tests 1 and 2 passed, and `status` shows voice on after a first call from the server | keep `SPECTRE_VOICE_ENABLED=false` |
| **F. Public voice** | tests 3 and 4 failed to connect, and test 6 passed; two different networks each get their own public session | `SPECTRE_VOICE_PUBLIC_MONTHLY_MINUTES=0` |

Stop everything at any time: `voice off` on the server, then delete the API key in ElevenLabs.

## 5. Accepted risks

Read these before gate C. Each is open by choice, not fixed.

| Risk | What could happen | What limits it |
| --- | --- | --- |
| **Outbound traffic has no ceiling.** Static files are not rate limited; one address may make 120 API requests a minute | Someone downloading in a loop passes the 2 TB allowance, then $0.09/GB. Budget emails arrive late and stop nothing | Watch the instance's network graph; add a Lightsail alarm on outbound network; delete the instance. A hard stop would mean shaping the server's network to about 6 Mbit/s |
| Token reuse is undocumented | Spend outside the ledger until the call ends and is seen | Tests 3 and 4; daily call limits (3 × 90 s and 4 × 180 s, about 16 minutes a day); key credit quota |
| Public voice can be used up | 3 addresses end it for a day, 13 for the month | Recruiter and owner time is separate; the guided demo is unaffected |
| Two public tokens can hold both lines | Recruiters wait up to two minutes, a few times a day | Per-agent concurrency limit |
| The sandbox can be filled | 13 addresses holding streams open block new runs for up to 30 minutes | Restart the API |
| A call may overrun by 15 s unnoticed | Monthly total passed by the overrun of calls in flight | Agent max duration |
| Replacing the instance loses the ledger | Invitations and per-pool counts reset; the monthly total is read back from ElevenLabs | Read every `terraform plan` for "must be replaced" |
| A full database outage at startup | The API does not start, so the dashboard is down too | It is a local file; restart, or restore the volume |
| Language model charges | Not covered by the minute caps | Key quota, spend cap |
