#!/usr/bin/env bash
#
# 一鍵安裝。<strong>雲端 VM 與進場實體伺服器共用同一支</strong>，跑一次即可，
# 之後更新用 deploy.sh。
#
#   sudo ./deploy/bootstrap.sh
#
# <strong>安裝一律使用現成映像，不在目標機器建置。</strong>目標機器就算有網路也一樣
# ——在上面 npm ci、docker pull，裝出來的東西就取決於「那一天 registry 給了什麼」，
# 測試過的與現場跑的不再是同一份，而這種問題最難查，因為程式碼完全沒動。
#
# 映像來源依序：
#
#   1. deploy/images/*.tar  → docker load（安裝包帶來的，完全不碰網路）
#   2. 本機 docker 已有該標籤 → 直接用（打包機自己安裝時就是這條）
#   3. 都沒有 → 停下來並說明，除非明確加 --build
#
#   --build   在這台機器建置。只有打包機該用，或臨時除錯。會拉 base image
#             與 npm 套件，因此有版本漂移風險。
#
# 做的事：確認 Docker、產生 deploy/.env、設定主機防火牆、起服務、收緊時序資料
# 壓縮政策。每一步都可重複執行，做過的會跳過。

set -euo pipefail

ALLOW_BUILD=false
for arg in "$@"; do
  case "$arg" in
    --build) ALLOW_BUILD=true ;;
    *) echo "未知參數：$arg" >&2; exit 2 ;;
  esac
done

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

log() { printf '\033[1;36m==>\033[0m %s\n' "$*"; }
warn() { printf '\033[1;33m警告：\033[0m %s\n' "$*"; }
die() { printf '\033[1;31m失敗：\033[0m %s\n' "$*" >&2; exit 1; }

COMPOSE_FILE="deploy/docker-compose.prod.yml"
ENV_FILE="$ROOT/deploy/.env"
IMAGE_DIR="$ROOT/deploy/images"
mkdir -p "$ROOT/releases"

# ── 1. Docker ───────────────────────────────────────────────
if command -v docker >/dev/null 2>&1; then
  log "Docker 已安裝：$(docker --version)"
elif [ -d "$IMAGE_DIR" ]; then
  # 有離線包卻沒有 Docker：這台機器多半也沒有外網，裝不了
  die "沒有 Docker，而且這是離線安裝。請先由系統管理員安裝 Docker Engine 與 compose plugin。"
else
  log "安裝 Docker"
  curl -fsSL https://get.docker.com | sh \
    || die "Docker 安裝失敗（無外網？）。請改用離線安裝包，或先手動安裝 Docker。"
  if [ -n "${SUDO_USER:-}" ]; then
    usermod -aG docker "$SUDO_USER" || true
    warn "已把 $SUDO_USER 加入 docker 群組——需重新登入才會生效"
  fi
fi

docker compose version >/dev/null 2>&1 \
  || die "找不到 docker compose plugin，請安裝 docker-compose-plugin"

# ── 2. 環境變數 ─────────────────────────────────────────────
if [ -f "$ENV_FILE" ]; then
  log "deploy/.env 已存在，保留不動"
else
  log "由 .env.example 產生 deploy/.env，並隨機產生密鑰"
  cp "$ROOT/deploy/.env.example" "$ENV_FILE"
  DB_PASSWORD="$(openssl rand -base64 24 | tr -d '/+=' | head -c 24)"
  API_KEY="$(openssl rand -hex 24)"
  sed -i.bak "s|^DB_PASSWORD=.*|DB_PASSWORD=${DB_PASSWORD}|" "$ENV_FILE"
  sed -i.bak "s|^VTMS_API_KEY=.*|VTMS_API_KEY=${API_KEY}|" "$ENV_FILE"
  rm -f "$ENV_FILE.bak"
  chmod 600 "$ENV_FILE"
  log "對外 API 金鑰（交給協力廠商）：${API_KEY}"
fi

COMPOSE="docker compose -f $COMPOSE_FILE --env-file $ENV_FILE"

set_env() {  # set_env KEY VALUE — 就地改寫 deploy/.env 的一行
  sed -i.bak "s|^$1=.*|$1=$2|" "$ENV_FILE" && rm -f "$ENV_FILE.bak"
}
read_env() { grep "^$1=" "$ENV_FILE" | cut -d= -f2; }
append_if_missing() {  # append_if_missing KEY=VALUE — 舊 .env 沒有這個 KEY 時補一行
  local key="${1%%=*}"
  grep -q "^${key}=" "$ENV_FILE" || echo "$1" >> "$ENV_FILE"
}

# ── 2a. 補齊舊版 .env 缺的變數 ───────────────────────────────
# 這幾個是後來才加的設定；由既有 .env（在這支腳本學會寫它們之前就存在）升級的
# 機器不會自動長出來，必須在這裡補，否則對應功能會用預設值悄悄壞掉
# （例：MQTT_PUBLIC_HOST 沒填就回 127.0.0.1，廠商連不上；EXTERNAL_AUTH_* 沒填，
# /auth/token 直接 503）。
append_if_missing "EXTERNAL_AUTH_USER="
append_if_missing "EXTERNAL_AUTH_PASSWORD="
append_if_missing "MQTT_PUBLIC_HOST="
append_if_missing "MQTT_PUBLIC_PORT=8883"
append_if_missing "VIDEO_MEDIAMTX_PASSWORD="
append_if_missing "VIDEO_ALLOWED_NETWORKS=10.0.0.0/8,172.16.0.0/12,192.168.0.0/16"
append_if_missing "VIDEO_PUBLISH_PASSWORD="
append_if_missing "VIDEO_HOOK_SECRET="
append_if_missing "VIDEO_SECRET_KEY="
append_if_missing "VIDEO_WEBRTC_PUBLIC_HOST="

# 影像監控的內部密鑰：只補空的，不覆寫（VIDEO_SECRET_KEY 換掉會讓已存的來源密碼解不開）
for key in VIDEO_MEDIAMTX_PASSWORD VIDEO_PUBLISH_PASSWORD VIDEO_HOOK_SECRET; do
  [ -n "$(read_env "$key")" ] || set_env "$key" "$(openssl rand -hex 18)"
done
[ -n "$(read_env VIDEO_SECRET_KEY)" ] || set_env VIDEO_SECRET_KEY "$(openssl rand -hex 32)"

# 更新器全新安裝時會帶入雲端對外 IP（網卡上只看得到內網 IP）與車輛連線對外開放
if [ -z "$(read_env MQTT_PUBLIC_HOST)" ] && [ -n "${SYNCDRIVE_PUBLIC_HOST:-}" ]; then
  set_env MQTT_PUBLIC_HOST "$SYNCDRIVE_PUBLIC_HOST"
  log "MQTT_PUBLIC_HOST 使用更新器偵測到的對外位址：${SYNCDRIVE_PUBLIC_HOST}"
fi
[ -n "${SYNCDRIVE_MQTT_BIND:-}" ] && set_env MQTT_BIND "$SYNCDRIVE_MQTT_BIND"
if [ -z "$(read_env MQTT_PUBLIC_HOST)" ]; then
  DETECTED_IP="$(hostname -I 2>/dev/null | awk '{print $1}' || true)"
  if [ -z "$DETECTED_IP" ] && command -v curl >/dev/null 2>&1; then
    DETECTED_IP="$(curl -fsS -m 3 https://ifconfig.me 2>/dev/null || true)"
  fi
  if [ -n "$DETECTED_IP" ]; then
    set_env MQTT_PUBLIC_HOST "$DETECTED_IP"
    log "MQTT_PUBLIC_HOST 未設定，已自動偵測本機位址並填入：${DETECTED_IP}（如非對外位址請手動修正 deploy/.env）"
  else
    set_env MQTT_PUBLIC_HOST "127.0.0.1"
    log "警告：MQTT_PUBLIC_HOST 未偵測到網卡 IP，暫填 127.0.0.1；如需外部車輛連線請修改 deploy/.env 後重啟 backend"
  fi
fi
# WebRTC 的 ICE 位址：瀏覽器要直連媒體服務的 UDP 8189，預設與 MQTT 對外位址相同
if [ -z "$(read_env VIDEO_WEBRTC_PUBLIC_HOST)" ] && [ -n "$(read_env MQTT_PUBLIC_HOST)" ]; then
  set_env VIDEO_WEBRTC_PUBLIC_HOST "$(read_env MQTT_PUBLIC_HOST)"
fi

# ── 2b. 兩組瀏覽帳密 ────────────────────────────────────────
# 內部（80）與對外（3100）各自一組，刻意不共用：對外那組是要交出去的，
# 換發時不該連我方自己的入口一起換。缺任一檔 nginx 會拒絕啟動——那是刻意的，
# 寧可服務起不來，也不要以為有保護但其實沒有。
make_htpasswd() {  # make_htpasswd <檔案> <使用者變數> <密碼變數> <預設使用者> <說明>
  local file="$1" user_key="$2" pass_key="$3" default_user="$4" label="$5"
  if [ -f "$file" ]; then
    log "$label 帳密檔已存在，保留不動"
    if [ "$user_key" = "EXTERNAL_AUTH_USER" ] && [ -z "$(read_env "$pass_key")" ]; then
      log "警告：$file 已存在但 deploy/.env 沒有 ${pass_key}——這是舊版留下的缺口"\
"（該功能是後來才加的）。POST /syncdrive-api/auth/token 會回 503。"\
"請把當初產生 $file 時印出的密碼手動填進 deploy/.env 的 ${user_key}／${pass_key}，"\
"或改兩邊密碼一起換發後重啟 backend。"
    fi
    return
  fi
  local user pass
  user="$(read_env "$user_key")"; user="${user:-$default_user}"
  pass="$(read_env "$pass_key")"
  if [ -z "$pass" ]; then
    pass="$(openssl rand -base64 18 | tr -d '/+=' | head -c 18)"
    set_env "$user_key" "$user"
    set_env "$pass_key" "$pass"
  fi
  # apr1 是 nginx 與 apache 都認得的格式，不必額外裝 apache2-utils
  printf '%s:%s\n' "$user" "$(openssl passwd -apr1 "$pass")" > "$file"
  chmod 644 "$file"
  log "$label 帳密：${user} / ${pass}"
}

make_htpasswd "$ROOT/deploy/.htpasswd" \
  WEB_AUTH_USER WEB_AUTH_PASSWORD docs "內部文件（80 埠）"
make_htpasswd "$ROOT/deploy/.htpasswd-external" \
  EXTERNAL_AUTH_USER EXTERNAL_AUTH_PASSWORD partner "對外入口（3100 埠）"
make_htpasswd "$ROOT/deploy/.htpasswd-vendor" \
  VENDOR_AUTH_USER VENDOR_AUTH_PASSWORD vendor "廠商看圖台（80 埠）"

# 80 埠的外層（圖台與內部 API）：內部與廠商兩個帳號都放行。
# 文件與內部 Swagger 另外用只含內部帳號的 .htpasswd——廠商拿得到圖台，
# 拿不到演算法與系統結構。合併成一個檔而不是在 nginx 疊兩個 auth_basic，
# 是因為 nginx 一個 location 只認一個帳密檔。
cat "$ROOT/deploy/.htpasswd" "$ROOT/deploy/.htpasswd-vendor" > "$ROOT/deploy/.htpasswd-web"
chmod 644 "$ROOT/deploy/.htpasswd-web"

# ── 2c-0. 先匯入／建置映像（讓下方離線產生 MQTT 密碼檔時已有 mosquitto 映像）──
IMAGE_TAG_VALUE="$(grep '^IMAGE_TAG=' "$ENV_FILE" | cut -d= -f2)"
IMAGE_TAG_VALUE="${IMAGE_TAG_VALUE:-latest}"
have_local_images() {
  docker image inspect "syncdrive-backend:$IMAGE_TAG_VALUE" >/dev/null 2>&1 \
    && docker image inspect "syncdrive-web:$IMAGE_TAG_VALUE" >/dev/null 2>&1
}

if [ -d "$IMAGE_DIR" ] && compgen -G "$IMAGE_DIR/*.tar" >/dev/null; then
  log "由安裝包匯入離線映像（不碰網路）"
  for tarball in "$IMAGE_DIR"/*.tar; do
    log "  docker load < $(basename "$tarball")"
    docker load -i "$tarball"
  done
elif have_local_images; then
  log "使用本機既有映像 :$IMAGE_TAG_VALUE"
elif [ "$ALLOW_BUILD" = true ]; then
  warn "在這台機器建置映像——會拉取鎖定 digest 的 base image 與 npm 套件"
  $COMPOSE build
else
  die "找不到映像（deploy/images/*.tar 不存在，本機也沒有 :${IMAGE_TAG_VALUE}）。
   正常安裝請使用離線安裝包，或加 --build 在此建置。"
fi

# ── 2c. MQTT 帳密與 ACL ─────────────────────────────────────
# broker 以 mosquitto.prod.conf 啟動（關閉匿名），沒有帳密檔就沒有人連得進來。
# 用一次性容器產生，不能等服務起來再產——服務起不來正是因為缺這個檔。
MQTT_PWFILE="$ROOT/mosquitto/config/passwordfile"
MQTT_CREDS="$ROOT/deploy/mqtt-credentials.txt"
if [ -f "$MQTT_PWFILE" ]; then
  log "MQTT 帳密檔已存在，保留不動"
else
  log "產生 MQTT 帳密（僅後端內部連線用）"
  if docker image inspect syncdrive-offline/mosquitto:2 >/dev/null 2>&1; then
    MOSQ_IMAGE="syncdrive-offline/mosquitto:2"
  else
    MOSQ_IMAGE="$(awk '$1=="mosquitto" {print $2"@"$3}' "$ROOT/deploy/images.lock")"
  fi
  mosq_passwd() {  # mosq_passwd <-c|""> user pass
    docker run --rm -v "$ROOT/mosquitto/config:/mosquitto/config" "$MOSQ_IMAGE" \
      mosquitto_passwd $1 -b /mosquitto/config/passwordfile "$2" "$3"
  }
  gen() { openssl rand -base64 18 | tr -d '/+=' | head -c 18; }

  # vtms-simulator 帳號已移除：那是給示範模擬器用的身分，可以代所有車輛發布，
  # 已不該存在。車輛（含模擬器）改用 TLS 客戶端憑證連線 8883（見
  # deploy/mqtt-certs.sh），不再逐台申請密碼——密碼檔只服務 1883 那個
  # docker 內部網路帳號，車輛從未使用也不該使用它。
  BACKEND_PW="$(gen)"
  mosq_passwd -c vtms-backend "$BACKEND_PW"
  set_env MQTT_BACKEND_PASSWORD "$BACKEND_PW"

  {
    echo "# SyncDrive T3 MQTT 帳密（產生於 $(date '+%Y-%m-%d %H:%M:%S')）"
    echo "# 僅後端內部連線（1883，docker 網路內）用。車端一律走 8883 的 TLS 客戶端"
    echo "# 憑證（deploy/mqtt-certs.sh 產生），沒有帳密可用也不需要。"
    echo "vtms-backend    $BACKEND_PW    # 後端自用"
  } > "$MQTT_CREDS"
  chmod 600 "$MQTT_CREDS"
  # mosquitto 容器內以 uid 1883 執行，而 mosquitto_passwd 產出的檔案是 600 root
  # ——不改擁有者的話 broker 讀不到自己的密碼檔，會反覆重啟並在日誌印
  # "Unable to open pwfile"（2026-08-26 實測）。
  chown 1883:1883 "$MQTT_PWFILE" && chmod 600 "$MQTT_PWFILE"
  log "車輛帳密已寫入 deploy/mqtt-credentials.txt（600）"
fi

# ── 2d. MQTT TLS 憑證體系（8883 雙向憑證與車端簽發中介 CA）────
CERT_DIR="$ROOT/mosquitto/certs"
if [ -f "$CERT_DIR/server.crt" ] && [ -f "$CERT_DIR/client-ca.key" ] && [ -f "$CERT_DIR/ca-chain.crt" ]; then
  log "MQTT TLS 憑證已存在，保留不動"
else
  CERT_HOST="$(read_env MQTT_PUBLIC_HOST)"
  CERT_HOST="${CERT_HOST:-127.0.0.1}"
  log "產生 MQTT TLS 根 CA、中介 CA 與伺服器憑證（主機位址：${CERT_HOST}）"
  "$ROOT/deploy/mqtt-certs.sh" "$CERT_HOST"
fi

# ── 3. 主機防火牆 ───────────────────────────────────────────
# 只放行 SSH、80（我方）、3100（協力廠商）。雲端上這是第二道（第一道是 VPC
# 規則）；進場主機上這往往是唯一一道，所以三種常見工具都要能處理。
open_ports=(22 80 3100)
# 已裝更新代理就保留它的埠（重設防火牆時不能把遠端更新的入口關掉）；MQTT 對外開放時放行 8883
agent_port="$(read_env UPDATE_AGENT_PORT || true)"
[ -f /etc/systemd/system/syncdrive-update-agent.service ] && open_ports+=("${agent_port:-9443}")
[ "$(read_env MQTT_BIND || true)" = "0.0.0.0" ] && open_ports+=(8883)
if command -v ufw >/dev/null 2>&1; then
  log "設定 ufw"
  ufw --force reset >/dev/null
  ufw default deny incoming >/dev/null
  ufw default allow outgoing >/dev/null
  for p in "${open_ports[@]}"; do ufw allow "$p"/tcp >/dev/null; done
  ufw --force enable >/dev/null
  ufw status
elif command -v firewall-cmd >/dev/null 2>&1; then
  log "設定 firewalld"
  for p in "${open_ports[@]}"; do
    firewall-cmd --permanent --add-port="$p"/tcp >/dev/null
  done
  firewall-cmd --reload >/dev/null
  firewall-cmd --list-ports
else
  warn "找不到 ufw 或 firewalld，略過主機防火牆設定。"
  warn "請自行確認只有 ${open_ports[*]} 對外開放——尤其 3100 是給協力廠商的唯一入口。"
fi

# ── 5. 先啟動資料庫、執行基礎建表與 Migration，再拉起全套服務 ──
COMPOSE_PROFILES_VAL="$(grep '^COMPOSE_PROFILES=' "$ENV_FILE" 2>/dev/null | cut -d= -f2 || echo bundled-db)"
if printf '%s' "${COMPOSE_PROFILES_VAL:-bundled-db}" | grep -q "bundled-db"; then
  log "啟動內建資料庫並等待就緒"
  DB_U="$(grep '^DB_USER=' "$ENV_FILE" | cut -d= -f2)"
  DB_N="$(grep '^DB_NAME=' "$ENV_FILE" | cut -d= -f2)"
  $COMPOSE up -d --no-build postgres
  for _ in $(seq 1 60); do
    $COMPOSE exec -T postgres sh -c 'pg_isready -h 127.0.0.1 -p 5432 -U "$POSTGRES_USER" -d "$POSTGRES_DB" -q && psql -h 127.0.0.1 -U "$POSTGRES_USER" -d "$POSTGRES_DB" -c "SELECT 1" >/dev/null 2>&1' && break
    sleep 2
  done

  log "檢查並初始化空資料庫基礎資料表與 Migration"
  $COMPOSE run --rm --no-deps --entrypoint node backend --no-flush-bytecode dist/database/init-empty-schema.js
  if [ -x "$ROOT/deploy/migrate.sh" ]; then
    DOCKER=docker DB_CONTAINER=syncdrive_postgres "$ROOT/deploy/migrate.sh"
    DOCKER=docker DB_CONTAINER=syncdrive_postgres "$ROOT/deploy/migrate.sh" --verify
  fi

  # ── 6. 時序資料壓縮政策 ─────────────────────────────────
  log "收緊時序資料壓縮政策（1 天後壓縮）"
  DB_U="$(grep '^DB_USER=' "$ENV_FILE" | cut -d= -f2)"
  DB_N="$(grep '^DB_NAME=' "$ENV_FILE" | cut -d= -f2)"
  $COMPOSE exec -T postgres psql -U "$DB_U" -d "$DB_N" <<'SQL' \
    || warn "政策調整略過"
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM timescaledb_information.hypertables
    WHERE hypertable_name = 'telemetry_logs' AND NOT compression_enabled
  ) THEN
    ALTER TABLE telemetry_logs SET (
      timescaledb.compress,
      timescaledb.compress_segmentby = 'vehicle_code'
    );
  END IF;
END $$;
SELECT remove_compression_policy('telemetry_logs', if_exists => true);
SELECT add_compression_policy('telemetry_logs', INTERVAL '1 day');
SQL
else
  log "使用外部資料庫（COMPOSE_PROFILES 未含 bundled-db），執行基礎資料表初始化"
  $COMPOSE run --rm --no-deps --entrypoint node backend --no-flush-bytecode dist/database/init-empty-schema.js
fi

log "啟動全套服務容器"
$COMPOSE up -d --no-build

log "完成。接著跑 ./deploy/healthcheck.sh 驗收"
if [ -f "$ROOT/deploy/seed/data.sql" ] || [ -f "$ROOT/deploy/seed/seed.dump" ]; then
  log "偵測到種子資料，可用 ./deploy/seed-restore.sh 匯入班表、地圖與內建媒體"
fi
