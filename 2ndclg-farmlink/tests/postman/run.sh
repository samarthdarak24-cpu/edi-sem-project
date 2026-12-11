#!/usr/bin/env sh
# Run the FarmLink API collection with newman when it is available.
# No install is performed here: this script skips cleanly if newman is absent.
set -eu

COLLECTION="$(dirname "$0")/farmlink.postman_collection.json"

if ! command -v newman >/dev/null 2>&1; then
  echo "SKIP: newman is not installed. Install it with: npm install -g newman"
  echo "Then run: newman run '$COLLECTION' --env-var base_url=http://localhost:8080"
  exit 0
fi

exec newman run "$COLLECTION" "$@"
