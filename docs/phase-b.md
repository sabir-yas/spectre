# Phase B: go-live checklist

Every step here is done by a person. Costs, limits and teardown are in [deployment.md](deployment.md).
ElevenLabs labels were read from its documentation on 2026-12-29 and may have moved.

## Live test record

2026-12-30 (UTC), from a local production build with the server's own key and both agents. Figures are from
the server's ledger and ElevenLabs' conversation records.

| Test (section 3) | Result | What was seen |
| --- | --- | --- |
| 1. Normal conversation | **Passed** | Tools ran and the dashboard followed. In a second short call the agent proposed the rollback itself, and spoken approval approved nothing |
| 2. ElevenLabs ends a long call | **Passed** | Ended at 60 s as "exceeded maximum duration"; 60 s counted; voice stayed on |
| 3. Replay after the call ended | **Passed** (one observation) | No new conversation, the first stayed at 17 s, nothing new reserved |
| 4. Replay during a live call | **Not run** | |
| 5. Token expiry | **Not run** | |
| 6. Public call is cut off | **Not run** | |

Five calls used 207 s and 1,764 credits, about 511 a minute (each conversation's `cost`, which equalled its
call charge plus its language model charge). Not exercised: the reviewer agent at 180 s (tests used 60 s),
and any call on the public agent through the app.

## 1. Create the two agents

Create `spectre-public` and `spectre-reviewer`. Give both the first message, system prompt and six client
tools (the same LLM and voice as `spectre-dev`) from [voice-setup.md](voice-setup.md) (Tools > Add Tool > **Client**, tick **Wait for response**).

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
**Leave `spectre-dev` as it is.** The app's server only reads the two new agents, so development calls neither
count against the 60 minutes nor switch voice off. It has no authentication, so keep its ID private; its
allowlist only filters browsers, and its daily limit is what bounds it.

Do not try the two new agents from the ElevenLabs dashboard after deploying: the server counts such a call
and switches voice off.

## 2. Key and billing

- [ ] New API key `spectre-server`, used by nothing else, with only the ElevenAgents permission, set to
      **Write**. With read only the token request is refused (`missing_permissions`, `convai_write`). Write
      access can also change or delete the agents.
- [ ] **Credit quota** on that key: about 31,000, which is 60 minutes at the measured rate. Its reset period,
      and whether it counts calls started with a token, are not documented.
- [ ] **IP allowlisting**: only after the server exists, with its fixed IP.
- [ ] Subscription page: **Auto Top Up** off, a monthly spend cap set in Top Up settings, no spare prepaid
      balance, and usage-based billing off if your account shows it (older accounts).
- [ ] Note the minutes and credits already used this month.

## 3. Controlled live test, on your own machine

No AWS resource is needed; voice works on `localhost` without HTTPS. **Usage:** about 5 minutes of
conversation if every replayed token is refused, at most 8.5 if all connect and you stop each at the time
shown, out of the 275 included minutes the Creator config assumes.
Minutes used here count against the server's 60 if you deploy in the same calendar month.

Once a server is live, run the remaining tests against it and set `SPECTRE_VOICE_ENABLED=false` on your own
machine. A local call on the same two agents looks unissued to the server, which switches voice off.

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

| # | Do | Pass | Voice used |
| --- | --- | --- | --- |
| 1 | Start voice, ask "What broke?", ask it to show the logs and propose a rollback, stop within 60 s | It answers, the dashboard follows, saying "yes" approves nothing. After 3 minutes `status` shows one owner call with its real length and credits, and **switch: on** | ≤ 60 s |
| 2 | Start voice and keep talking past 60 s; stop by hand at 90 s | The call is ended for you by about 75 s. **If not, stop: voice stays off** | ≤ 90 s |
| 3 | Start, talk for 10 s, stop. Type `replay = true`, press start again, stop within 60 s | No agent answers, and ElevenLabs' conversation history shows no new or longer call | 10 to 70 s |
| 4 | Type `replay = false`, start a call. In a second tab paste the snippet, set `saved` to the first tab's `saved` and `replay = true`, press start while the first call is live | Never two agents talking, and history shows one call | 60 to 120 s |
| 5 | Read the last token's expiry (below). No call | Record it: an unused token can be used until then | none |
| 6 | Private window, no invitation: paste the snippet, make one public call, keep going past 90 s; stop by hand at 105 s | Ends by about 105 s | ≤ 105 s |

For test 5, in the tab from test 3:

```js
const t = JSON.parse(saved).token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
const claims = JSON.parse(atob(t)); console.log(new Date(claims.exp * 1000), claims.video?.room);
```

If it throws, the token is not the kind expected: record that. Do not paste the token anywhere.

**Reading tests 3 and 4.** The browser SDK takes the conversation ID from the token's room name, so a replayed
token may produce a conversation with the **same ID**, which the server cannot tell from the first one. Trust
the ElevenLabs history, not only `status`. If a replay connects, public voice stays off.

If test 1 says voice is unavailable, read `docker compose logs api`: `HTTPStatusError` points to the key's
scope; `KeyError` means the token response had no `conversation_id`, which needs a small code change.

**Restore before deploying:** reviewer agent max duration **180**, concurrent calls **1**, daily limit **4**.
The server's `.env` keeps `SPECTRE_VOICE_REVIEWER_SESSION_SECONDS=180`: do not copy the laptop's `.env`.
Then reload the page (removes the snippet), compare `status` credits with the ElevenLabs usage page,
and remove `.env` if you do not want the key on this machine. `docker compose down -v` also deletes the local
ledger, so run it only when you no longer need those counts.

## 4. Go / no-go

| Gate | Go only if | If not |
| --- | --- | --- |
| **A, B. Push and CI** | done: [both jobs passed](https://github.com/sabir-yas/spectre/actions/runs/52692963123) on `a1bc409` | |
| **C. Provision** | `terraform plan` shows exactly 6 resources to add, `micro_3_0`, `ip_address_type = "ipv4"`; you have chosen about the outbound cap below | do not apply |
| **D. Deployed, voice off** | smoke test passes on the domain over HTTPS; `free -m` shows at least 250 MB available while you use it; no out-of-memory kill; web logs show no visitor address; the outbound cap and network alarm below are in place | roll back or `terraform destroy` |
| **E. Recruiter and owner voice** | tests 1 and 2 passed, and `status` shows voice on after a first call from the server | keep `SPECTRE_VOICE_ENABLED=false` |
| **F. Public voice** | tests 3, 4 and 6 passed; two different networks each get their own public session | `SPECTRE_VOICE_PUBLIC_MONTHLY_MINUTES=0` |

As of 2026-12-30, tests 1 to 3 have passed and 4 to 6 have not been run. Gate F is closed. Gate E still needs
the first call from the server.

Gates C and D are met by the [Azure deployment](deployment-azure.md), where stage 1 is live. Its first-boot
script installs the outbound cap and a power-off guard, so section 5 does not apply there, and no network alarm
is set up. The reviewer agent's limits were restored and read back the same day.

`voice off` on the server stops new tokens for all three pools at once. It does not end a call in progress or
withdraw a token already issued; for that, delete the API key and the agent (whether either cuts a live call
is untested).

## 5. Outbound cap and alarm (on the server, after the first deploy)

For the Lightsail alternative only.

Lightsail documents no spending stop or throttle, and budget emails only notify. A rate cap **prevents**: at
5 Mbit/s the server can send at most 1.7 TB in 31 days, under the 2 TB that inbound and outbound share.
Over SSH, save this as `/usr/local/sbin/spectre-shape.sh` and `chmod 755` it:

```sh
#!/bin/sh
set -e
dev=$(ip -o route show default | awk '{print $5; exit}')
tc qdisc del dev "$dev" root 2>/dev/null || true
tc qdisc add dev "$dev" root handle 1: htb default 1
tc class add dev "$dev" parent 1: classid 1:1 htb rate 5mbit
tc qdisc add dev "$dev" parent 1:1 fq_codel
```

and this as `/etc/systemd/system/spectre-shape.service`, so it survives a reboot:

```ini
[Unit]
Description=Cap outbound traffic at 5 Mbit/s
After=network-online.target
Wants=network-online.target

[Service]
Type=oneshot
RemainAfterExit=yes
ExecStart=/usr/local/sbin/spectre-shape.sh

[Install]
WantedBy=multi-user.target
```

then `sudo systemctl daemon-reload && sudo systemctl enable --now spectre-shape`, and check with
`tc class show dev ens5` (use the server's interface name if different). The script was run in a container,
where the cap measured 4.75 Mbit/s; it has not run on Lightsail. A first visit is 440 KiB, under a second at
this rate. Someone downloading flat out would slow the site for others, but not raise the bill. It does not
cap inbound traffic, so a deliberate flood could still use up the allowance.

**Alarm (notifies only):** Lightsail console > the instance > Metrics > Outgoing network traffic > Add alarm:
more than 100 MB per 5 minutes for 1 hour, by email.

## 6. Accepted risks

Read these before gate C. Each is open by choice, not fixed.

| Risk | What could happen | What limits it |
| --- | --- | --- |
| **Outbound traffic has no ceiling until section 5 is done** | Someone downloading in a loop passes the 2 TB allowance, then $0.09/GB | The cap and alarm above; delete the instance |
| Token reuse is undocumented, and a reused token may be invisible to the server | Calls outside the ledger, possibly never counted | One replay after a call ended started nothing (test 3); during a live call is untested (test 4). Agent max duration, concurrency and daily limits (whether replays count toward them is untested); key credit quota; no auto top-up |
| The server's key has write access | Whoever holds it can turn an agent's authentication off or raise its limits | Kept only in the server's `.env`; IP allowlist; revoke it |
| Public voice can be used up | 3 addresses end it for a day, 13 for the month | Recruiter and owner time is separate; the guided demo is unaffected |
| Two public tokens can hold both lines | Recruiters wait up to two minutes, a few times a day | Per-agent concurrency limit |
| The sandbox can be filled | 13 addresses holding streams open block new runs for up to 30 minutes | Restart the API |
| A call may overrun by 15 s without switching voice off | A cap is passed by the overruns of the last calls not yet confirmed. They do not pile up: every confirmed second counts before the next grant | No safety margin is reserved: even 10 s would cost the tenth recruiter session |
| Calls on these two agents made outside the app | They come out of the shared 60 minutes, so a pool can find less than its share | Keep the key and agent access to yourself |
| Replacing the instance loses the ledger | Invitations and per-pool counts reset; the monthly total is read back from ElevenLabs | Read every `terraform plan` for "must be replaced" |
| A full database outage at startup | The API does not start, so the dashboard is down too | It is a local file; restart, or restore the volume |
| Language model charges | Not covered by the minute caps | Key quota, spend cap |
