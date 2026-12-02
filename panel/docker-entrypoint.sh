#!/bin/sh
set -e
DATA="${INFLORA_DATA_DIR:-/app/repo/.data/db}"
mkdir -p "$DATA"
chown -R nextjs:nodejs "$(dirname "$DATA")" 2>/dev/null || \
  echo "[entrypoint] WARNING: could not chown $(dirname "$DATA") - writes may fail (check /api/health)"
exec su-exec nextjs "$@"
