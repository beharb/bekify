#!/usr/bin/env bash
# Builds the app and publishes ./dist to the gh-pages branch of this repo's
# "origin" remote. GitHub Pages serves that branch (Settings → Pages →
# "Deploy from a branch" → gh-pages / root). No extra dependencies needed.
set -euo pipefail
cd "$(dirname "$0")/.."

REMOTE_URL="$(git remote get-url origin)"
npm run build

cd dist
touch .nojekyll                     # serve files as-is (no Jekyll processing)
rm -rf .git
git init -q -b gh-pages
git add -A
git -c user.name="$(git -C .. config user.name)" -c user.email="$(git -C .. config user.email)" \
  commit -q -m "Deploy $(date -u +%Y-%m-%dT%H:%M:%SZ)"
git push -q -f "$REMOTE_URL" gh-pages
rm -rf .git
echo "Deployed to the gh-pages branch."
