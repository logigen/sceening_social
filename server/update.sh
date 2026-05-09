#!/usr/bin/env bash

set -euo pipefail

PROJECT_DIR="${1:-$PWD}"
BRANCH="${2:-main}"

cd "$PROJECT_DIR"

if [ -d .git ]; then
  git fetch origin
  git checkout "$BRANCH"
  git pull origin "$BRANCH"
fi

if groups | grep -q '\bdocker\b'; then
  docker compose --env-file .env.production -f docker-compose.prod.yml up --build -d
else
  sudo docker compose --env-file .env.production -f docker-compose.prod.yml up --build -d
fi

echo "Update completed."
