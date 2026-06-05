#!/usr/bin/env bash

set -euo pipefail

PROJECT_DIR="${1:-$PWD}"

cd "$PROJECT_DIR"

if [ ! -f ".env.production" ]; then
  cp .env.production.3a1ipa.fun.example .env.production
  echo ".env.production created from template. Edit it before continuing."
  exit 0
fi

if ! command -v docker >/dev/null 2>&1; then
  sudo apt update
  sudo apt install -y ca-certificates curl gnupg
  sudo install -m 0755 -d /etc/apt/keyrings
  curl -fsSL https://download.docker.com/linux/ubuntu/gpg | sudo gpg --dearmor -o /etc/apt/keyrings/docker.gpg
  sudo chmod a+r /etc/apt/keyrings/docker.gpg
  echo \
    "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.gpg] https://download.docker.com/linux/ubuntu \
    $(. /etc/os-release && echo "$VERSION_CODENAME") stable" | \
    sudo tee /etc/apt/sources.list.d/docker.list > /dev/null
  sudo apt update
  sudo apt install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
fi

if ! groups | grep -q '\bdocker\b'; then
  echo "User is not in docker group yet. Using sudo for this run."
  sudo docker compose --env-file .env.production -f docker-compose.prod.yml up --build -d
else
  docker compose --env-file .env.production -f docker-compose.prod.yml up --build -d
fi

echo "First deploy completed."
