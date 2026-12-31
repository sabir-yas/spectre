#!/bin/sh
# Runs once, as root, on first boot: swap, Docker, an outbound rate cap and a transfer guard.
set -eu

# 1 GB of swap so a short spike slows the server down instead of killing a container.
fallocate -l 1G /swapfile && chmod 600 /swapfile && mkswap /swapfile && swapon /swapfile
echo '/swapfile none swap sw 0 0' >> /etc/fstab

# Wait for the first-boot updates to release the lock instead of failing.
apt-get -o DPkg::Lock::Timeout=600 update
DEBIAN_FRONTEND=noninteractive apt-get -o DPkg::Lock::Timeout=600 install -y docker.io docker-compose-v2 vnstat
usermod -aG docker spectre

# At most 5 Mbit/s outbound, restored after every restart.
cat > /usr/local/sbin/spectre-shape.sh <<'EOF'
#!/bin/sh
set -e
dev=$(ip -o route show default | awk '{print $5; exit}')
tc qdisc del dev "$dev" root 2>/dev/null || true
tc qdisc add dev "$dev" root handle 1: htb default 1
tc class add dev "$dev" parent 1: classid 1:1 htb rate 5mbit
tc qdisc add dev "$dev" parent 1:1 fq_codel
EOF
cat > /etc/systemd/system/spectre-shape.service <<'EOF'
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
EOF

# Azure gives 100 GB a month outbound free, then charges the credit. Power off at 80 GB.
cat > /usr/local/sbin/spectre-guard.sh <<'EOF'
#!/bin/sh
limit=80000000000
dev=$(ip -o route show default | awk '{print $5; exit}')
sent=$(vnstat --oneline b -i "$dev" | cut -d';' -f10) # bytes sent this month
case $sent in '' | *[!0-9]*) logger -t spectre-guard "cannot read this month's traffic"; exit 1 ;; esac
[ "$sent" -lt "$limit" ] && exit 0
logger -t spectre-guard "sent $sent bytes this month: powering off"
shutdown -h now
EOF
chmod 755 /usr/local/sbin/spectre-shape.sh /usr/local/sbin/spectre-guard.sh
echo '*/5 * * * * root /usr/local/sbin/spectre-guard.sh' > /etc/cron.d/spectre-guard
systemctl daemon-reload
systemctl enable --now spectre-shape vnstat
