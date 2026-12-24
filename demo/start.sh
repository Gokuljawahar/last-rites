#!/bin/bash
# Boots the demo shop at http://localhost:8088 (admin / pointofsale).
set -euo pipefail
cd "$(dirname "$0")"
export MSYS_NO_PATHCONV=1
docker compose up -d --quiet-pull --wait --wait-timeout 120
docker compose exec -T app sh -c 'cd /app && php spark migrate > /tmp/migrate.log 2>&1 || { tail -20 /tmp/migrate.log; exit 1; }
  php spark env:provision; chown root:www-data .env; chmod 640 .env; chown -R www-data:www-data writable'
