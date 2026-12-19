#!/usr/bin/env bash
# SyncDrive T3 — 建立或更新系統更新檔倉庫索引，並可選擇同步發布至 GCP 更新倉庫
#
# 用法：
#   ./tools/publish-release.sh                   # 從 dist-releases/*.sdpkg 產生免下載元資料與 dist-releases/repo/ 倉庫索引
#   ./tools/publish-release.sh --push-gcp        # 建立本地倉庫索引後，同步上傳至 GCP (/opt/syncdrive_t3/releases)
#   ./tools/publish-release.sh <file.sdpkg>      # 指定特定 .sdpkg 發行進更新倉庫
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
INSTANCE="${SYNC_INSTANCE:-syncdrive-t3}"
ZONE="${SYNC_ZONE:-asia-east1-a}"
PROJECT="${SYNC_PROJECT:-}"
REMOTE_DIR="${REMOTE_DIR:-/opt/syncdrive_t3}"
PUSH_GCP=false
BUNDLES=()

while [ $# -gt 0 ]; do
  case "$1" in
    --push-gcp)
      PUSH_GCP=true
      shift
      ;;
    -h|--help)
      sed -n '2,8p' "$0" | sed 's/^# \{0,1\}//'
      exit 0
      ;;
    *)
      BUNDLES+=("$1")
      shift
      ;;
  esac
done

TSX_BIN="$ROOT/frontend/node_modules/.bin/tsx"
if [ ! -x "$TSX_BIN" ]; then
  echo "找不到 tsx：$TSX_BIN" >&2
  exit 1
fi

"$TSX_BIN" "$ROOT/installer/build/publish-release.ts" ${BUNDLES[@]+"${BUNDLES[@]}"}

# 同步將啟動腳本與 Ubuntu 26.04 桌面捷徑放入 repo/latest/
LATEST_DIR="$ROOT/dist-releases/repo/latest"
mkdir -p "$LATEST_DIR"
cp "$ROOT/deploy/updater/launch-updater.sh" "$LATEST_DIR/launch-updater.sh"
cp "$ROOT/deploy/updater/install-updater.sh" "$LATEST_DIR/install-updater.sh"
cp "$ROOT/deploy/updater/SyncDrive-Updater.desktop" "$LATEST_DIR/SyncDrive-Updater.desktop"
chmod +x "$LATEST_DIR/launch-updater.sh" "$LATEST_DIR/install-updater.sh" "$LATEST_DIR/SyncDrive-Updater.desktop"

if [ "$PUSH_GCP" = true ]; then
  GCLOUD_ARGS=(--zone "$ZONE")
  [ -z "$PROJECT" ] || GCLOUD_ARGS+=(--project "$PROJECT")
  echo "==> 同步更新倉庫至 GCP ($INSTANCE:$REMOTE_DIR/releases)..."
  gcloud compute ssh "$INSTANCE" "${GCLOUD_ARGS[@]}" --command "sudo mkdir -p '$REMOTE_DIR/releases' && sudo chown -R \"\$(id -u):\$(id -g)\" '$REMOTE_DIR/releases'"
  gcloud compute scp --recurse "$ROOT/dist-releases/repo/"* "$INSTANCE:$REMOTE_DIR/releases/" "${GCLOUD_ARGS[@]}"
  echo "  ✓ 已將發行版次清單與元資料發布至 GCP 更新倉庫"
fi
