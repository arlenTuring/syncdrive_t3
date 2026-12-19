#!/usr/bin/env bash
# SyncDrive T3 — 點擊直接開啟安裝更新器（macOS / Linux）
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
exec "$ROOT/deploy/updater/launch-updater.sh" "$@"
