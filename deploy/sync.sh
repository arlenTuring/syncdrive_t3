#!/usr/bin/env bash
# SyncDrive T3 — 把 GitHub main 上到 GCP 主機（唯一的上線入口）
#
# 2026-12-20 起 GCP 主機（syncdrive-t3-v1）是用安裝更新器裝的，不是 git 工作目錄；
# 上線＝出一版更新包 → 發布到 GCP 更新倉庫 → 在 GCP 主機用更新器「系統更新」。
# 跟在更新器畫面上按「系統更新」一樣：先備份、Migration、驗收，失敗自動還原；業務資料不覆蓋。
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
# shellcheck source=./gcp-host.sh
. "$ROOT/deploy/gcp-host.sh"
BRANCH="${SYNC_BRANCH:-main}"
UPDATER="$REMOTE_DIR/updater/bin/syncdrive-installer-linux-x64"
COMMAND=sync

usage() {
  cat <<'EOF'
SyncDrive T3 上線到 GCP 主機

  ./deploy/sync.sh             出版（frontend/src/config/appVersion.ts 的版號）、發布到 GCP 更新倉庫、更新 GCP 主機
  ./deploy/sync.sh --dry-run   只檢查並列出會做什麼，不出版、不上傳、不更新
  ./deploy/sync.sh status      GCP 主機的版本與容器狀態
  ./deploy/sync.sh logs [服務]  看容器紀錄（backend、web、mosquitto…，預設 backend）
  ./deploy/sync.sh health      在 GCP 主機跑驗收
  ./deploy/sync.sh rollback    用最近一次更新前的備份還原（含資料庫）
  ./deploy/sync.sh --help

同一個版號只能發布一次：程式改了要先升版號。目標主機見 deploy/gcp-host.sh。
EOF
}
log() { printf '\033[1;36m==>\033[0m %s\n' "$*"; }
die() { printf '\033[1;31m失敗：\033[0m %s\n' "$*" >&2; exit 1; }

case "${1:-}" in
  --dry-run) COMMAND=dry-run; shift ;;
  status|health|rollback) COMMAND="$1"; shift ;;
  logs) COMMAND=logs; shift ;;
  -h|--help|help) usage; exit 0 ;;
  "") ;;
  *) die "未知參數：$1（用 --help 查看）" ;;
esac
[ $# -eq 0 ] || { [ "$COMMAND" = logs ] && [ $# -eq 1 ]; } || die "多餘參數：$*"

case "$COMMAND" in
  status)
    gcp_ssh "sudo grep '^IMAGE_TAG=' '$REMOTE_DIR/deploy/.env'; sudo docker ps --filter name=syncdrive_ --format '{{.Names}}  {{.Image}}  {{.Status}}'"
    exit $? ;;
  logs)
    svc="${1:-backend}"
    [[ "$svc" =~ ^[a-z_-]+$ ]] || die "服務名稱不合法：$svc"
    gcp_ssh "sudo docker logs --tail 200 'syncdrive_$svc'"
    exit $? ;;
  health)
    gcp_ssh "cd '$REMOTE_DIR' && sudo ./deploy/healthcheck.sh"
    exit $? ;;
  rollback)
    backup="$(gcp_ssh "sudo ls -1d '$REMOTE_DIR'/backups/*-before-* 2>/dev/null | sort | tail -1")"
    [ -n "$backup" ] || die "GCP 主機上沒有更新前的備份"
    echo "會用 $backup 還原系統與資料庫：這份備份之後新增的資料都會消失。"
    read -rp "確定要還原請輸入「還原」: " answer
    [ "$answer" = "還原" ] || die "沒有還原"
    gcp_ssh "sudo '$UPDATER' restore '$backup'"
    exit $? ;;
esac

command -v git >/dev/null 2>&1 || die "找不到 git"

log "[1/4] 檢查版本"
git -C "$ROOT" fetch -q origin "$BRANCH"
SOURCE_SHA="$(git -C "$ROOT" rev-parse "origin/$BRANCH")"
LOCAL_SHA="$(git -C "$ROOT" rev-parse HEAD)"
[ "$LOCAL_SHA" = "$SOURCE_SHA" ] || die "本機 HEAD ${LOCAL_SHA:0:12} 不是 GitHub $BRANCH ${SOURCE_SHA:0:12}。請先提交、推送並更新本機。"
dirty="$(git -C "$ROOT" status --porcelain -- backend frontend deploy installer tools packages)"
[ -z "$dirty" ] || {
  printf '%s\n' "$dirty" >&2
  die "存在會進到更新包的未提交檔案；不會自動提交或忽略。請先整理後重試。"
}
VERSION="$(sed -n "s/^export const APP_VERSION = '\([^']*\)'.*/\1/p" "$ROOT/frontend/src/config/appVersion.ts")"
[ -n "$VERSION" ] || die "讀不到 frontend/src/config/appVersion.ts 的版號"
SDPKG="$ROOT/dist-releases/syncdrive-t3-v$VERSION.sdpkg"
REMOTE_SDPKG="$REMOTE_DIR/releases/v$VERSION/syncdrive-t3-v$VERSION.sdpkg"

# GCP 主機現況：已安裝版本、倉庫裡這一版是哪個 commit 出的
remote_state="$(gcp_ssh "sudo sed -n 's/^IMAGE_TAG=//p' '$REMOTE_DIR/deploy/.env'; echo '|'; python3 -c 'import json,sys; print(json.load(open(sys.argv[1]))[\"manifest\"][\"gitSha\"])' '$REMOTE_DIR/releases/v$VERSION/metadata.json' 2>/dev/null || true")"
INSTALLED="$(printf '%s' "${remote_state%%|*}" | tr -d '[:space:]')"
PUBLISHED_SHA="$(printf '%s' "${remote_state#*|}" | tr -d '[:space:]')"
if [ -n "$PUBLISHED_SHA" ] && [ "$PUBLISHED_SHA" != "${SOURCE_SHA:0:12}" ]; then
  die "v$VERSION 已經用 $PUBLISHED_SHA 發布過，這次是 ${SOURCE_SHA:0:12}：請先升版號（frontend/src/config/appVersion.ts）"
fi

echo "    GCP 主機：${GCP_HOST}（目前 ${INSTALLED:-未安裝}）"
echo "    版本：v${VERSION}（GitHub $BRANCH ${SOURCE_SHA:0:12}）"
if [ -n "$PUBLISHED_SHA" ]; then echo "    更新倉庫：已有 v${VERSION}，不重新出版"
else echo "    更新倉庫：出版 v$VERSION 並上傳"; fi
if [ "$INSTALLED" = "v$VERSION" ]; then echo "    GCP 主機已是 v${VERSION}，不更新"
else echo "    GCP 主機：${INSTALLED:-未安裝} → v${VERSION}（服務暫停約 3 分鐘，更新前自動備份）"; fi

if [ "$COMMAND" = dry-run ]; then
  log "試跑完成：沒有出版、上傳或更新"
  exit 0
fi

if [ -z "$PUBLISHED_SHA" ]; then
  log "[2/4] 出版 v$VERSION"
  "$ROOT/tools/build-update-bundle.sh"
  [ -f "$SDPKG" ] || die "沒有產出 $SDPKG"
  log "[3/4] 發布到 GCP 更新倉庫"
  "$ROOT/tools/publish-release.sh" "$SDPKG" --push-gcp
else
  log "[2/4][3/4] 更新倉庫已有 v${VERSION}，略過"
fi

if [ "$INSTALLED" = "v$VERSION" ]; then
  log "[4/4] GCP 主機已是 v$VERSION"
  exit 0
fi
log "[4/4] 更新 GCP 主機 ${INSTALLED:-未安裝} → v$VERSION"
# 用倉庫裡這次發布的更新器跑（跟啟動腳本一樣先換新），新版的安裝步驟才會生效；它也會把自己裝成新的更新代理
gcp_ssh "b='$REMOTE_DIR/releases/latest/syncdrive-installer-linux-x64'; [ -x \"\$b\" ] || b='$UPDATER'; sudo \"\$b\" update '$REMOTE_SDPKG'"
log "完成：GCP 主機 v${VERSION}（${SOURCE_SHA:0:12}）"
