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
# 用法：
#   ./pack-usb.sh --usb                     插好 USB 後執行：重包模擬器、放離線更新包，整包複製到 USB 並核對
#   ./pack-usb.sh --usb /Volumes/<USB名稱>   插了不只一支 USB 時指定
#   ./pack-usb.sh [--with-bundle] [--output <資料夾>]   只在本機產生資料夾
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$ROOT"
export PATH="/Applications/Docker.app/Contents/Resources/bin:/usr/local/bin:$PATH"

WITH_BUNDLE=false
USB_DIR="$ROOT/USB-安裝包"
TO_USB=false
USB_VOL=""
while [ $# -gt 0 ]; do
  case "$1" in
    --with-bundle) WITH_BUNDLE=true ;;
    --output) USB_DIR="$2"; shift ;;
    --usb)
      TO_USB=true; WITH_BUNDLE=true
      case "${2:-}" in /*) USB_VOL="${2%/}"; shift ;; esac ;;
    *) echo "不認得的參數：$1" >&2; exit 1 ;;
  esac
  shift
done

# 複製到 USB：先確認是哪一支、空間夠，再花時間打包
if [ "$TO_USB" = true ]; then
  if [ -z "$USB_VOL" ]; then
    FOUND=()
    for dev in $(diskutil list external physical | grep -oE 'disk[0-9]+s[0-9]+$' || true); do
      mp="$(diskutil info "$dev" | sed -n 's/^ *Mount Point: *//p')"
      case "$mp" in /Volumes/*) FOUND+=("$mp") ;; esac
    done
    [ "${#FOUND[@]}" -gt 0 ] || { echo "找不到 USB：請插上 USB 再執行一次" >&2; exit 1; }
    if [ "${#FOUND[@]}" -gt 1 ]; then
      echo "找到不只一支 USB，請指定其中一支：" >&2
      printf '  ./pack-usb.sh --usb "%s"\n' "${FOUND[@]}" >&2
      exit 1
    fi
    USB_VOL="${FOUND[0]}"
  fi
  case "$USB_VOL" in /Volumes/?*) ;; *) echo "USB 路徑要在 /Volumes/ 底下：$USB_VOL" >&2; exit 1 ;; esac
  mount | grep -qF " on $USB_VOL (" || { echo "USB 沒有掛載：$USB_VOL" >&2; exit 1; }
  FREE_MB="$(df -m "$USB_VOL" | awk 'NR==2 {print $4}')"
  # 上次放的安裝包會被換掉，它佔的空間也算可用
  OLD_MB="$(du -sm "$USB_VOL/SyncDrive-T3-安裝包" 2>/dev/null | cut -f1 || true)"
  FREE_MB=$((FREE_MB + ${OLD_MB:-0}))
  [ "$FREE_MB" -ge 3000 ] || { echo "USB 剩餘空間只有 ${FREE_MB} MB，至少要 3000 MB" >&2; exit 1; }
  # 放在自己的資料夾，USB 上其他檔案不動
  USB_DIR="$USB_VOL/SyncDrive-T3-安裝包"
  echo "==> 目標 USB：$USB_VOL"
  echo "==> 重新打包模擬器..."
  node "$ROOT/tools/build-simulator-package.mjs"
fi
# 下面會清掉舊的輸出資料夾：不是本工具產生的資料夾一律不碰
if [ -d "$USB_DIR" ] && [ -n "$(ls -A "$USB_DIR")" ] && [ ! -f "$USB_DIR/SyncDrive-更新器.sh" ]; then
  echo "$USB_DIR 不是空的，也不是安裝包資料夾，不覆蓋" >&2
  exit 1
fi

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
  cmp "$SDPKG" "$USB_DIR/$(basename "$SDPKG")" || { echo "複製後內容不符，USB 可能有問題" >&2; exit 1; }
  APP_VERSION="$(sed -n "s/^export const APP_VERSION = '\([^']*\)'.*/\1/p" "$ROOT/frontend/src/config/appVersion.ts")"
  PKG_SHA="$(python3 -c 'import json,sys; print(json.load(open(sys.argv[1]))["manifest"]["gitSha"])' "$ROOT/dist-releases/$(basename "$SDPKG").sdmeta.json" 2>/dev/null || true)"
  if [ "$(basename "$SDPKG")" != "syncdrive-t3-v$APP_VERSION.sdpkg" ] || ! git diff --quiet "${PKG_SHA:-無}" -- backend frontend deploy installer tools 2>/dev/null \
    || [ -n "$(git status --porcelain -- backend frontend deploy installer tools)" ]; then
    echo "    注意：這個更新包出版之後程式還有改動，改動沒有包進去"
  fi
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
5. 輸入共用密碼（跟現有主機的更新器同一組）。電腦沒有連網時不會核對，輸入的這組就是
   這台電腦以後的共用密碼，請先跟現有主機的一致，並且不要打錯。
6. 畫面會自動列出 USB 裡的安裝檔版本，不用連網、不用選檔案。按「下一步」：
   沒裝過的電腦會做「全新安裝」，裝過的會做「系統更新」；Docker 也會自動裝好。
7. 要做廠驗測試：系統裝好後按「下一步：系統檢查」，檢查跑完左側會出現
   「測試安裝」，照畫面按下一步（檢查有幾項失敗也可以繼續，例如這台電腦沒開 SSH 或防火牆）。模擬攝影機和示範影片會一起裝好。
8. 完成後電腦重開機，系統會自動啟動；登入桌面後會自動打開系統畫面。

安裝途中請不要拔 USB，也不要關電源或中斷網路。

USB 裡沒有 .sdpkg 檔（打包時沒有放）
在「更新版本來源」輸入更新密碼，按「連線」，會從 GCP 系統更新倉庫下載（約 2 GB）。
EOF

# macOS 寫到 exFAT 時會多出 ._ 開頭的檔案，Linux 上看起來像壞掉的安裝檔
find "$USB_DIR" -name '._*' -type f -delete

printf '\n\033[1;32m✓ USB-安裝包 已準備就緒\033[0m\n'
printf '  位置：%s（共 %s）\n' "$USB_DIR" "$(du -sh "$USB_DIR" | cut -f1 | tr -d ' ')"
ls -lh "$USB_DIR"
