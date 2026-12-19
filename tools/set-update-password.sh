#!/usr/bin/env bash
# SyncDrive T3 — 設定 GCP 更新代理的「更新密碼」（UPDATE_AGENT_TOKEN）
#
# 用法：./tools/set-update-password.sh
#   在本機輸入兩次新密碼（畫面不顯示），透過 ssh 標準輸入寫進 GCP 主機
#   /opt/syncdrive_t3/updater/agent-token（root 0600）。密碼不會出現在指令列或紀錄裡。
#   代理每次請求都重新讀這個檔案，不必重啟服務，也不影響後端、模擬器與車輛。
#
# 注意：GCP 的 deploy/.env 若設了 UPDATE_AGENT_TOKEN，會優先於這個檔案。
set -euo pipefail

INSTANCE="${SYNC_INSTANCE:-syncdrive-t3}"
ZONE="${SYNC_ZONE:-asia-east1-a}"
TOKEN_FILE="/opt/syncdrive_t3/updater/agent-token"

read -rsp "新的更新密碼（至少 12 個字元，不可有空白）: " P1
echo
read -rsp "再輸入一次: " P2
echo

if [ "$P1" != "$P2" ]; then
  echo "兩次輸入不一樣，沒有變更" >&2
  exit 1
fi
if [ "${#P1}" -lt 12 ] || [[ "$P1" =~ [[:space:]] ]]; then
  echo "密碼至少 12 個字元，且不可有空白，沒有變更" >&2
  exit 1
fi

printf '%s\n' "$P1" | gcloud compute ssh "$INSTANCE" --zone "$ZONE" --command \
  "sudo install -m 600 -o root -g root /dev/stdin '$TOKEN_FILE' && sudo test -s '$TOKEN_FILE' && echo '已更新 GCP 更新密碼'"
unset P1 P2
