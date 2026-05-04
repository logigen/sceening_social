#!/usr/bin/env bash

set -euo pipefail

cd "$(dirname "$0")"

echo "Applying DB migrations to existing PostgreSQL container..."
docker compose exec db psql -U "${POSTGRES_USER:-postgres}" -d "${POSTGRES_DB:-screening}" -f /sql/04_migrations.sql
docker compose exec db psql -U "${POSTGRES_USER:-postgres}" -d "${POSTGRES_DB:-screening}" -f /sql/05_social.sql
docker compose exec db psql -U "${POSTGRES_USER:-postgres}" -d "${POSTGRES_DB:-screening}" -f /sql/06_telegram_auth.sql

echo "Done."
