#!/usr/bin/env bash
#
# SyncDrive T3 — 產出 USB 安裝更新包（帶去現場，插在要安裝或更新的電腦上）
#
# 產出的「USB-安裝包/」內含：
#   1. SyncDrive-更新器.sh            按右鍵「以程式執行」：取得管理員權限、開啟更新器
#   2. syncdrive-installer-linux-x64  更新器單一執行檔（零相依，全新電腦也能跑；內含離線 Docker 安裝流程）
#   3. 使用說明.txt
#   4. （加 --with-bundle 時）syncdrive-t3-v<版本>.sdpkg：現場沒網路時的離線更新包
#
# 預設不放更新包：更新器開啟後連 GCP 系統更新倉庫下載最新版（要更新密碼）。
#
# 用法：./pack-usb.sh [--with-bundle] [--output <資料夾>]
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$ROOT"
export PATH="/Applications/Docker.app/Contents/Resources/bin:/usr/local/bin:$PATH"

WITH_BUNDLE=false
USB_DIR="$ROOT/USB-安裝包"
while [ $# -gt 0 ]; do
  case "$1" in
    --with-bundle) WITH_BUNDLE=true ;;
    --output) USB_DIR="$2"; shift ;;
    *) echo "不認得的參數：$1" >&2; exit 1 ;;
  esac
  shift
done

echo "==> [1/2] 建置更新器單一執行檔..."
npm --prefix "$ROOT/installer" run build:sea
LINUX_BIN="$ROOT/installer/dist-bin/syncdrive-installer-linux-x64"
[ -f "$LINUX_BIN" ] || { echo "找不到 $LINUX_BIN" >&2; exit 1; }

echo "==> [2/2] 組裝 $USB_DIR ..."
rm -rf "$USB_DIR"
mkdir -p "$USB_DIR"
cp "$LINUX_BIN" "$USB_DIR/syncdrive-installer-linux-x64"
cp "$ROOT/deploy/updater/launch-updater.sh" "$USB_DIR/SyncDrive-更新器.sh"
chmod 0755 "$USB_DIR/syncdrive-installer-linux-x64" "$USB_DIR/SyncDrive-更新器.sh"

# 模擬器安裝包（tools/build-simulator-package.mjs 產生）：有就一起放，裝模擬器不用連網
if [ -f "$ROOT/dist-releases/repo/simulator/latest.json" ]; then
  echo "    放入模擬器安裝包"
  cp -R "$ROOT/dist-releases/repo/simulator" "$USB_DIR/simulator"
fi

if [ "$WITH_BUNDLE" = true ]; then
  SDPKG="$(ls -t "$ROOT"/dist-releases/repo/v*/syncdrive-t3-v*.sdpkg "$ROOT"/dist-releases/syncdrive-t3-v*.sdpkg 2>/dev/null | head -n 1 || true)"
  [ -n "$SDPKG" ] || { echo "找不到 .sdpkg 更新包：先執行 tools/build-update-bundle.sh" >&2; exit 1; }
  echo "    放入離線更新包 $(basename "$SDPKG")"
  cp "$SDPKG" "$USB_DIR/"
fi

cat > "$USB_DIR/使用說明.txt" <<'EOF'
SyncDrive T3 USB 安裝更新包

適用：Ubuntu（x86_64）電腦，全新電腦或已安裝系統的電腦都可以。
USB 請格式化成 exFAT 或 ext4（FAT32 會讓檔案失去執行權限）。

步驟
1. 把 USB 插在要安裝或更新的電腦上，打開 USB 資料夾。
2. 對「SyncDrive-更新器.sh」按右鍵，選「以程式執行」（Run as a Program）。
   沒有這個選項時：在 USB 資料夾空白處按右鍵「在終端機開啟」，輸入
       bash SyncDrive-更新器.sh
3. 跳出密碼視窗時，輸入這台電腦的登入密碼（安裝要系統管理員權限）。
4. 瀏覽器會打開「SyncDrive T3 安裝更新器」，自動檢查這台電腦有沒有安裝系統。
5. 在「更新版本來源」輸入更新密碼，按「連線」，連到 GCP 系統更新倉庫。
6. 按下一步：未安裝的電腦會做「全新安裝」，已安裝的會做「系統更新」。
   更新包約 2 GB，會先下載再安裝；Docker 也會自動裝好。
7. 完成後：
   - 電腦重開機，系統會自動啟動；登入桌面後會自動打開系統畫面。
   - 完成畫面會顯示系統網址與遠端更新用的金鑰，請記下來。

現場沒有網路
用帶有 .sdpkg 檔的 USB（打包時加 --with-bundle），在更新器第一頁打開「進階模式」，
選 USB 上的 .sdpkg 檔。

安裝途中請不要拔 USB 以外的電源或網路；更新器已複製到電腦上，拔 USB 不影響。
EOF

printf '\n\033[1;32m✓ USB-安裝包 已準備就緒\033[0m\n'
printf '  位置：%s（共 %s）\n' "$USB_DIR" "$(du -sh "$USB_DIR" | cut -f1 | tr -d ' ')"
ls -lh "$USB_DIR"
