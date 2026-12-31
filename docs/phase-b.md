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
count against the 60 minutes nor switch voice off. It has no authentication, so keep its ID private.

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

`status` below means `docker compose exec api python -m api.admin voice status`.

| # | Check | Pass | Voice used |
| --- | --- | --- | --- |
| 1 | A normal conversation: what broke, the logs, a rollback proposal | It answers, the dashboard follows, saying "yes" approves nothing. `status` then shows one owner call with its real length, and **switch: on** | ≤ 60 s |
| 2 | A call that runs past the agent's maximum | ElevenLabs ends it, without help from the browser | ≤ 90 s |
| 3 | A token cannot be used again after its call ended | No new or longer conversation in ElevenLabs' history | ≤ 70 s |
| 4 | Nor while its call is live | One conversation in the history, never two agents talking | ≤ 120 s |
| 5 | When an unused token expires | The expiry is recorded | none |
| 6 | A public call is cut off at its limit, without help from the browser | It ends by about 105 s | ≤ 105 s |

The step-by-step procedure is kept out of the repository. Public voice stays off unless 3, 4 and 6 pass.

If test 1 says voice is unavailable, read `docker compose logs api`: `HTTPStatusError` points to the key's
scope; `KeyError` means the token response had no `conversation_id`, which needs a small code change.

**Restore before deploying:** reviewer agent max duration **180**, concurrent calls **1**, daily limit **4**.
The server's `.env` keeps `SPECTRE_VOICE_REVIEWER_SESSION_SECONDS=180`: do not copy the laptop's `.env`.
Then reload the page, compare `status` credits with the ElevenLabs usage page,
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
this rate. Heavy downloading slows the site rather than raising the bill. It does not cap inbound traffic.

**Alarm (notifies only):** Lightsail console > the instance > Metrics > Outgoing network traffic > Add alarm:
more than 100 MB per 5 minutes for 1 hour, by email.

## 6. Accepted risks

Read these before gate C. Each is open by choice, not fixed.

| Risk | What could happen | What limits it |
| --- | --- | --- |
| **Outbound traffic has no ceiling until section 5 is done** | Traffic past the 2 TB allowance is charged | The cap and alarm above; delete the instance |
| Token lifetime and reuse are not documented by ElevenLabs | Voice used outside the server's count | Public voice stays closed until tests 3 to 6 pass; agent duration, concurrency and daily limits; key credit quota; no auto top-up |
| The server's key has write access | Whoever holds it can turn an agent's authentication off or raise its limits | Kept only in the server's `.env`; IP allowlist; revoke it |
| Voice allowances are shared and finite | Public voice can run out for the day or month | Recruiter and owner time is separate; the guided demo is unaffected |
| Two public tokens can hold both lines | Recruiters wait up to two minutes, a few times a day | Per-agent concurrency limit |
| Run capacity is shared and finite | New visitors can be turned away for a while | Per-visitor and per-address limits; runs expire |
| A call may overrun by 15 s without switching voice off | A cap is passed by the overruns of the last calls not yet confirmed. They do not pile up: every confirmed second counts before the next grant | No safety margin is reserved: even 10 s would cost the tenth recruiter session |
| Calls on these two agents made outside the app | They come out of the shared 60 minutes, so a pool can find less than its share | Keep the key and agent access to yourself |
| Replacing the instance loses the ledger | Invitations and per-pool counts reset; the monthly total is read back from ElevenLabs | Read every `terraform plan` for "must be replaced" |
| A full database outage at startup | The API does not start, so the dashboard is down too | It is a local file; restart, or restore the volume |
| Language model charges | Not covered by the minute caps | Key quota, spend cap |
