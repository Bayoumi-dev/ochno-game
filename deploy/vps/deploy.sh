#!/usr/bin/env bash
# Deploys the game server from this working copy to a VPS over SSH (Ubuntu or Debian):
#
#   deploy/vps/deploy.sh root@203.0.113.7 [domain] [ssh key]
#
# The domain defaults to <ip-with-dashes>.sslip.io, which points at the VPS's IP with no DNS
# setup. The first run installs Docker and opens ports 80 and 443. The server's secrets come
# from apps/server/.env (SUPABASE_URL, DATABASE_URL, SUPABASE_SERVICE_ROLE_KEY, SUPPORT_EMAIL,
# SENTRY_DSN), copied to the VPS as deploy/vps/server.env.
set -euo pipefail

target=${1:?usage: deploy.sh user@host [domain] [ssh key]}
host=${target#*@}
domain=${2:-${host//./-}.sslip.io}
key=${3:-$HOME/.ssh/ochno_vps}
root=$(cd "$(dirname "$0")/../.." && pwd)
ssh_opts=(-i "$key" -o BatchMode=yes -o StrictHostKeyChecking=accept-new)
remote=/opt/ochno

secrets=$(grep -E '^(SUPABASE_URL|DATABASE_URL|SUPABASE_SERVICE_ROLE_KEY|SUPPORT_EMAIL|SENTRY_DSN)=' \
  "$root/apps/server/.env" || true)
if ! grep -q '^DATABASE_URL=' <<<"$secrets"; then
  echo "apps/server/.env has no DATABASE_URL: the production server needs the Supabase database." >&2
  exit 1
fi

echo "Deploying to $target as https://$domain"

# Only what the image needs, taken from the working copy (so uncommitted changes go too).
tar -C "$root" -czf - \
  --exclude=node_modules --exclude=.data \
  Dockerfile .dockerignore package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json \
  apps/server/package.json apps/server/src apps/server/tsconfig.json \
  apps/mobile/package.json packages/engine packages/protocol packages/ludo packages/dominoes packages/fight \
  deploy/vps/compose.yml deploy/vps/Caddyfile |
  ssh "${ssh_opts[@]}" "$target" "mkdir -p $remote && rm -rf $remote/apps $remote/packages && tar -C $remote -xzf -"

ssh "${ssh_opts[@]}" "$target" "umask 077 && cat > $remote/deploy/vps/server.env" <<<"$secrets"
ssh "${ssh_opts[@]}" "$target" "echo DOMAIN=$domain > $remote/deploy/vps/.env"

ssh "${ssh_opts[@]}" "$target" bash -s <<'EOF'
set -euo pipefail
if ! command -v docker >/dev/null || ! docker compose version >/dev/null 2>&1; then
  echo "Installing Docker"
  export DEBIAN_FRONTEND=noninteractive
  apt-get update -qq
  apt-get install -y -qq docker.io >/dev/null
  apt-get install -y -qq docker-compose-v2 >/dev/null 2>&1 || apt-get install -y -qq docker-compose-plugin >/dev/null
  systemctl enable --now docker
fi
if command -v ufw >/dev/null && ufw status | grep -q 'Status: active'; then
  ufw allow 80/tcp >/dev/null && ufw allow 443 >/dev/null
fi
cd /opt/ochno/deploy/vps
docker compose up -d --build --remove-orphans
docker image prune -f >/dev/null
EOF

echo "Waiting for https://$domain/health"
for _ in $(seq 1 30); do
  if curl -fsS "https://$domain/health"; then
    echo
    echo "Deployed: https://$domain"
    exit 0
  fi
  sleep 5
done
echo "The server didn't answer over HTTPS yet. Logs: ssh $target 'cd $remote/deploy/vps && docker compose logs --tail 50'" >&2
exit 1
