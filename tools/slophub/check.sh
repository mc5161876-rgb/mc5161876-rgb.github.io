#!/usr/bin/env bash
# Run against the repository server. Always use isolated browser profiles.
set -euo pipefail
cd "$(dirname "$0")"
export URL="${URL:-http://127.0.0.1:4387/slophub/}"
for round in 1 2; do
  for layout in '' pixel.html mix.html; do
    echo "Round $round · $URL$layout"
    URL="$URL$layout" node test.cjs
    URL="$URL$layout" node links.cjs
  done
done
node --test player.cjs library.cjs
node fuzz.cjs
node gameplay.cjs
