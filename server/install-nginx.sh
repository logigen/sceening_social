#!/usr/bin/env bash

set -euo pipefail

PROJECT_DIR="${1:-/var/www/screening_social}"

cd "$PROJECT_DIR"

sudo cp nginx/3a1ipa.fun.conf /etc/nginx/sites-available/3a1ipa.fun.conf
sudo ln -sf /etc/nginx/sites-available/3a1ipa.fun.conf /etc/nginx/sites-enabled/3a1ipa.fun.conf
sudo nginx -t
sudo systemctl reload nginx

echo "Nginx config installed."
