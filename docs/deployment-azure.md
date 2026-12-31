# Deployment on Azure for Students

One Ubuntu VM running the same two containers as [deployment.md](deployment.md). The AWS configuration in
`infra/lightsail` stays as the alternative.

**Stage 1 is live** at https://spectre-yaseer.belgiumcentral.cloudapp.azure.com, provisioned and deployed on 2026-12-30 from
commit `ca47434`, with voice off. Belgium Central, `Standard_B2ats_v2` (x86-64, 2 vCPU, 1 GiB), 64 GB Premium
SSD (P6), static public IPv4.

## Verified on the live server, 2026-12-30

- `terraform apply`: 8 added. A later plan showed no drift. Spending limit on.
- HTTP redirects to HTTPS with a 308. Certificate from Let's Encrypt, TLS 1.3. The smoke test passed.
- Both incidents played in a browser with manual approval: incident 1 recovered; for incident 2 the rollback did
  not help, and the rate limit mitigated without claiming recovery. No console errors.
- Stream: events arrived in order with none missing; a wrong origin got 403 and another visitor got 4404.
- The public evaluation responses equalled the committed synthetic fixtures (18 of 18); recording routes and API
  descriptions returned 404. The server's `.env` names no ElevenLabs setting.
- Containers healthy with no restart or out-of-memory kill. API 67 MiB, Caddy 60 MiB after those checks;
  456 MiB of 836 MiB available, 48 MiB of swap used.
- Only ports 22, 80 and 443 listen. 5 Mbit/s cap active (4.4 MB downloaded at 3.5 Mbit/s); guard scheduled and
  exiting cleanly.
- The API had logged nothing. Caddy logged no error; the only public addresses in its log were the certificate
  authority's validation requests.

Not tried on the server: a reboot, a rollback, a certificate renewal, and load.

## Cost

Retail prices for `belgiumcentral` from the
[Azure retail price API](https://prices.azure.com/api/retail/prices), 730 hours a month.

| Item | Retail / month | Free allowance | Expected / month |
| --- | --- | --- | --- |
| B2ats v2 VM | $7.88 | 750 hours a month, 12 months | $0 |
| 64 GB P6 disk | $11.23 | 2 disks, 12 months | $0 |
| Static public IPv4 | $3.65 | none found | $3.65 |
| Outbound data | $0.087/GB after 100 GB | [100 GB a month](https://azure.microsoft.com/en-us/pricing/details/bandwidth/) | $0 |
| Network, firewall rules, DNS name | $0 | | $0 |
| Log Analytics, snapshots, registry, load balancer | not created | | $0 |

The allowances are the ones listed under **Free services**. They are confirmed for this subscription only when
usage appears against them after deploying.

| Case | Per month | Per year | Left of $100 |
| --- | --- | --- | --- |
| VM and disk free | $3.65 | $44 | $56 |
| VM free, disk charged | $14.88 | $179 | credit gone after about 7 months |
| Neither free | $22.76 | $273 | credit gone after about 4 months |
| Fallback: VM free, 32 GB Standard SSD | $6.05 | $73 | $27 |

With the spending limit on, running out of credit disables the subscription and charges no money. Never remove
the limit or upgrade.

A guard on the server powers it off after 80 GB outbound in a calendar month, and outbound is capped at
5 Mbit/s. Both are our own safeguards, installed by [setup.sh](../infra/azure/setup.sh), not Azure limits. An
attacker who downloads in a loop can therefore take the site offline until the next month.

## What Terraform creates

Resource group `spectre`, a virtual network, a subnet, a network security group, its association with the
subnet, a static public IP with the DNS name, a network interface and the VM with its OS disk. Azure may add its
own free `NetworkWatcherRG` group. The subscription's Owner role is enough; no role assignment changes.

## Security

- SSH from one `/32` address, by key only. HTTP and HTTPS are the only other ports. The API container publishes
  no port.
- Voice off; no ElevenLabs key or agent IDs on the server. Evaluation recording off (`SPECTRE_EVAL` unset).
- Signed HttpOnly, Secure, SameSite=Strict cookies, run ownership, origin checks on writes and WebSockets, rate
  limits, run expiry and caps (50 in all, 2 per visitor, 4 per address), content security policy, no access log.
- Containers: health checks, `unless-stopped`, memory limits 384 and 128 MiB, logs capped at 30 MB each.
- `terraform.tfvars`, state and saved plans hold account details and are ignored by Git.

## 1. Provision

From the repository root, in PowerShell, signed in with `az login`:

```powershell
az provider register --namespace Microsoft.Compute --wait
az provider register --namespace Microsoft.Network --wait
& "C:\Program Files\Git\bin\sh.exe" infra/azure/check.sh spectre-yaseer   # quotas now show: need 2 free vCPUs
cd infra/azure
$env:ARM_SUBSCRIPTION_ID = az account show --query id -o tsv
terraform init
terraform plan -out=spectre.tfplan    # 8 to add; stop if anything else
terraform apply spectre.tfplan
```

`terraform.tfvars` is copied from `terraform.tfvars.example`. If your public address has changed
(`curl.exe -4 https://api.ipify.org`), update `ssh_cidr` and plan again.

## 2. Deploy

Run these yourself: the key has a passphrase. Use one **Git Bash** window, with Docker Desktop running and the
changes committed. `ssh-agent` asks for the passphrase once and forgets the key when stopped.

```bash
cd /path/to/spectre    # the repository root
command -v docker >/dev/null || export PATH="$PATH:$(cygpath "$LOCALAPPDATA")/Programs/DockerDesktop/resources/bin"
eval "$(ssh-agent -s)"
ssh-add ~/.ssh/spectre
H=spectre-yaseer.belgiumcentral.cloudapp.azure.com

# the server's real fingerprint, read through Azure: it must match what ssh shows next
az vm run-command invoke -g spectre -n spectre --command-id RunShellScript \
  --scripts "ssh-keygen -lf /etc/ssh/ssh_host_ed25519_key.pub" --query "value[0].message" -o tsv
ssh spectre@$H true

ssh spectre@$H 'cloud-init status --wait; swapon --show; systemctl is-active spectre-shape vnstat; docker compose version'
ssh spectre@$H "printf '%s\n' SPECTRE_DOMAIN=$H SPECTRE_VOICE_ENABLED=false SPECTRE_ACME_EMAIL=YOUR_EMAIL > /tmp/env && mkdir -p spectre && install -m 600 /tmp/env spectre/.env"
deploy/ship.sh spectre@$H
```

Before going on: swap is listed, both services are `active`, and `cloud-init` did not report `error` (if it did,
read `/var/log/cloud-init-output.log` on the server). Replace `YOUR_EMAIL`; it goes to the certificate authority
and enables the ZeroSSL fallback. The first `up` can take a minute while the certificate is issued.

## 3. Smoke test

```bash
node web/scripts/smoke.mjs https://$H                      # every line starts with ok
curl -sI http://$H | head -3                               # 308 to https
curl -s https://$H/api/session                             # "enabled":false
curl -s -m 5 http://$H:8000 || echo "backend not reachable"
ssh spectre@$H "docker ps; free -m; docker stats --no-stream; tc qdisc show dev eth0; vnstat"
ssh spectre@$H "ls spectre; cut -d= -f1 spectre/.env"      # no ElevenLabs names
ssh spectre@$H sudo reboot                                 # then run the smoke test again
ssh-agent -k
```

Then open the site in a browser and on a phone: valid certificate, both incidents, the voice panel saying voice
is off.

## 4. Billing checks

In the portal: **Subscriptions → your subscription → Free services**, the cost view, and the credit balance.
Cost data can lag by up to three days, so an empty view at 24 hours proves nothing.

| Credit spent, about | 24 hours | 72 hours | 7 days |
| --- | --- | --- | --- |
| As expected (IP only) | $0.12 | $0.36 | $0.84 |
| Disk charged | $0.49 | $1.47 | $3.43 |
| VM and disk charged | $0.75 | $2.25 | $5.24 |

At each check, VM hours and the P6 disk should show under Free services. If the disk is charged, set
`os_disk_type = "StandardSSD_LRS"` and `os_disk_gb = 32` and apply: this replaces the VM (stage 1 keeps nothing;
run `ssh-keygen -R $H`, then deploy again). If the VM is charged, `az vm deallocate -g spectre -n spectre` and
decide. Sign in to the portal at least every 90 days:
[the offer terms](https://azure.microsoft.com/en-us/pricing/offers/ms-azr-0170p) allow removing resources from an
inactive subscription. A portal budget may not work: Microsoft
[lists Azure for Students as not supported](https://learn.microsoft.com/en-us/azure/cost-management-billing/costs/understand-cost-mgt-data)
by Cost Management.

## Roll back

On the server, in `spectre/`, set `SPECTRE_TAG` in `.env` to an earlier commit, then:

```bash
docker compose -f compose.yaml -f compose.prod.yaml up -d --no-build --wait
```

A first deploy has no earlier version: use `down` there (data stays), or remove everything. Old images stay on
the server; `docker image prune -a` clears unused ones, including rollback targets.

## Backup and restore

Stage 1 keeps nothing that matters. From stage 2, back up after creating invitations. The file holds the cookie
secret, so keep it private and outside the repository.

```bash
SP="docker compose -f compose.yaml -f compose.prod.yaml"
# back up
ssh spectre@$H "cd spectre && $SP exec -T api python -c \"import sqlite3,sys; a=sqlite3.connect('/data/spectre.db'); b=sqlite3.connect('/tmp/b.db'); a.backup(b); b.close(); sys.stdout.buffer.write(open('/tmp/b.db','rb').read())\"" > ~/spectre-backup.db
# restore
ssh spectre@$H "cd spectre && $SP stop api && $SP run --rm -T --no-deps api python -c \"import sys; open('/data/spectre.db','wb').write(sys.stdin.buffer.read())\" && $SP start api" < ~/spectre-backup.db
```

## Remove everything

1. From stage 2: `voice off` on the server, then delete the API key in ElevenLabs.
2. In `infra/azure`, with `ARM_SUBSCRIPTION_ID` set: `terraform destroy`.
3. In the portal, confirm no `spectre` resource group, disk or IP remains. Check the cost view a few days later.
4. `ssh-keygen -R` the hostname, and `az logout`.

To pause instead: `az vm deallocate -g spectre -n spectre`. The IP, and the disk if charged, still use credit.
Shutting down from inside the server, as the guard does, does not release the VM and its hours still count.

## Remaining risks

- **Free entitlement:** proven only by usage after deploying.
- **HTTPS:** `cloudapp.azure.com` is not on the public suffix list, so Let's Encrypt's weekly limit is likely
  shared with other Azure users
  ([reports from 2024](https://community.letsencrypt.org/t/hitting-rate-limit-for-swedencentral-cloudapp-azure-com/217855)).
  The first certificate was issued; a renewal could still be refused, and the ZeroSSL fallback is untried.
- **Terms:** the offer page bars using its *software download* benefits to host services, which this does not
  use. It says nothing about portfolio sites; treating this as non-commercial, educational use is a reading, not
  a confirmation from Microsoft.
- **Size:** 1 GiB with 1 GB swap. Behaviour under load, CPU burst and visitor latency are not measured on this
  server.
- **One server:** no redundancy. A deploy or reboot interrupts visitors and clears runs.
