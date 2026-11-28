#!/usr/bin/env bash
# Deploy dist/ to Cloudflare Workers only if the commit it was built from is
# still the tip of main. Used by every production deploy path (deploy.yml,
# daily.yml), which also share the `deploy-production` concurrency group, so:
#   - deploys never run at the same time, and
#   - an older build can never replace a newer one: if main has moved on, the
#     newer commit's own run deploys it, and this run skips.
#
# Usage: scripts/deploy-if-fresh.sh <built-commit-sha>
# Env:   CLOUDFLARE_API_TOKEN, CLOUDFLARE_ACCOUNT_ID (WRANGLER_VERSION optional)
set -euo pipefail

built="${1:?usage: deploy-if-fresh.sh <built-commit-sha>}"
wrangler_version="${WRANGLER_VERSION:-4.161.0}"

git fetch --quiet origin main
latest="$(git rev-parse origin/main)"

if [ "$latest" != "$built" ]; then
  echo "::notice::main is now ${latest:0:7}; skipping deploy of older build ${built:0:7} (the newer commit deploys itself)."
  exit 0
fi

echo "Deploying ${built:0:7} (tip of main)."
npx --yes "wrangler@${wrangler_version}" deploy
