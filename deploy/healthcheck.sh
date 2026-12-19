#!/usr/bin/env bash
#
# 部署驗收。deploy.sh 會呼叫它決定要不要回滾，也可以自己跑。
#
#   ./deploy/healthcheck.sh
#   BASE_INTERNAL=http://10.140.0.5 BASE_EXTERNAL=http://10.140.0.5:3100 ./deploy/healthcheck.sh
#
# 檢查的不只是「服務有沒有起來」，還包括<strong>對外邊界有沒有真的擋住</strong>。
# 內部端點從對外埠打進去必須是 404——那是這套部署最容易在改動中被弄壞的一件事，
# 而且壞掉時服務看起來完全正常。

set -uo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
INTERNAL="${BASE_INTERNAL:-http://127.0.0.1}"
EXTERNAL="${BASE_EXTERNAL:-http://127.0.0.1:3100}"

# 對外端點需要金鑰。從 deploy/.env 讀——那個檔是 600 root，所以讀不到時用 sudo，
# 再讀不到就只跳過需要金鑰的檢查，不要讓整份驗收假性失敗。
API_KEY="${VTMS_API_KEY:-}"
if [ -z "$API_KEY" ] && [ -f "$ROOT/deploy/.env" ]; then
  API_KEY="$(grep '^VTMS_API_KEY=' "$ROOT/deploy/.env" 2>/dev/null | cut -d= -f2)"
  [ -z "$API_KEY" ] && API_KEY="$(sudo grep '^VTMS_API_KEY=' "$ROOT/deploy/.env" 2>/dev/null | cut -d= -f2)"
fi

# 內部（80 埠）走 nginx Basic Auth。與金鑰同樣的讀法：讀不到就不帶，
# 讓檢查照跑並以 401 呈現，而不是靜靜跳過。
WEB_USER="$(grep '^WEB_AUTH_USER=' "$ROOT/deploy/.env" 2>/dev/null | cut -d= -f2)"
WEB_PASS="$(grep '^WEB_AUTH_PASSWORD=' "$ROOT/deploy/.env" 2>/dev/null | cut -d= -f2)"
if [ -z "$WEB_PASS" ]; then
  WEB_USER="$(sudo grep '^WEB_AUTH_USER=' "$ROOT/deploy/.env" 2>/dev/null | cut -d= -f2)"
  WEB_PASS="$(sudo grep '^WEB_AUTH_PASSWORD=' "$ROOT/deploy/.env" 2>/dev/null | cut -d= -f2)"
fi
WEB_AUTH=()
[ -n "$WEB_PASS" ] && WEB_AUTH=(-u "${WEB_USER:-syncdrive}:$WEB_PASS")

# 對外那一側的瀏覽帳密（入口頁、文件、Swagger 用；API 本體仍是 x-api-key）
EXT_USER="$(grep '^EXTERNAL_AUTH_USER=' "$ROOT/deploy/.env" 2>/dev/null | cut -d= -f2)"
EXT_PASS="$(grep '^EXTERNAL_AUTH_PASSWORD=' "$ROOT/deploy/.env" 2>/dev/null | cut -d= -f2)"
if [ -z "$EXT_PASS" ]; then
  EXT_USER="$(sudo grep '^EXTERNAL_AUTH_USER=' "$ROOT/deploy/.env" 2>/dev/null | cut -d= -f2)"
  EXT_PASS="$(sudo grep '^EXTERNAL_AUTH_PASSWORD=' "$ROOT/deploy/.env" 2>/dev/null | cut -d= -f2)"
fi
EXT_AUTH=()
[ -n "$EXT_PASS" ] && EXT_AUTH=(-u "${EXT_USER:-partner}:$EXT_PASS")

# 廠商看圖台用的帳號：能進圖台與內部 API，不能進技術文件與內部 Swagger
VEN_USER="$(grep '^VENDOR_AUTH_USER=' "$ROOT/deploy/.env" 2>/dev/null | cut -d= -f2)"
VEN_PASS="$(grep '^VENDOR_AUTH_PASSWORD=' "$ROOT/deploy/.env" 2>/dev/null | cut -d= -f2)"
if [ -z "$VEN_PASS" ]; then
  VEN_USER="$(sudo grep '^VENDOR_AUTH_USER=' "$ROOT/deploy/.env" 2>/dev/null | cut -d= -f2)"
  VEN_PASS="$(sudo grep '^VENDOR_AUTH_PASSWORD=' "$ROOT/deploy/.env" 2>/dev/null | cut -d= -f2)"
fi

pass=0
fail=0

check() {
  local label="$1" url="$2" want="$3" key="${4:-}"
  local got
  local auth=()
  # 80 埠的請求要帶 Basic Auth；3100 走的是 x-api-key，兩者不混用。
  # key 傳 "noauth" 代表這一條就是要驗「沒帶憑證會不會被擋」，一律不補。
  if [ "$key" = "vendor" ]; then
    # 廠商帳號：驗證它進得了圖台、進不了技術文件
    auth=(-u "${VEN_USER:-vendor}:$VEN_PASS"); key=""
  elif [ "$key" != "noauth" ]; then
    # 順序不能反：INTERNAL 是 http://host、EXTERNAL 是 http://host:3100，
    # 前者的萬用比對<strong>也會吃掉後者</strong>，先比 EXTERNAL 才不會帶錯帳密
    # （2026-08-26 實測：對外五項全部拿到 401）
    case "$url" in
      "$EXTERNAL"/syncdrive-api/*) ;;   # API 走 x-api-key，不帶瀏覽帳密
      "$EXTERNAL"*) auth=("${EXT_AUTH[@]+"${EXT_AUTH[@]}"}") ;;
      # 80 埠只有內部入口、文件與內部 Swagger 需要 nginx 帳密；圖台與內部 API 由系統帳號登入保護
      "$INTERNAL"*) auth=("${WEB_AUTH[@]+"${WEB_AUTH[@]}"}") ;;
    esac
  else
    key=""
  fi
  if [ -n "$key" ]; then
    got="$(curl -s -o /dev/null -w '%{http_code}' --max-time 10 "${auth[@]+"${auth[@]}"}" -H "x-api-key: $key" "$url" || echo 000)"
  else
    got="$(curl -s -o /dev/null -w '%{http_code}' --max-time 10 "${auth[@]+"${auth[@]}"}" "$url" || echo 000)"
  fi
  if [ "$got" = "$want" ]; then
    printf '  \033[1;32m✓\033[0m %-46s %s\n' "$label" "$got"
    pass=$((pass + 1))
  else
    printf '  \033[1;31m✗\033[0m %-46s 期望 %s，實際 %s\n' "$label" "$want" "$got"
    fail=$((fail + 1))
  fi
}

echo "內部（${INTERNAL}）"
check "前端首頁"            "$INTERNAL/"                                        200
# 內部 API 有帳號登入：只帶 nginx 帳密時，公開的健康端點應通、需要登入的端點應被擋
check "內部 API：健康端點"   "$INTERNAL/syncdrive-api/datasource/ping"          200
check "內部 API 未登入必須被拒" "$INTERNAL/syncdrive-api/operation-shift/list"    401
check "內部 Swagger"        "$INTERNAL/api/docs"                                200
check "文件站"              "$INTERNAL/docs/"                                   200

if docker ps >/dev/null 2>&1; then DOCKER="docker"; else DOCKER="sudo docker"; fi
HAS_TIMETABLE_SHIFT="$($DOCKER exec -i syncdrive_postgres sh -c 'psql -X -q -At -U "$POSTGRES_USER" -d "$POSTGRES_DB"' <<'SQL' 2>/dev/null || echo t
SELECT EXISTS (
  SELECT 1 FROM operation_shifts
  WHERE jsonb_typeof(body->'scheduleOutput'->'plan'->'timelines') = 'array'
    AND jsonb_array_length(body->'scheduleOutput'->'plan'->'timelines') > 0
);
SQL
)"
HAS_PUBLISHED_MAP="$($DOCKER exec -i syncdrive_postgres sh -c 'psql -X -q -At -U "$POSTGRES_USER" -d "$POSTGRES_DB"' <<'SQL' 2>/dev/null || echo t
SELECT EXISTS (SELECT 1 FROM maps);
SQL
)"

echo "對外（${EXTERNAL}）"
check "對外入口頁"          "$EXTERNAL/"                                        200
check "對外文件站"          "$EXTERNAL/docs/"                                   200
check "對外 Swagger"        "$EXTERNAL/api/docs/public"                         200
if [ -n "$API_KEY" ]; then
  if [ "$HAS_TIMETABLE_SHIFT" = "f" ]; then
    check "班表班次（空庫尚無班表回 404）"      "$EXTERNAL/syncdrive-api/operation-shift/timetable/trips"       404 "$API_KEY"
    check "班表站點 ETA（空庫尚無班表回 404）"  "$EXTERNAL/syncdrive-api/operation-shift/timetable/station-etas" 404 "$API_KEY"
  else
    check "班表班次"            "$EXTERNAL/syncdrive-api/operation-shift/timetable/trips"       200 "$API_KEY"
    check "班表站點 ETA"        "$EXTERNAL/syncdrive-api/operation-shift/timetable/station-etas" 200 "$API_KEY"
  fi
  check "即時 ETA：依站"      "$EXTERNAL/syncdrive-api/vehicles/eta/by-station"    200 "$API_KEY"
  check "即時 ETA：依車"      "$EXTERNAL/syncdrive-api/vehicles/eta/by-vehicle"    200 "$API_KEY"
  # 訂單查詢：用不存在的 id，正確回應是 404。但「路由沒對外開放」也是 404，
  # 兩者要分得開——不帶金鑰時回 401 才證明路由存在且掛著守衛；若路由根本沒
  # 開放，ExternalPortGuard 會讓它在對外埠上直接 404，不會有 401 這一步。
  check "訂單查詢（車端用）存在"   "$EXTERNAL/syncdrive-api/order/queryById?id=x" 401 noauth
  check "訂單查詢（車端用）可打"   "$EXTERNAL/syncdrive-api/order/queryById?id=x" 404 "$API_KEY"
  # 金鑰要真的有在擋，不是宣告了但沒生效
  check "沒帶金鑰必須被拒"    "$EXTERNAL/syncdrive-api/vehicles/eta/by-station"    401 noauth
else
  printf '  \033[1;33m—\033[0m %s\n' "讀不到 VTMS_API_KEY，略過需要金鑰的 5 項檢查"
fi

echo "對外邊界"
check "內部端點不可從對外埠打到" "$EXTERNAL/syncdrive-api/operation-shift/list"  404
check "內部 Swagger 不可從對外埠打到" "$EXTERNAL/api/docs"                       404
check "資料庫查詢端點不可外露"   "$EXTERNAL/syncdrive-api/datasource/tables"     404
# 內部文件不該存在於對外那一側的檔案系統裡，不是靠權限擋
check "內部文件不可從對外埠取得" "$EXTERNAL/docs/使用者對話紀錄.md"              404
check "協議文件對外可取得"       "$EXTERNAL/docs/營運任務狀態協議.md"            200
check "內部文件（開發進度）同上" "$EXTERNAL/docs/TP13C_2-2-4_開發進度.md"        404
if [ -n "$EXT_PASS" ]; then
  check "對外入口沒帶帳密必須被拒" "$EXTERNAL/docs/"                             401 noauth
fi

echo "存取控制"
# 圖台與內部 API 不掛 nginx 帳密，改由系統帳號登入（Session）與權限保護；
# 內部入口、技術文件、內部 Swagger 仍要 nginx 帳密。
check "圖台不需 nginx 帳密（進系統登入頁）" "$INTERNAL/"                         200 noauth
check "內部 API 未登入必須被拒"   "$INTERNAL/syncdrive-api/operation-shift/list" 401 noauth
check "模擬控制未登入必須被拒"    "$INTERNAL/syncdrive-api/demo/simulation/status" 401 noauth
check "登入狀態查詢不需帳密"      "$INTERNAL/syncdrive-api/auth/me"              200 noauth
# 圖台與 API 不能再回 Basic 挑戰：瀏覽器一收到就會跳原生帳密視窗（2026-10-19 無限跳窗）
for path in / /syncdrive-api/auth/me /syncdrive-api/operation-shift/list; do
  if curl -s -o /dev/null -D - --max-time 10 "$INTERNAL$path" | grep -qi '^www-authenticate:'; then
    printf '  \033[1;31m✗\033[0m %-46s %s\n' "不可回 Basic 挑戰：$path" "收到 WWW-Authenticate"
    fail=$((fail + 1))
  else
    printf '  \033[1;32m✓\033[0m %-46s %s\n' "不可回 Basic 挑戰：$path" "無"
    pass=$((pass + 1))
  fi
done
if [ -n "$WEB_PASS" ]; then
  check "內部文件沒帶帳密必須被拒" "$INTERNAL/docs/"                            401 noauth
  check "內部 Swagger 沒帶帳密必須被拒" "$INTERNAL/api/docs"                     401 noauth
  check "內部入口沒帶帳密必須被拒"     "$INTERNAL/portal"                        401 noauth
  check "內部入口帶帳密可進入"         "$INTERNAL/portal"                        200
fi
if [ -n "$VEN_PASS" ]; then
  # 廠商 nginx 帳號的邊界：技術文件、內部 Swagger、內部入口進不去（圖台本身不再需要 nginx 帳密）
  check "廠商帳號可進圖台"         "$INTERNAL/"            200 vendor
  check "廠商帳號可打內部 API"     "$INTERNAL/syncdrive-api/datasource/ping" 200 vendor
  check "廠商帳號不可進技術文件"   "$INTERNAL/docs/"       401 vendor
  # 同一組帳密也是系統帳號（後端啟動時依 .env 建立），圖台登入頁要登得進去
  ven_body="$(printf '{"account_name":"%s","password":"%s"}' \
    "$(printf '%s' "${VEN_USER:-vendor}" | sed 's/[\\"]/\\&/g')" "$(printf '%s' "$VEN_PASS" | sed 's/[\\"]/\\&/g')")"
  got="$(curl -s -o /dev/null -w '%{http_code}' --max-time 10 -H 'Content-Type: application/json' \
    --data "$ven_body" "$INTERNAL/syncdrive-api/auth/login" || echo 000)"
  if [ "$got" = 200 ] || [ "$got" = 201 ]; then
    printf '  \033[1;32m✓\033[0m %-46s %s\n' "廠商帳號可登入系統" "$got"; pass=$((pass + 1))
  else
    printf '  \033[1;31m✗\033[0m %-46s 期望 200/201，實際 %s\n' "廠商帳號可登入系統" "$got"; fail=$((fail + 1))
  fi
  # 登入後要真的維持登入：cookie 必須在這個協定下被保存並帶回（http 下 Secure cookie 會被丟掉）
  jar="$(mktemp)"
  curl -s -o /dev/null --max-time 10 -c "$jar" -H 'Content-Type: application/json' --data "$ven_body" "$INTERNAL/syncdrive-api/auth/login" || true
  if curl -s --max-time 10 -b "$jar" "$INTERNAL/syncdrive-api/auth/me" | grep -q '"authenticated":true'; then
    printf '  \033[1;32m✓\033[0m %-46s %s\n' "登入後維持登入狀態" "OK"; pass=$((pass + 1))
  else
    printf '  \033[1;31m✗\033[0m %-46s %s\n' "登入後維持登入狀態" "登入 cookie 沒有被帶回"; fail=$((fail + 1))
  fi
  rm -f "$jar"
  check "廠商帳號不可進內部 Swagger" "$INTERNAL/api/docs"  401 vendor
  check "廠商帳號不可進內部入口"   "$INTERNAL/portal"      401 vendor
fi

echo "參數驗證"
check "值域外的參數回 400"  "$EXTERNAL/syncdrive-api/vehicles/eta/by-station?limit_per_station=99" 400 "$API_KEY"

echo "部署結構與同步資產"
if docker ps >/dev/null 2>&1; then DOCKER="docker"; else DOCKER="sudo docker"; fi
check_runtime() {
  local label="$1"; shift
  if "$@" >/dev/null 2>&1; then
    printf '  \033[1;32m✓\033[0m %-46s OK\n' "$label"; pass=$((pass + 1))
  else
    printf '  \033[1;31m✗\033[0m %-46s 失敗\n' "$label"; fail=$((fail + 1))
  fi
}
schema_ready() {
  $DOCKER exec -i syncdrive_postgres sh -c \
    'psql -X -q -At -U "$POSTGRES_USER" -d "$POSTGRES_DB"' <<'SQL' | grep -qx t
SELECT
  (SELECT character_maximum_length FROM information_schema.columns
   WHERE table_name='vehicles' AND column_name='vehicle_code') >= 64
  AND EXISTS (SELECT 1 FROM information_schema.columns
              WHERE table_name='vehicles' AND column_name='initial_mileage_km')
  AND to_regclass('public.syncdrive_schema_migrations') IS NOT NULL
  AND to_regclass('public.media_play_schedules') IS NOT NULL;
SQL
}
check_runtime "Migration 與必要欄位已就緒" schema_ready
active_map_ready() {
  if [ "$HAS_PUBLISHED_MAP" = "f" ]; then
    $DOCKER exec syncdrive_backend node -e 'require("/app/scripts/map-published-store.js");'
    return
  fi
  $DOCKER exec syncdrive_backend node -e '
    const s=require("/app/scripts/map-published-store.js"); const id=s.getActiveMapId();
    const hit=s.readPublishedEntry(id); if(!hit?.mapDocument) process.exit(1);
  '
}
media_files_ready() {
  $DOCKER exec syncdrive_backend node -e '
    const {Client}=require("pg"),fs=require("fs"),path=require("path");
    const c=new Client({host:process.env.DB_HOST,port:+process.env.DB_PORT,user:process.env.DB_USER,password:process.env.DB_PASSWORD,database:process.env.DB_NAME});
    (async()=>{await c.connect();const r=await c.query(`SELECT body #>> ARRAY[$$file$$,$$storageKey$$] key FROM media_library_items WHERE kind=$$media$$ AND COALESCE(body #>> ARRAY[$$file$$,$$storageKey$$],$$$$)<>$$$$`);await c.end();for(const x of r.rows){fs.accessSync(path.join(process.env.MEDIA_STORAGE_DIR||"/app/data/media","objects",x.key),fs.constants.R_OK)}})().catch(()=>process.exit(1));
  '
}
check_runtime "啟用地圖檔可讀且內容有效" active_map_ready
check_runtime "媒體資料庫引用的正式檔案可讀" media_files_ready

# ── 影像監控 ─────────────────────────────────────────────────
# 媒體服務要活著且後端連得到它的 API（帳密正確）；worker 要在跑；hook 不可從外面打到。
video_media_ready() {
  $DOCKER exec syncdrive_backend node -e '
    const a="Basic "+Buffer.from("vtms:"+process.env.VIDEO_MEDIAMTX_PASSWORD).toString("base64");
    fetch(process.env.VIDEO_MEDIAMTX_API_URL+"/v3/info",{headers:{Authorization:a}}).then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1));
  '
}
video_worker_running() {
  [ "$($DOCKER inspect -f '{{.State.Running}}' syncdrive_video_worker 2>/dev/null)" = true ]
}
video_recordings_writable() {
  $DOCKER exec syncdrive_video_worker sh -c 'f=/video/recordings/.hc.$$ && : > "$f" && rm -f "$f"'
}
check_runtime "影像媒體服務在線且後端帳密正確" video_media_ready
check_runtime "影像 worker 執行中" video_worker_running
check_runtime "錄影空間 worker 可寫入" video_recordings_writable
check "錄影 hook 不可從 nginx 打到" "$INTERNAL/syncdrive-api/video/internal/segment-complete" 404 noauth

# ── MQTT broker 的認證邊界 ────────────────────────────────────────
#
# 這一項是事後補的：broker 的設定曾經以「把 prod 蓋在 mosquitto.conf 上」的方式
# 掛載，而目錄裡那份是開發用的（allow_anonymous true）。發過一次 SIGHUP 之後
# mosquitto 讀到開發那份，匿名與錯誤密碼全部連得上——1883 是對全世界開放的，
# 而整個過程沒有任何錯誤訊息，前面 33 項也全數通過。
#
# 所以要真的去連一次。用 mosquitto_sub 從 broker 容器裡打，不必在主機上裝東西。
echo "MQTT 認證邊界"
# docker 可能需要 sudo，也可能不用——與上面讀 .env 同樣的處理方式
mqtt_denied() {
  local label="$1"; shift
  local out
  out="$($DOCKER exec syncdrive_mosquitto mosquitto_sub -h 127.0.0.1 \
        -t '$SYS/broker/version' -C 1 -W 3 "$@" 2>&1 || true)"
  # 拒絕的表現方式依層級不同：TLS 握手被擋（沒帶客戶端憑證）是連線被切斷，
  # MQTT 認證被擋（帳密錯）才會回 CONNACK 的 not authorised。兩種都要算通過。
  if printf '%s' "$out" | grep -qi 'not authorised\|Connection Refused\|refused\|connection was lost\|connection error\|TLS\|certificate'; then
    printf '\033[1;32m✓\033[0m %-40s 被拒\n' "$label"; pass=$((pass + 1))
  else
    printf '\033[1;31m✗\033[0m %-40s 竟然連得上——broker 沒有在驗證帳密\n' "$label"; fail=$((fail + 1))
  fi
}
if $DOCKER exec syncdrive_mosquitto sh -c 'command -v mosquitto_sub' >/dev/null 2>&1; then
  # 8883 是車端唯一的入口：沒有客戶端憑證一定要連不上
  mqtt_denied "MQTT 8883 無憑證必須被拒" -p 8883 --cafile /mosquitto/certs/ca-chain.crt
  # 1883 只給 docker 內部的後端，仍然要擋掉匿名
  mqtt_denied "MQTT 1883 匿名必須被拒" -p 1883
  mqtt_denied "MQTT 1883 錯誤密碼必須被拒" -p 1883 -u vtms-backend -P definitely-not-the-password
else
  printf '\033[1;33m略過\033[0m 容器裡沒有 mosquitto_sub，無法檢查 MQTT 認證\n'
fi

# ── 憑證剩餘效期 ────────────────────────────────────────────────
#
# 憑證到期是最安靜的一種故障：那天之前一切正常，那天之後全部連不上，而且原因
# 與任何一次改動都無關。deploy/mqtt-certs.timer 每天會自動續簽，但自動化本身也
# 會壞——timer 沒啟用、腳本執行失敗、續簽了卻沒重建 broker 容器。
#
# 所以在這裡直接檢查<strong>正在服役的那幾張憑證</strong>還剩多久。續簽門檻是
# 90 天（伺服器）與 365 天（中介），這裡用 30 天當紅線：低於它就代表自動續簽
# 已經連續失敗了一段時間，而距離真正停擺還有一個月可以處理。
echo "憑證效期"
CERT_MIN_DAYS="${CERT_MIN_DAYS:-30}"
cert_days() {
  local label="$1" path="$2"
  if ! $DOCKER exec syncdrive_mosquitto sh -c "[ -f $path ]" 2>/dev/null; then
    printf '  \033[1;33m—\033[0m %-46s 找不到\n' "$label"
    return
  fi
  # 容器裡沒有 openssl，用 mosquitto 一定有的方式拿不到日期，所以從主機讀。
  local host_path="$ROOT/mosquitto/certs/${path##*/}"
  local end
  end="$(openssl x509 -in "$host_path" -noout -enddate 2>/dev/null | cut -d= -f2)" \
    || end="$(sudo openssl x509 -in "$host_path" -noout -enddate 2>/dev/null | cut -d= -f2)"
  if [ -z "$end" ]; then
    printf '  \033[1;33m—\033[0m %-46s 讀不到\n' "$label"
    return
  fi
  local left end_ts
  end_ts="$(date -d "$end" +%s 2>/dev/null || true)"
  if [ -z "$end_ts" ] || [ "$end_ts" = "0" ]; then
    end_ts="$($DOCKER exec syncdrive_backend node -e 'const t=Date.parse(process.argv[1]);process.stdout.write(Number.isFinite(t)?String(Math.floor(t/1000)):"0")' "$end" 2>/dev/null || echo 0)"
  fi
  left=$(( ( ${end_ts:-0} - $(date +%s) ) / 86400 ))
  if [ "$left" -ge "$CERT_MIN_DAYS" ]; then
    printf '  \033[1;32m✓\033[0m %-46s 剩 %s 天\n' "$label" "$left"
    pass=$((pass + 1))
  else
    printf '  \033[1;31m✗\033[0m %-46s 剩 %s 天，低於 %s 天——自動續簽可能已失效\n' \
      "$label" "$left" "$CERT_MIN_DAYS"
    fail=$((fail + 1))
  fi
}
cert_days "broker 伺服器憑證"  /mosquitto/certs/server.crt
cert_days "中介 CA（簽車輛憑證用）" /mosquitto/certs/client-ca.crt
cert_days "根 CA"              /mosquitto/certs/ca.crt

printf '\n通過 %d 項，失敗 %d 項\n' "$pass" "$fail"
[ "$fail" -eq 0 ]
