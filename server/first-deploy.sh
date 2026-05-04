#!/usr/bin/env bash

set -euo pipefail

PROJECT_DIR="${1:-/var/www/screening_social}"

cd "$PROJECT_DIR"

if [ ! -f ".env.production" ]; then
  cp .env.production.3a1ipa.fun.example .env.production
  echo ".env.production created from template. Edit it before continuing."
  exit 0
fi

docker compose --env-file .env.production -f docker-compose.prod.yml up --build -d

echo "First deploy completed."
