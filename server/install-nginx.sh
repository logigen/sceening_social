#!/usr/bin/env bash

set -euo pipefail

PROJECT_DIR="${1:-$PWD}"

cd "$PROJECT_DIR"

if ! command -v nginx >/dev/null 2>&1; then
  sudo apt update
  sudo apt install -y nginx
fi

if [ -d /etc/nginx/sites-available ] && [ -d /etc/nginx/sites-enabled ]; then
  sudo cp nginx/3a1ipa.fun.conf /etc/nginx/sites-available/3a1ipa.fun.conf
  sudo ln -sf /etc/nginx/sites-available/3a1ipa.fun.conf /etc/nginx/sites-enabled/3a1ipa.fun.conf
  sudo rm -f /etc/nginx/sites-enabled/default
  sudo rm -f /etc/nginx/conf.d/3a1ipa.fun.conf
else
  sudo cp nginx/3a1ipa.fun.conf /etc/nginx/conf.d/3a1ipa.fun.conf
fi

sudo nginx -t
sudo systemctl reload nginx

echo "Nginx config installed."
