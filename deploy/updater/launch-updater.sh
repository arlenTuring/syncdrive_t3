#!/usr/bin/env bash
# SyncDrive T3 — 系統更新器啟動腳本（Ubuntu／Linux x86_64、macOS Apple 晶片）
# 用法：USB 上對本檔按右鍵「以程式執行」，或在終端機執行 bash launch-updater.sh
# 1. Linux 上先取得系統管理員權限（圖形桌面跳出密碼視窗，終端機用 sudo）：安裝要寫 /opt、裝 Docker、設開機啟動。
# 2. 更新器已在運行就直接開它的網頁。
# 3. 判斷這台機器要用哪個更新器；腳本旁邊（USB）沒有、本機也沒有時，從 GCP 下載（要更新密碼）。
# 4. 啟動更新器，自動用這台電腦的瀏覽器開啟。
set -euo pipefail

SELF_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SELF_PATH="$SELF_DIR/$(basename "${BASH_SOURCE[0]}")"
INSTALL_ROOT="${SYNCDRIVE_INSTALL_DIR:-/opt/syncdrive_t3}"
OS_NAME="$(uname -s)"
ARCH="$(uname -m)"

# 1. Linux：以 root 重新執行本腳本，並把桌面使用者與工作階段帶過去（瀏覽器要用使用者身分開）
if [ "$OS_NAME" = "Linux" ] && [ "$(id -u)" -ne 0 ]; then
  ENV_ARGS=(
    "SUDO_USER=$(id -un)"
    "DISPLAY=${DISPLAY:-}"
    "WAYLAND_DISPLAY=${WAYLAND_DISPLAY:-}"
    "XAUTHORITY=${XAUTHORITY:-}"
    "XDG_RUNTIME_DIR=${XDG_RUNTIME_DIR:-}"
    "DBUS_SESSION_BUS_ADDRESS=${DBUS_SESSION_BUS_ADDRESS:-}"
    "XDG_DATA_DIRS=${XDG_DATA_DIRS:-/usr/local/share:/usr/share:/var/lib/snapd/desktop}"
    "XDG_CURRENT_DESKTOP=${XDG_CURRENT_DESKTOP:-}"
    "SYNCDRIVE_INSTALL_DIR=$INSTALL_ROOT"
  )
  if { [ -n "${DISPLAY:-}" ] || [ -n "${WAYLAND_DISPLAY:-}" ]; } && command -v pkexec >/dev/null 2>&1; then
    exec pkexec env "${ENV_ARGS[@]}" bash "$SELF_PATH" "$@"
  elif command -v sudo >/dev/null 2>&1; then
    exec sudo env "${ENV_ARGS[@]}" bash "$SELF_PATH" "$@"
  fi
  echo "需要系統管理員權限：請用 root 執行 bash $SELF_PATH" >&2
  exit 1
fi

STATE_FILE="$HOME/.syncdrive/ui-server.json"

open_url() {
  local url="$1"
  if [ "$OS_NAME" = "Darwin" ]; then
    open "$url" >/dev/null 2>&1 || true
  elif [ "$(id -u)" -eq 0 ] && [ -n "${SUDO_USER:-}" ] && [ "$SUDO_USER" != "root" ]; then
    setsid sudo -u "$SUDO_USER" env "DISPLAY=${DISPLAY:-}" "WAYLAND_DISPLAY=${WAYLAND_DISPLAY:-}" \
      "XAUTHORITY=${XAUTHORITY:-}" "XDG_RUNTIME_DIR=${XDG_RUNTIME_DIR:-}" \
      "DBUS_SESSION_BUS_ADDRESS=${DBUS_SESSION_BUS_ADDRESS:-}" \
      "XDG_DATA_DIRS=${XDG_DATA_DIRS:-/usr/local/share:/usr/share:/var/lib/snapd/desktop}" \
      "XDG_CURRENT_DESKTOP=${XDG_CURRENT_DESKTOP:-}" xdg-open "$url" >/dev/null 2>&1 &
  elif command -v xdg-open >/dev/null 2>&1; then
    xdg-open "$url" >/dev/null 2>&1 &
  fi
}

# 2. 已有運行中的更新器
if [ -f "$STATE_FILE" ]; then
  EXISTING_PID="$(sed -n 's/.*"pid":[[:space:]]*\([0-9]*\).*/\1/p' "$STATE_FILE" | head -1)"
  EXISTING_URL="$(sed -n 's/.*"url":[[:space:]]*"\([^"]*\)".*/\1/p' "$STATE_FILE" | head -1)"
  if [ -n "$EXISTING_PID" ] && [ -n "$EXISTING_URL" ] && kill -0 "$EXISTING_PID" 2>/dev/null; then
    echo "更新器已在運行：$EXISTING_URL"
    open_url "$EXISTING_URL"
    exit 0
  fi
fi

# 3. 判斷這台機器要用哪一個更新器執行檔
case "$OS_NAME/$ARCH" in
  Darwin/arm64) TOOL="syncdrive-installer-macos-arm64" ;;
  Linux/x86_64 | Linux/amd64) TOOL="syncdrive-installer-linux-x64" ;;
  *)
    echo "這台機器（${OS_NAME} ${ARCH}）沒有對應的更新器：目前只有 macOS Apple 晶片、Linux x86_64" >&2
    exit 1
    ;;
esac
echo "這台機器：${OS_NAME} ${ARCH}，使用 ${TOOL}"

# 先找已有的執行檔：腳本旁邊（USB）優先，其次已安裝主機、開發目錄、之前下載過
CACHE_BIN="$HOME/.syncdrive/bin/$TOOL"
BIN=""
for candidate in \
  "$SELF_DIR/$TOOL" \
  "$SELF_DIR/bin/$TOOL" \
  "$INSTALL_ROOT/updater/bin/$TOOL" \
  "/usr/local/lib/syncdrive-updater/$TOOL" \
  "$SELF_DIR/installer/dist-bin/$TOOL" \
  "$SELF_DIR/../installer/dist-bin/$TOOL" \
  "$SELF_DIR/../../installer/dist-bin/$TOOL" \
  "$CACHE_BIN"; do
  if [ -f "$candidate" ]; then
    BIN="$candidate"
    break
  fi
done

# USB 上的檔案可能沒有執行權限，而且安裝途中拔掉 USB 會讓更新器中斷：先複製到本機再執行
ON_REMOVABLE=false
case "$BIN" in /media/* | /run/media/* | /mnt/* | /Volumes/*) ON_REMOVABLE=true ;; esac
if [ -n "$BIN" ] && [ "$BIN" != "$CACHE_BIN" ] && { [ ! -x "$BIN" ] || [ "$ON_REMOVABLE" = true ]; }; then
  mkdir -p "$(dirname "$CACHE_BIN")"
  if ! cmp -s "$BIN" "$CACHE_BIN"; then
    echo "複製更新器到本機 ..."
    cp "$BIN" "$CACHE_BIN.part"
    mv "$CACHE_BIN.part" "$CACHE_BIN"
  fi
  chmod +x "$CACHE_BIN"
  BIN="$CACHE_BIN"
fi

# 4. 都沒有就從 GCP 系統更新倉庫下載（要更新密碼；只信任 GCP 主機的固定憑證，避免密碼被冒充主機騙走）
if [ -z "$BIN" ]; then
  if ! command -v curl >/dev/null 2>&1; then
    echo "找不到更新器，這台電腦也沒有 curl 可以下載：請把更新器執行檔 $TOOL 放在本腳本旁邊" >&2
    exit 1
  fi
  REPO_HOST="${SYNCDRIVE_REPO_HOST:-34.80.212.207:9443}"
  REPO_PIN="${SYNCDRIVE_REPO_PIN:-sha256//e5P8aC7f6WwmE1eKVQWluPR8q1/nLHm97dYLAwqFrc4=}"
  PASSWORD="${SYNCDRIVE_UPDATE_PASSWORD:-}"
  if [ -z "$PASSWORD" ]; then
    read -rsp "本機沒有更新器，要從 GCP 下載。請輸入更新密碼: " PASSWORD
    echo
  fi
  mkdir -p "$(dirname "$CACHE_BIN")"
  echo "下載 $TOOL ..."
  if ! curl -fS --progress-bar -k --pinnedpubkey "$REPO_PIN" \
    -H @<(printf 'Authorization: Bearer %s\n' "$PASSWORD") \
    -o "$CACHE_BIN.part" "https://$REPO_HOST/v1/repo/latest/$TOOL"; then
    rm -f "$CACHE_BIN.part"
    echo "下載失敗：請確認更新密碼、網路，或 GCP 更新代理是否在運行" >&2
    exit 1
  fi
  unset PASSWORD
  chmod +x "$CACHE_BIN.part"
  mv "$CACHE_BIN.part" "$CACHE_BIN"
  BIN="$CACHE_BIN"
fi

# 5. 啟動更新器（它會自己開瀏覽器；以 root 執行時用 SUDO_USER 的身分開）
mkdir -p "$HOME/.syncdrive/logs"
LOG_FILE="$HOME/.syncdrive/logs/ui-launcher.log"
rm -f "$STATE_FILE" # 舊實例已不在；避免下面讀到上次的網址
LOG_START=$(wc -l 2>/dev/null <"$LOG_FILE" || echo 0)
# SYNCDRIVE_MEDIA_DIR：腳本所在的資料夾（USB），更新器從這裡找模擬器安裝包
# setsid：腳本結束後桌面終端機會立刻關掉並送 SIGHUP；nohup 擋不住（Node 啟動時會重設訊號），要脫離終端機
DETACH=nohup
if command -v setsid >/dev/null 2>&1; then DETACH=setsid; fi
SYNCDRIVE_INSTALL_DIR="$INSTALL_ROOT" SYNCDRIVE_MEDIA_DIR="$SELF_DIR" "$DETACH" "$BIN" ui "$@" </dev/null >>"$LOG_FILE" 2>&1 &
disown || true

for _ in $(seq 1 50); do
  NEW_URL=""
  if [ -f "$STATE_FILE" ]; then
    NEW_URL="$(sed -n 's/.*"url":[[:space:]]*"\([^"]*\)".*/\1/p' "$STATE_FILE" | head -1)"
  fi
  # --no-open（沒有桌面的主機）不寫狀態檔：從這次的紀錄取網址，經 SSH 轉接埠在自己的電腦開
  [ -n "$NEW_URL" ] || NEW_URL="$(tail -n +"$((LOG_START + 1))" "$LOG_FILE" 2>/dev/null | grep -o 'http://127\.0\.0\.1:[0-9]*/?k=[0-9a-f]*' | head -1 || true)"
  if [ -n "$NEW_URL" ]; then
    echo "SyncDrive T3 安裝更新器已開啟：$NEW_URL"
    exit 0
  fi
  sleep 0.3
done
echo "更新器啟動中，若瀏覽器沒有自動開啟，請看紀錄：$LOG_FILE"
