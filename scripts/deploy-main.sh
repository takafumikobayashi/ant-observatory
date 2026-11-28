#!/usr/bin/env bash
# Deploy dist/ (built from the checked-out commit) to Cloudflare Workers.
#
# Every production deploy path (deploy.yml, daily.yml's deploy job):
#   - shares the `deploy-production` concurrency group (one deploy at a time),
#   - checks out the CURRENT tip of main when the job starts (not the commit
#     that triggered it), builds it, and deploys it.
#
# GitHub keeps at most one pending run per concurrency group and a newly
# queued run replaces the pending one. That is harmless here: whichever run
# executes deploys the latest main at its start, and runs start in order, so a
# later run never deploys an older main than an earlier run. If main advances
# while this run builds, the push that advanced it has queued another run.
#
# Guard: refuses to deploy anything that is not part of main's history.
#
# Usage: scripts/deploy-main.sh
# Env:   CLOUDFLARE_API_TOKEN, CLOUDFLARE_ACCOUNT_ID (WRANGLER_VERSION optional)
set -euo pipefail

wrangler_version="${WRANGLER_VERSION:-4.161.0}"
head="$(git rev-parse HEAD)"

# Works from actions/checkout's shallow clone too: fetching main brings in the
# commits between the new tip and the checked-out commit (covered by tests).
git fetch --quiet origin main
latest="$(git rev-parse origin/main)"

if ! git merge-base --is-ancestor "$head" "$latest" 2>/dev/null; then
  echo "::error::HEAD ${head:0:7} is not on main (main is ${latest:0:7}); refusing to deploy."
  exit 1
fi

if [ "$head" != "$latest" ]; then
  echo "::notice::main advanced to ${latest:0:7} during this run; deploying ${head:0:7}. The run queued for the newer commit deploys it next."
fi

echo "Deploying ${head:0:7} (main)."
npx --yes "wrangler@${wrangler_version}" deploy
