#!/usr/bin/env bash
# SyncDrive T3 — 設定 GCP 主機的「更新密碼」（UPDATE_AGENT_TOKEN，也是更新倉庫的密碼）
#
# 用法：./tools/set-update-password.sh
#   在本機輸入兩次新密碼（畫面不顯示），透過 ssh 標準輸入寫進 GCP 主機的
#   deploy/.env（UPDATE_AGENT_TOKEN）。密碼不會出現在指令列或紀錄裡。
#   更新代理每次請求都重新讀 .env，立刻生效；主系統的「系統資料更新」也要用這組密碼，
#   所以會重建後端容器（約 30 秒）並重新載入網頁入口。不影響模擬器與車輛。
#
# 目標主機見 deploy/gcp-host.sh（GCP_HOST 可覆寫）。
# 模擬器入口密碼另外存在模擬器裡，這裡不會跟著改。
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
# shellcheck source=../deploy/gcp-host.sh
. "$ROOT/deploy/gcp-host.sh"

read -rsp "新的更新密碼（至少 12 個字元）: " P1
echo
read -rsp "再輸入一次: " P2
echo

if [ "$P1" != "$P2" ]; then
  echo "兩次輸入不一樣，沒有變更" >&2
  exit 1
fi
# .env 由 docker compose 讀：$ 會被當成變數、引號與反斜線會被吃掉，# 之後是註解
if [ "${#P1}" -lt 12 ] || [[ "$P1" =~ [[:space:]\$\'\"\\\`#] ]]; then
  echo "密碼至少 12 個字元，且不可有空白或 \$ ' \" \\ \` # ，沒有變更" >&2
  exit 1
fi

# 第一行是密碼（遠端先讀掉、放進環境變數），其餘是要在遠端執行的步驟
{ printf '%s\n' "$P1"; cat <<'REMOTE'; } | gcp_ssh "sudo bash -c 'read -r PW; export PW; exec bash -s -- $REMOTE_DIR'"
set -euo pipefail
ROOT="$1"
ENV_FILE="$ROOT/deploy/.env"
[ -f "$ENV_FILE" ] || { echo "找不到 $ENV_FILE" >&2; exit 1; }
TMP="$ENV_FILE.tmp.$$"
awk 'BEGIN{done=0}
  /^UPDATE_AGENT_TOKEN=/ {print "UPDATE_AGENT_TOKEN=" ENVIRON["PW"]; done=1; next}
  {print}
  END{if(!done) print "UPDATE_AGENT_TOKEN=" ENVIRON["PW"]}' "$ENV_FILE" > "$TMP"
chmod --reference="$ENV_FILE" "$TMP"
chown --reference="$ENV_FILE" "$TMP"
mv "$TMP" "$ENV_FILE"
unset PW
echo "已寫入 GCP 主機的更新密碼"
cd "$ROOT"
docker compose -f deploy/docker-compose.prod.yml --env-file deploy/.env up -d --no-build --no-deps backend >/dev/null
# 只重建後端時網頁入口還記著舊位址，要重新載入，不然會 502
for i in $(seq 1 60); do
  [ "$(docker inspect -f '{{.State.Health.Status}}' syncdrive_backend 2>/dev/null)" = healthy ] && break
  sleep 3
done
docker exec syncdrive_web nginx -s reload >/dev/null 2>&1
curl -fsS -o /dev/null --max-time 10 http://127.0.0.1/healthz && echo "後端已用新密碼重新啟動"
REMOTE
unset P1 P2
