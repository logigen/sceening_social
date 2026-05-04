#!/usr/bin/env bash

set -euo pipefail

cd "$(dirname "$0")"

echo "Starting PostgreSQL via Docker Compose..."
docker compose up -d db

echo "Waiting for PostgreSQL healthcheck..."
docker compose ps

echo
echo "Database should be available on localhost:${POSTGRES_PORT:-5434}"
echo "If the status is not healthy yet, run: docker compose ps"
