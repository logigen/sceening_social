#!/usr/bin/env bash

set -euo pipefail

PROJECT_DIR="${1:-$PWD}"

cd "$PROJECT_DIR"

if [ ! -f ".env.production" ]; then
  cp .env.production.3a1ipa.fun.example .env.production
  echo ".env.production created. Edit it and run this script again."
  exit 0
fi

bash server/first-deploy.sh "$PROJECT_DIR"
bash server/install-nginx.sh "$PROJECT_DIR"

echo
echo "Project deployed."
echo "Open: http://3a1ipa.fun"
echo "For HTTPS run: sudo certbot --nginx -d 3a1ipa.fun -d www.3a1ipa.fun"
