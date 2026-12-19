#!/usr/bin/env bash
# SyncDrive T3 — 將更新器單一執行檔、桌面啟動捷徑與 systemd 遠端更新代理部署至 Ubuntu 26.04 主機
# 支援：
#   1. 全新尚未安裝任何軟體的 Ubuntu 26.04 主機（零相依性，點擊捷徑即可開啟並從 GCP 倉庫全新安裝）
#   2. 已安裝 SyncDrive T3 的主機（由 sync.sh 或更新包自動一併升級更新器）
set -euo pipefail

SELF_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
INSTALL_ROOT="${SYNCDRIVE_INSTALL_DIR:-/opt/syncdrive_t3}"
UPDATER_DIR="$INSTALL_ROOT/updater"
BIN_DIR="$UPDATER_DIR/bin"

SOURCE_BIN="${1:-}"
if [ -z "$SOURCE_BIN" ]; then
  for c in \
    "$SELF_DIR/syncdrive-installer-linux-x64" \
    "$SELF_DIR/../bin/syncdrive-installer-linux-x64" \
    "$SELF_DIR/../../installer/dist-bin/syncdrive-installer-linux-x64" \
    "$BIN_DIR/syncdrive-installer-linux-x64"; do
    if [ -f "$c" ]; then
      SOURCE_BIN="$c"
      break
    fi
  done
fi

if [ -z "$SOURCE_BIN" ] || [ ! -f "$SOURCE_BIN" ]; then
  echo "找不到 syncdrive-installer-linux-x64 執行檔" >&2
  exit 1
fi

mkdir -p "$BIN_DIR" "$INSTALL_ROOT/releases"

if [ "$(cd "$(dirname "$SOURCE_BIN")" && pwd)/$(basename "$SOURCE_BIN")" != "$BIN_DIR/syncdrive-installer-linux-x64" ]; then
  cp "$SOURCE_BIN" "$BIN_DIR/syncdrive-installer-linux-x64.next"
  chmod 0755 "$BIN_DIR/syncdrive-installer-linux-x64.next"
  mv "$BIN_DIR/syncdrive-installer-linux-x64.next" "$BIN_DIR/syncdrive-installer-linux-x64"
fi
chmod 0755 "$BIN_DIR/syncdrive-installer-linux-x64"

if [ -f "$SELF_DIR/launch-updater.sh" ] && [ "$SELF_DIR/launch-updater.sh" != "$UPDATER_DIR/launch-updater.sh" ]; then
  cp "$SELF_DIR/launch-updater.sh" "$UPDATER_DIR/launch-updater.sh"
fi
chmod 0755 "$UPDATER_DIR/launch-updater.sh" 2>/dev/null || true

if [ -f "$SELF_DIR/SyncDrive-Updater.desktop" ] && [ "$SELF_DIR/SyncDrive-Updater.desktop" != "$UPDATER_DIR/SyncDrive-Updater.desktop" ]; then
  cp "$SELF_DIR/SyncDrive-Updater.desktop" "$UPDATER_DIR/SyncDrive-Updater.desktop"
fi
chmod 0755 "$UPDATER_DIR/SyncDrive-Updater.desktop" 2>/dev/null || true

# 建立系統全域命令捷徑
if [ -d /usr/local/bin ] && [ -w /usr/local/bin ]; then
  ln -sf "$UPDATER_DIR/launch-updater.sh" /usr/local/bin/syncdrive-updater
  ln -sf "$BIN_DIR/syncdrive-installer-linux-x64" /usr/local/bin/syncdrive-installer
fi

# 安裝 Ubuntu 26.04 應用程式選單與桌面捷徑
if [ -f "$UPDATER_DIR/SyncDrive-Updater.desktop" ]; then
  if [ -d /usr/share/applications ] && [ -w /usr/share/applications ]; then
    cp "$UPDATER_DIR/SyncDrive-Updater.desktop" /usr/share/applications/syncdrive-updater.desktop
    chmod 0644 /usr/share/applications/syncdrive-updater.desktop
  fi

  # 為常見桌面使用者放置可直接雙擊開啟的桌面捷徑
  for user_home in /home/* "$HOME"; do
    [ -d "$user_home" ] || continue
    for desk_dir in "$user_home/Desktop" "$user_home/桌面"; do
      if [ -d "$desk_dir" ]; then
        desk_file="$desk_dir/SyncDrive-Updater.desktop"
        cp "$UPDATER_DIR/SyncDrive-Updater.desktop" "$desk_file"
        chmod 0755 "$desk_file"
        owner_uid="$(stat -c '%u:%g' "$desk_dir" 2>/dev/null || true)"
        [ -z "$owner_uid" ] || chown "$owner_uid" "$desk_file" 2>/dev/null || true
        if command -v gio >/dev/null 2>&1; then
          gio set "$desk_file" metadata::trusted true 2>/dev/null || true
        fi
      fi
    done
  done
fi

# 設定並啟用 systemd 遠端更新代理服務 (syncdrive-update-agent)
if [ -d /run/systemd/system ] && [ "$(id -u)" -eq 0 ]; then
  cat > /etc/systemd/system/syncdrive-update-agent.service <<EOF
[Unit]
Description=SyncDrive T3 Remote Update Agent & Release Repository
After=network-online.target docker.service
Wants=network-online.target

[Service]
Type=simple
WorkingDirectory=$INSTALL_ROOT
Environment=SYNCDRIVE_INSTALL_DIR=$INSTALL_ROOT
ExecStart=$BIN_DIR/syncdrive-installer-linux-x64 agent
Restart=always
RestartSec=3

[Install]
WantedBy=multi-user.target
EOF
  systemctl daemon-reload >/dev/null 2>&1 || true
  systemctl enable syncdrive-update-agent >/dev/null 2>&1 || true
  systemctl restart syncdrive-update-agent >/dev/null 2>&1 || true
fi

echo "SyncDrive T3 更新器與桌面捷徑已部署至 $UPDATER_DIR"
