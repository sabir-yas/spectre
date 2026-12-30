#!/bin/sh
# Build here, copy the images to the server, start them. No registry, nothing published.
# Run from the repository root:  deploy/ship.sh ubuntu@SERVER
# The server needs spectre/.env with at least SPECTRE_DOMAIN (see deploy/*.env.example).
set -eu
host=$1
tag=$(git rev-parse --short HEAD)
[ -z "$(git status --porcelain)" ] || { echo "Commit or remove changes first: the tag must match what is deployed." >&2; exit 1; }

SPECTRE_TAG=$tag DOCKER_DEFAULT_PLATFORM=linux/amd64 docker compose build
docker save "spectre-api:$tag" "spectre-web:$tag" | gzip | ssh "$host" 'gunzip | docker load'
ssh "$host" 'mkdir -p spectre && touch spectre/.env && chmod 600 spectre/.env'
scp compose.yaml compose.prod.yaml "$host:spectre/"
ssh "$host" "cd spectre && sed -i -e '/^SPECTRE_TAG=/d' -e '\$a\\' .env && echo SPECTRE_TAG=$tag >> .env &&
  docker compose -f compose.yaml -f compose.prod.yaml up -d --no-build --wait"
echo "Deployed $tag. To roll back, change SPECTRE_TAG in spectre/.env on the server and run the same 'up'."
