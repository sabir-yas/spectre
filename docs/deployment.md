# Deployment

One small server, two containers, no managed services. Nothing here has been deployed yet.

The initial deployment is planned on Azure for Students: [deployment-azure.md](deployment-azure.md). The cost,
terraform and deploy sections below are the AWS alternative.

```
browser ── HTTPS ──> Caddy ──┬── static web app (files)
   │                         └── /api/* ──> FastAPI (one process) ──> SQLite (quotas, invitations)
   └── WebRTC ──> ElevenLabs                    └── token and usage calls ──> ElevenLabs
```

## Try the production build locally

```bash
docker compose up --build      # http://localhost:8088
```

No account, key or database server. Live voice is off; the guided demo and manual controls work.
`SPECTRE_PORT` in `.env` changes the port. `node web/scripts/smoke.mjs` (after `npm ci --prefix web` and
`npx --prefix web playwright install chromium`) drives the running stack like a visitor.

## Cost

Prices read on 2026-12-30 from [the Lightsail pricing page](https://aws.amazon.com/lightsail/pricing/) and
[FAQ](https://aws.amazon.com/lightsail/faq/). Check them again before provisioning.

| Item | Monthly |
| --- | --- |
| Lightsail `micro_3_0`: 1 GB RAM, 2 vCPU, 40 GB SSD, 2 TB transfer, one public IPv4 | $7.00 |
| Static IP while attached to the instance | $0 |
| AWS Budgets notifications | $0 |
| Registry, database, load balancer, NAT gateway, monitoring | not used |
| **Expected total** | **$7.00 plus tax** |

Automatic HTTPS needs a domain name. A `.com` was $11.81 a year and a `.dev` $12.87 on
[Porkbun's list](https://porkbun.com/products/domains) (undated); a free subdomain service also works. With a
domain that is about $96 a year before tax, and $84 without. Lightsail's own DNS zones are included; a Route 53
hosted zone would add $0.50 a month. The ElevenLabs subscription is separate.

### What could make it more

| Cause | Charge | Avoid by |
| --- | --- | --- |
| Outbound traffic past the 2 TB allowance, which inbound traffic also uses up | $0.09/GB (US East) | see estimate below |
| Snapshots, manual or automatic | $0.05/GB-month | leaving automatic snapshots off |
| A static IP left unattached for over an hour | $0.005/h | releasing it with the instance |
| A **stopped** instance | full price | deleting it, not stopping it |
| A second instance, extra disk or load balancer | their own price | not creating them |

A visitor watching a live run receives about 2.4 KiB/s before compression (measured, see
[performance.md](performance.md)), so ten minutes is under 2 MB and the allowance covers several hundred
thousand such visits. **That is an estimate for honest visitors: nothing caps what someone downloading in a
loop can pull** (static files are not rate limited). A server rate cap that prevents it is in [phase-b.md](phase-b.md).

### Credits and free tier

[AWS Free Tier](https://aws.amazon.com/free/) gives new accounts $100 in credits, with up to $100 more to
earn. Its Free plan lasts up to six months or until the credits run out and offers limited services; whether
your account is eligible, and when credits expire, is shown in its billing console. Student programmes were
not checked. Do not count on credits in the budget.

### Alerts are not limits

The Terraform creates a budget that **emails** you when gross monthly spend passes $5, $8 and $10. It stops
nothing, and billing data arrives with a delay. No hard spending stop for Lightsail overage was found. A
paid-plan account has a project spend limit (starting at $20) that pauses resources; whether it covers this
is not confirmed. A $7 instance makes $5 fire every month: that alarm confirms the alerting works.

### Region

`us-east-1`: same price, with the full transfer allowance (Mumbai, Sydney, Jakarta, Malaysia, Hong Kong and
São Paulo include half). Voice audio goes from the browser to ElevenLabs, not through this server. Latency was
not measured.

## Live voice

Off unless `SPECTRE_VOICE_ENABLED=true`. Examples: [Creator](../deploy/creator.env.example),
[Starter](../deploy/starter.env.example), [demo only](../deploy/demo.env.example). Do not assume a free or
discounted subscription renews.

Setting up the two agents and the key, and testing them before anyone is invited, is in
[phase-b.md](phase-b.md).

### Who enforces what

| Limit | Application | ElevenLabs |
| --- | --- | --- |
| Monthly minutes, total and per pool; public daily minutes | yes, reserved before a token is issued | key credit quota (backstop) |
| Sessions per visitor, per address, per invitation | yes | no |
| Invitation expiry and revocation | yes | no |
| Two calls at once | yes, at the time of issue | per-agent concurrency limit |
| Length of one call | ends it in the browser, which a visitor can bypass | **max duration on the agent** |
| Which agent, and overrides | chooses the agent | authentication on, overrides off |
| Calls per day per agent | indirectly | daily call limit |
| Language model cost | records it where reported | billed separately; key quota |

The application reserves a whole session before asking for a token, in one SQLite transaction, and refuses
voice if the database cannot be written. It later replaces the reservation with the provider's figure. It
switches voice off by itself if a call runs over its reservation, or if the agents show a conversation it
did not issue (after a first deploy, clear that with `voice on` if the cause was your own testing). It
also refuses voice while it cannot read the provider's records.

### What can still cost money

The minute caps cover calls made as intended. They depend on facts that are **not documented** by
ElevenLabs. What has and has not been checked with real calls is in [phase-b.md](phase-b.md):

- How long a conversation token lives, and whether it can start more than one conversation. If it can be
  reused, a visitor can spend outside the ledger. If the second call gets a new conversation ID, voice switches
  itself off after it ends and is processed; if it gets the same ID, the server may never see it. One replay
  after a call ended started nothing. A replay during a live call is untested: test it before opening public
  voice.
- Whether the key's credit quota applies to conversations started with a token.
- Whether max duration cuts a call exactly. Two calls limited to 60 s were recorded as 60 s.

A call may also be recorded up to 15 seconds longer than reserved without switching voice off.

Also outside the minute budget: language model charges, your own tests on these agents in the dashboard
(counted against the total once seen), and anyone who obtains the API key.

Public voice can be **used up** by a determined visitor with several network addresses, without costing
more than the caps. The guided demo and reviewer access are unaffected.

## Staged rollout

Each stage is the server's `spectre/.env`, applied with
`docker compose -f compose.yaml -f compose.prod.yaml up -d --no-build` (this clears runs in progress).

| Stage | What is open | `.env` | Opens when |
| --- | --- | --- | --- |
| 1 | Guided demo, both incidents by hand, curated evaluation examples | `SPECTRE_DOMAIN`, `SPECTRE_VOICE_ENABLED=false`. No key, no agent IDs | gates C and D |
| 2 | Adds voice by invitation, and for the owner | add the [Creator](../deploy/creator.env.example) values, keeping `SPECTRE_DOMAIN`, with `SPECTRE_VOICE_PUBLIC_MONTHLY_MINUTES=0` | gate E |
| 3 | Adds limited public voice | `SPECTRE_VOICE_PUBLIC_MONTHLY_MINUTES=20` | gate F |

The gates are in [phase-b.md](phase-b.md). Public and reviewer voice are switched separately, by setting
`SPECTRE_VOICE_PUBLIC_MONTHLY_MINUTES` or `SPECTRE_VOICE_REVIEWER_MONTHLY_MINUTES` to 0; `voice off` stops all
voice at once without a restart. At stage 2 an uninvited visitor is told that live voice is currently
available by invitation.

Before stage 2, restore the reviewer agent to 180 s, 1 concurrent call and 4 calls a day. That concurrency
limit means one reviewer or owner call at a time.

## Deploy

None of this has been run against a real server.

1. Create an SSH key if needed. Sign in to AWS with a profile allowed to manage Lightsail and Budgets.
2. In `infra/lightsail`, write `terraform.tfvars` (ignored by Git):
   ```hcl
   ssh_public_key = "ssh-ed25519 AAAA..."
   ssh_cidr       = "YOUR.IP.ADDRESS/32"
   alert_email    = "you@example.com"
   ```
3. `terraform init && terraform plan`, read it, then `terraform apply`. State stays on your machine.
4. Point the domain's **A record** at the printed IP. Add no AAAA record: the containers have no IPv6, so
   IPv6 visitors would share one quota.
5. On the server, set up the outbound cap and the network alarm ([phase-b.md](phase-b.md), section 5). Then
   `mkdir -p spectre` and create `spectre/.env` for stage 1.
6. From the repository: `deploy/ship.sh ubuntu@IP`. Images are built locally and copied over SSH; nothing
   is published to a registry.
7. `node web/scripts/smoke.mjs https://YOUR-DOMAIN`.

Roll back by setting `SPECTRE_TAG` in `spectre/.env` to an earlier commit and running
`docker compose -f compose.yaml -f compose.prod.yaml up -d --no-build` there. A first deploy has no earlier
version: use `down` there (the data volume stays), or destroy the server. To undo a voice stage, run
`voice off`, then restore the previous `.env`.

### Running it

Run these on the server, in `spectre/`:

```bash
alias sp='docker compose -f compose.yaml -f compose.prod.yaml exec api python -m api.admin'
sp invite --label "Company, role"    # prints a link once; 30 days, 5 sessions, 15 minutes
sp list; sp revoke 3
sp voice status; sp voice off        # the kill switch, effective immediately
```

Containers restart after a crash or reboot; a container that is merely unhealthy is not restarted. Logs
are capped at 30 MB each and hold no addresses, tokens or visitor content.

The `data` volume holds the cookie secret, invitations and the quota ledger. Losing it signs everyone out,
cancels invitations and resets the per-pool counts; calls already made this month are read back from
ElevenLabs and still count against the total.

## Remove everything

1. `sp voice off`, then delete the API key in ElevenLabs (and the two agents).
2. `terraform destroy` in `infra/lightsail`. It removes the instance, static IP, key pair and budget.
3. In the Lightsail console, check for snapshots, static IPs and DNS zones created by hand.
4. Remove the DNS record. Check the next bill.
