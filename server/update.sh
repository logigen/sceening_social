#!/usr/bin/env bash

set -euo pipefail

PROJECT_DIR="${1:-/var/www/screening_social}"
BRANCH="${2:-main}"

cd "$PROJECT_DIR"

git fetch origin
git checkout "$BRANCH"
git pull origin "$BRANCH"

docker compose --env-file .env.production -f docker-compose.prod.yml up --build -d

echo "Update completed."
