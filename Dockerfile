# Two images: the API, and Caddy serving the web app as plain files. No Node in production.
FROM python:3.13-slim AS api
WORKDIR /app
RUN useradd --system --uid 10001 spectre && mkdir /data && chown spectre /data
COPY api/requirements.txt .
RUN grep -v '^pytest' requirements.txt > run.txt && pip install --no-cache-dir -r run.txt
COPY api api
USER spectre
ENV SPECTRE_ENV=production SPECTRE_DATA_DIR=/data PYTHONUNBUFFERED=1
# The port is never published: only the proxy can reach it, so its X-Forwarded-For is trustworthy.
# Warnings only: at "info", uvicorn names the address and run of every WebSocket, access log or not.
CMD ["uvicorn", "api.main:app", "--host", "0.0.0.0", "--port", "8000", "--proxy-headers", \
     "--forwarded-allow-ips", "*", "--no-access-log", "--log-level", "warning", "--no-server-header", "--ws-max-size", "4096"]

FROM node:24-slim AS site
WORKDIR /web
COPY web/package.json web/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY web ./
ARG NEXT_PUBLIC_REPO_URL=""
ARG NEXT_PUBLIC_VIDEO_URL=""
ENV SPECTRE_STATIC=1 NEXT_PUBLIC_API_URL=/api NEXT_TELEMETRY_DISABLED=1
RUN npm run build && node scripts/csp.mjs out > /csp.caddy

FROM caddy:2-alpine AS web
COPY --from=site /web/out /srv
COPY --from=site /csp.caddy /etc/caddy/csp.caddy
COPY deploy/Caddyfile /etc/caddy/Caddyfile
