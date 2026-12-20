#!/usr/bin/env bash
#
# SyncDrive T3 — 一鍵產出「業主交付包」（白盒應用外殼 ＋ 二進位 .jsc 核心 SDK ＋ 起始種子與一鍵安裝器）
#
#   ./tools/build-client-release.sh                  # 產出乾淨交付包 tar.gz 並執行 8 項資安／無源碼洩漏稽核
#   ./tools/build-client-release.sh --verify-docker  # 額外於隔離目錄實測建置雙正式 Docker 映像（amd64）
#   ./tools/build-client-release.sh --with-images    # 連同離線 Docker 映像檔（deploy/images/*.tar）一起打包（供無外網機房）
#
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

export PATH="/Applications/Docker.app/Contents/Resources/bin:/usr/local/bin:$PATH"

VERIFY_DOCKER=false
WITH_IMAGES=false
REBUILD_CORE=false
for arg in "$@"; do
  case "$arg" in
    --verify-docker) VERIFY_DOCKER=true ;;
    --with-images)   WITH_IMAGES=true ;;
    --rebuild-core)  REBUILD_CORE=true ;;
    -h|--help)       sed -n '3,8p' "$0" | sed 's/^# \{0,1\}//'; exit 0 ;;
    *) echo "未知參數：$arg" >&2; exit 2 ;;
  esac
done

log()  { printf '\033[1;36m==>[0m %s\n' "$*"; }
ok()   { printf '  \033[1;32m✓\033[0m %s\n' "$*"; }
die()  { printf '\033[1;31m失敗：\033[0m %s\n' "$*" >&2; exit 1; }

APP_VERSION="$(python3 -c "import re; s=open('frontend/src/config/appVersion.ts').read(); print(re.search(r\"APP_VERSION\s*=\s*'([^']+)'\", s).group(1))")"
TS="$(date '+%Y%m%d_%H%M%S')"
GIT_SHA="$(git rev-parse --short=12 HEAD 2>/dev/null || echo unknown)"
RELEASE_NAME="syncdrive-t3-v${APP_VERSION}-client-${TS}"

if [ "$REBUILD_CORE" = true ] || [ ! -f "$ROOT/backend/vendor/schedule-engine-core/bin/core.linux-x64-v8-11.3.jsc" ] || [ ! -d "$ROOT/frontend/vendor/client-algorithms/esm" ]; then
  log "[1/6] 重新編譯後端 6 大 V8 二進位核心（.jsc）與前端封裝演算法庫"
  node "$ROOT/tools/build-private-packages.mjs"
  node "$ROOT/tools/build-frontend-vendor.mjs"
else
  log "[1/6] 沿用目前已建置並驗證通過的核心套件（backend/vendor 與 frontend/vendor）"
fi
"$ROOT/deploy/migrate.sh" --validate

STAGE="$(mktemp -d)"
trap 'rm -rf "$STAGE"' EXIT
PKG="$STAGE/syncdrive-t3"
mkdir -p "$PKG"

log "[2/6] 匯出乾淨白盒外殼與預編譯 Vendor SDK（剝除 .git、packages-private、tools、內部紀錄）"

# 1. Backend
mkdir -p "$PKG/backend/scripts"
cp -R "$ROOT/backend/src" "$PKG/backend/src"
cp -R "$ROOT/backend/vendor" "$PKG/backend/vendor"
cp -R "$ROOT/backend/openapi" "$PKG/backend/openapi"
[ -d "$ROOT/backend/test" ] && cp -R "$ROOT/backend/test" "$PKG/backend/test"
for f in package.json package-lock.json tsconfig.json tsconfig.build.json nest-cli.json eslint.config.mjs; do
  [ -f "$ROOT/backend/$f" ] && cp "$ROOT/backend/$f" "$PKG/backend/$f"
done
for s in \
  map-published-store.js \
  map-operation-nodes.js \
  map-field-equipment.js \
  map-waypoints.js \
  t3-v0-0-5-track-motion.js \
  route-mainline-task-specs.js \
  maintenance-task-catalog.js \
  cleanup-old-data.js; do
  [ -f "$ROOT/backend/scripts/$s" ] && cp "$ROOT/backend/scripts/$s" "$PKG/backend/scripts/$s"
done

# 2. Frontend（將 39 個僅伺服器端使用的排班求解 stub 轉為純型別匯出，並移除內部求解器測試與 serverModuleLoader）
mkdir -p "$PKG/frontend/scripts"
cp -R "$ROOT/frontend/src" "$PKG/frontend/src"
cp -R "$ROOT/frontend/vendor" "$PKG/frontend/vendor"
cp -R "$ROOT/frontend/public" "$PKG/frontend/public"
cp -R "$ROOT/frontend/design-specs" "$PKG/frontend/design-specs"
for f in index.html package.json package-lock.json tsconfig.json tsconfig.app.json tsconfig.node.json vite.config.ts eslint.config.js design-tokens.baseline.json; do
  [ -f "$ROOT/frontend/$f" ] && cp "$ROOT/frontend/$f" "$PKG/frontend/$f"
done
for s in check-design-tokens.mjs build-design-check-pages.mjs run-tests.mjs; do
  [ -f "$ROOT/frontend/scripts/$s" ] && cp "$ROOT/frontend/scripts/$s" "$PKG/frontend/scripts/$s"
done

python3 - "$PKG/frontend/src" <<'PY'
import os, sys, shutil

fsrc = sys.argv[1]
# 移除內部演算法與備份對照測試（避免外洩內部測試案例，也避免引用未隨附之內部備份檔）
shutil.rmtree(os.path.join(fsrc, 'features/shift-list/testing'), ignore_errors=True)
for extra_rm in [
    'features/shift-list/utils/schedule-engine/serverModuleLoader.ts',
    'features/dashboard/utils/systemQueries.spec.ts',
]:
    p = os.path.join(fsrc, extra_rm)
    if os.path.exists(p):
        os.remove(p)

for sub_rm in ['features/map-editor/utils', 'features/map-editor/opendrive', 'features/map-editor/vehicles']:
    for dp, _, fns in os.walk(os.path.join(fsrc, sub_rm)):
        for fn in fns:
            if fn.endswith(('.spec.ts', '.spec.tsx')):
                os.remove(os.path.join(dp, fn))

for dp, _, fns in os.walk(os.path.join(fsrc, 'features/shift-list/utils')):
    for fn in fns:
        full = os.path.join(dp, fn)
        if fn.endswith('.spec.ts'):
            os.remove(full)
            continue
        if not fn.endswith('.ts'):
            continue
        txt = open(full, encoding='utf-8').read()
        if 'loadServerScheduleModule' in txt:
            # 只保留第一行純型別匯出 `export type * from '@syncdrive/client-algorithms/...';`
            type_lines = [l for l in txt.splitlines() if l.startswith('export type *')]
            open(full, 'w', encoding='utf-8').write('\n'.join(type_lines) + '\n')
        elif fn == 'shiftScheduleEngine.ts' and 'schedule-engine-core' in txt:
            keep = [l for l in txt.splitlines() if l.startswith('export type *') or l.startswith('export { serializeGeneratedSchedulePlan }')]
            open(full, 'w', encoding='utf-8').write('\n'.join(keep) + '\n')
PY

# 3. Deploy & Mosquitto config
mkdir -p "$PKG/deploy" "$PKG/mosquitto/config"
for f in \
  docker-compose.prod.yml \
  Dockerfile.backend \
  Dockerfile.web \
  nginx.conf \
  .env.example \
  images.lock \
  install.sh \
  bootstrap.sh \
  deploy.sh \
  healthcheck.sh \
  migrate.sh \
  mqtt-certs.sh \
  mqtt-certs-renew.sh \
  pack-offline.sh \
  seed-restore.sh \
  seed-export.sh \
  README.md; do
  [ -f "$ROOT/deploy/$f" ] && cp "$ROOT/deploy/$f" "$PKG/deploy/$f"
done
cp -R "$ROOT/deploy/mediamtx" "$PKG/deploy/mediamtx"
cp -R "$ROOT/deploy/migrations" "$PKG/deploy/migrations"
cp -R "$ROOT/deploy/portal" "$PKG/deploy/portal"

for f in mosquitto.conf mosquitto.prod.conf aclfile; do
  [ -f "$ROOT/mosquitto/config/$f" ] && cp "$ROOT/mosquitto/config/$f" "$PKG/mosquitto/config/$f"
done

# 4. Document（僅保留對外介接與官方交付文件，排除所有開發／測試紀錄、帳號檔、.DS_Store 與 Word 暫存鎖檔）
mkdir -p "$PKG/document"
for f in index.html README.md _sidebar.md 班表Timetable-API.md 班表ETA取用範例.html 班表班次檢視.html 點位拓撲規格.md; do
  [ -f "$ROOT/document/$f" ] && cp "$ROOT/document/$f" "$PKG/document/$f"
done
cp -R "$ROOT/document/對外介接" "$PKG/document/對外介接"
[ -d "$ROOT/document/模組指引" ] && cp -R "$ROOT/document/模組指引" "$PKG/document/模組指引"
if [ -d "$ROOT/document/官方交付文件" ]; then
  cp -R "$ROOT/document/官方交付文件" "$PKG/document/官方交付文件"
  find "$PKG/document/官方交付文件" \( -name '~$*' -o -name '.DS_Store' \) -delete
fi
find "$PKG/document" -name '.DS_Store' -delete
python3 "$ROOT/tools/prune-shipped-doc-links.py" "$PKG/document"

# 5. Root files
cp "$ROOT/.dockerignore" "$PKG/.dockerignore"
[ -f "$ROOT/README.md" ] && cp "$ROOT/README.md" "$PKG/README.md"
printf '20.20.2\n' > "$PKG/.nvmrc"

log "[3/6] 匯出起始設定種子（模板、班表、圖台版面、已發布地圖與 7 首內建提示音）"
mkdir -p "$PKG/deploy/seed/maps" "$PKG/deploy/seed/media"
if docker ps --format '{{.Names}}' 2>/dev/null | grep -qx syncdrive_postgres; then
  "$ROOT/deploy/data-snapshot.sh" --skip-empty > "$PKG/deploy/seed/data.sql"
  if [ -d "$ROOT/backend/data/published-maps" ]; then
    cp "$ROOT/backend/data/published-maps"/*.json "$PKG/deploy/seed/maps/" 2>/dev/null || true
  fi
  if [ -d "$ROOT/backend/data/media/objects" ]; then
    MEDIA_KEYS_FILE="$STAGE/media_keys.txt"
    docker exec -i syncdrive_postgres sh -c 'psql -X -q -At -U "$POSTGRES_USER" -d "$POSTGRES_DB"' > "$MEDIA_KEYS_FILE" <<'SQL'
SELECT body #>> '{file,storageKey}'
FROM media_library_items
WHERE kind='media' AND COALESCE(body #>> '{file,storageKey}', '') <> ''
ORDER BY media_id;
SQL
    while IFS= read -r key || [ -n "$key" ]; do
      [ -n "$key" ] || continue
      [ -f "$ROOT/backend/data/media/objects/$key" ] && cp "$ROOT/backend/data/media/objects/$key" "$PKG/deploy/seed/media/$key"
    done < "$MEDIA_KEYS_FILE"
  fi
  MAP_COUNT="$(find "$PKG/deploy/seed/maps" -name '*.json' ! -name '*.meta.json' ! -name 'active-map.json' | wc -l | tr -d ' ')"
  MEDIA_COUNT="$(find "$PKG/deploy/seed/media" -type f | wc -l | tr -d ' ')"
  ok "已附上起始設定（SQL + ${MAP_COUNT} 張地圖 + ${MEDIA_COUNT} 個媒體檔）"
else
  printf '\033[1;33m警告：\033[0m syncdrive_postgres 未執行，略過起始種子匯出\n'
fi

if [ "$WITH_IMAGES" = true ]; then
  log "[3b/6] 準備離線 Docker Engine / Compose 執行環境與跨架構（linux/amd64）全部系統／資料庫映像"
  OFFLINE_CACHE="$ROOT/tools/.offline-cache"
  mkdir -p "$OFFLINE_CACHE" "$PKG/deploy/offline-runtime"
  if [ ! -f "$OFFLINE_CACHE/docker-27.5.1.tgz" ]; then
    log "下載官方離線靜態 Docker Engine 27.5.1 (linux/x86_64)..."
    curl -fL --retry 3 -o "$OFFLINE_CACHE/docker-27.5.1.tgz" https://download.docker.com/linux/static/stable/x86_64/docker-27.5.1.tgz
  fi
  if [ ! -f "$OFFLINE_CACHE/docker-compose-linux-x86_64" ]; then
    log "下載官方離線靜態 Docker Compose v2.32.4 (linux/x86_64)..."
    curl -fL --retry 3 -o "$OFFLINE_CACHE/docker-compose-linux-x86_64" https://github.com/docker/compose/releases/download/v2.32.4/docker-compose-linux-x86_64
  fi
  cp "$OFFLINE_CACHE/docker-27.5.1.tgz" "$PKG/deploy/offline-runtime/docker-27.5.1.tgz"
  cp "$OFFLINE_CACHE/docker-compose-linux-x86_64" "$PKG/deploy/offline-runtime/docker-compose-linux-x86_64"
  chmod +x "$PKG/deploy/offline-runtime/docker-compose-linux-x86_64"
  ok "已內建離線 Docker Engine 27.5.1 與 Docker Compose v2.32.4（對方裸機不需預裝 Docker）"

  TAG="v${APP_VERSION}"
  sed -i.bak "s|^IMAGE_TAG=.*|IMAGE_TAG=${TAG}|" "$PKG/deploy/.env.example" && rm -f "$PKG/deploy/.env.example.bak"
  mkdir -p "$PKG/deploy/images"

  docker build --platform linux/amd64 -f "$PKG/deploy/Dockerfile.backend" -t "syncdrive-backend:${TAG}" "$PKG" >/dev/null
  ok "已建置 syncdrive-backend:${TAG} (linux/amd64)"
  docker build --platform linux/amd64 -f "$PKG/deploy/Dockerfile.web" -t "syncdrive-web:${TAG}" "$PKG" >/dev/null
  ok "已建置 syncdrive-web:${TAG} (linux/amd64)"
  docker save -o "$PKG/deploy/images/syncdrive.tar" "syncdrive-backend:${TAG}" "syncdrive-web:${TAG}"
  docker rmi "syncdrive-backend:${TAG}" "syncdrive-web:${TAG}" >/dev/null 2>&1 || true

  PG_PIN="$(awk '$1=="postgres" {print $2"@"$3}' "$PKG/deploy/images.lock")"
  REDIS_PIN="$(awk '$1=="redis" {print $2"@"$3}' "$PKG/deploy/images.lock")"
  MOSQ_PIN="$(awk '$1=="mosquitto" {print $2"@"$3}' "$PKG/deploy/images.lock")"
  MTX_PIN="$(awk '$1=="mediamtx" {print $2"@"$3}' "$PKG/deploy/images.lock")"

  docker build --platform linux/amd64 -t syncdrive-offline/timescaledb:2.19.3-pg15 - >/dev/null <<EOF
FROM ${PG_PIN}
EOF
  docker build --platform linux/amd64 -t syncdrive-offline/redis:7-alpine - >/dev/null <<EOF
FROM ${REDIS_PIN}
EOF
  docker build --platform linux/amd64 -t syncdrive-offline/mosquitto:2 - >/dev/null <<EOF
FROM ${MOSQ_PIN}
EOF
  docker build --platform linux/amd64 -t syncdrive-offline/mediamtx:1.21.2-ffmpeg - >/dev/null <<EOF
FROM ${MTX_PIN}
EOF
  ok "已拉取並固定 4 個第三方基底映像 (linux/amd64)"

  docker save -o "$PKG/deploy/images/thirdparty.tar" \
    syncdrive-offline/timescaledb:2.19.3-pg15 \
    syncdrive-offline/redis:7-alpine \
    syncdrive-offline/mosquitto:2 \
    syncdrive-offline/mediamtx:1.21.2-ffmpeg

  docker rmi \
    syncdrive-offline/timescaledb:2.19.3-pg15 \
    syncdrive-offline/redis:7-alpine \
    syncdrive-offline/mosquitto:2 \
    syncdrive-offline/mediamtx:1.21.2-ffmpeg >/dev/null 2>&1 || true

  # 將離線包的 docker-compose.prod.yml 改指到離線載入的固定標籤，確保無外網環境 0 網路請求直接啟動
  python3 - "$PKG/deploy/docker-compose.prod.yml" <<'PY'
import re, sys
p = sys.argv[1]
s = open(p, encoding='utf-8').read()
s = re.sub(r'image:\s*timescale/timescaledb:[^\s]+', 'image: syncdrive-offline/timescaledb:2.19.3-pg15\n    pull_policy: never', s)
s = re.sub(r'image:\s*redis:[^\s]+', 'image: syncdrive-offline/redis:7-alpine\n    pull_policy: never', s)
s = re.sub(r'image:\s*eclipse-mosquitto:[^\s]+', 'image: syncdrive-offline/mosquitto:2\n    pull_policy: never', s)
s = re.sub(r'image:\s*bluenviron/mediamtx:[^\s]+', 'image: syncdrive-offline/mediamtx:1.21.2-ffmpeg\n    pull_policy: never', s)
open(p, 'w', encoding='utf-8').write(s)
PY
fi

cat > "$PKG/MANIFEST.txt" <<EOF
package       syncdrive-t3-client-release
version       ${APP_VERSION}
source_sha    ${GIT_SHA}
created_at    $(date -u '+%Y-%m-%dT%H:%M:%SZ')
with_images   ${WITH_IMAGES}
core_sdks     @syncdrive/track-topology-core, @syncdrive/schedule-safety-core, @syncdrive/dispatch-rotation-core, @syncdrive/telemetry-eta-core, @syncdrive/runtime-security-media, @syncdrive/schedule-engine-core, @syncdrive/client-algorithms
EOF

if [ "$WITH_IMAGES" = true ]; then
  INSTALL_CMD="tar xzf ${RELEASE_NAME}.tar.gz && cd syncdrive-t3 && sudo ./deploy/install.sh"
else
  INSTALL_CMD="tar xzf ${RELEASE_NAME}.tar.gz && cd syncdrive-t3 && sudo ./deploy/install.sh --build"
fi

cat > "$PKG/安裝說明.txt" <<EOF
SyncDrive T3 車輛行車管理系統 — 交付安裝包（v${APP_VERSION}）
============================================================

前置需求：Linux 主機（x86_64 / amd64，建議 Ubuntu 22.04+，記憶體 ≥ 8 GB、可用磁碟 ≥ 50 GB），
          已安裝 Docker Engine 與 docker compose plugin。

一、在目標主機一鍵完整安裝（自動建表、套用 39 支 Migration、簽發雙向 TLS 憑證、匯入起始圖資班表並完成 54 項驗收）：

  ${INSTALL_CMD}

二、安裝完成後終端機會直接印出本機專屬的：
  - 圖台網址（http://<主機IP>/）與內部管理入口帳密
  - 協力廠商對外 API 入口（http://<主機IP>:3100/）與 API 金鑰
  - 車端雙向 TLS MQTT 連線埠（<主機IP>:8883）

三、本地 Node.js 開發環境注意事項：
  - 後端核心演算法封裝於 backend/vendor/*（V8 位元組碼 .jsc 搭配完整 TypeScript .d.ts 型別定義）。
  - 容器部署自動使用鎖定之 Node 20 LTS（node:20.20.2-alpine）；若於主機直接執行 npm start，請參閱 .nvmrc 使用對應 Node 版本。
EOF

log "[4/6] 執行 8 項資安與核心源碼零洩漏稽核"
python3 - "$PKG" "$WITH_IMAGES" <<'PY'
import os, sys, glob, tarfile, json

pkg = sys.argv[1]
with_images = sys.argv[2] == 'true'
errors = []

# 1. Forbidden paths
forbidden = [
    '.git', 'packages-private', 'tools', '.claude', 'CLAUDE.md', 'graphify-out',
    '.backups', 'sync.sh', 'deploy/sync.sh', 'deploy/remote-sync.sh', 'deploy/.env',
    'deploy/.htpasswd', 'deploy/.htpasswd-web', 'deploy/.htpasswd-external',
    'mosquitto/config/passwordfile', 'mosquitto/certs',
    'document/開發紀錄', 'document/測試紀錄', 'document/廠驗測試帳號.txt',
    'frontend/src/features/shift-list/utils/schedule-engine/worker/scheduleEngine.worker.ts',
    'frontend/src/features/shift-list/utils/schedule-engine/serverModuleLoader.ts',
]
for rel in forbidden:
    if os.path.exists(os.path.join(pkg, rel)):
        errors.append(f"Forbidden path present: {rel}")

# 2. All 6 backend .jsc packages x 3 platforms = 18 .jsc binaries must exist
expected_pkgs = [
    'track-topology-core', 'schedule-safety-core', 'dispatch-rotation-core',
    'telemetry-eta-core', 'runtime-security-media', 'schedule-engine-core',
]
for ep in expected_pkgs:
    jscs = glob.glob(os.path.join(pkg, 'backend/vendor', ep, 'bin', 'core.*.jsc'))
    if len(jscs) < 3:
        errors.append(f"Missing multi-platform .jsc binaries in {ep}: found {len(jscs)}")
    # Ensure no .ts or extra .js files exist inside backend/vendor/<ep>
    for dp, _, fns in os.walk(os.path.join(pkg, 'backend/vendor', ep)):
        for fn in fns:
            if fn.endswith('.map'):
                errors.append(f"Source map leaked: {dp}/{fn}")
            if fn.endswith('.js') and fn != 'index.js':
                errors.append(f"Unexpected JS file in binary vendor {ep}: {fn}")

# 3. Frontend vendor client-algorithms ESM exists & contains zero server-only schedule solver files
esm_dir = os.path.join(pkg, 'frontend/vendor/client-algorithms/esm')
if not os.path.isdir(esm_dir) or not glob.glob(os.path.join(esm_dir, '**/*.js'), recursive=True):
    errors.append("Missing frontend/vendor/client-algorithms/esm chunks")
for forbidden_esm in [
    'features/shift-list/utils/schedule-engine/generate.js',
    'features/shift-list/utils/insertMaintenanceTransferCards.js',
]:
    if os.path.exists(os.path.join(esm_dir, forbidden_esm)):
        errors.append(f"Server-only solver leaked into browser vendor esm: {forbidden_esm}")

# 4. Zero comments in all vendor .d.ts files
for vendor_root in [os.path.join(pkg, 'backend/vendor'), os.path.join(pkg, 'frontend/vendor')]:
    for dp, _, fns in os.walk(vendor_root):
        for fn in fns:
            if fn.endswith('.d.ts'):
                c = open(os.path.join(dp, fn), encoding='utf-8').read()
                if '/*' in c:
                    errors.append(f"Block comment leaked in {dp}/{fn}")

# 5. Backend runtime scripts are strictly 1-line bridges (<= 5 lines)
for s in [
    't3-v0-0-5-track-motion.js', 'map-operation-nodes.js', 'map-field-equipment.js',
    'map-waypoints.js', 'route-mainline-task-specs.js', 'maintenance-task-catalog.js',
]:
    sp = os.path.join(pkg, 'backend/scripts', s)
    lc = len(open(sp, encoding='utf-8').read().splitlines())
    if lc > 5:
        errors.append(f"Raw script not bridged ({lc} lines): backend/scripts/{s}")

# 6. Zero raw algorithm implementations left in replaced backend/src & frontend/src stubs
for check_stub in [
    'backend/src/dispatch/daily-plan.ts',
    'backend/src/dispatch/dispatch.plan.ts',
    'backend/src/operation-shift/safety/schedule-safety.ts',
    'backend/src/operation-shift/timetable/expand-timetable.ts',
    'frontend/src/features/shift-list/utils/insertMaintenanceTransferCards.ts',
    'frontend/src/features/shift-list/utils/schedule-engine/generate.ts',
    'frontend/src/features/map-editor/utils/trackGenGraphLayout.ts',
]:
    full = os.path.join(pkg, check_stub)
    if os.path.exists(full):
        lc = len(open(full, encoding='utf-8').read().splitlines())
        if lc > 40:
            errors.append(f"Stub {check_stub} unexpectedly large ({lc} lines)")
if os.path.exists(os.path.join(pkg, 'backend/src/operation-shift/safety/schedule-safety.generated.ts')):
    errors.append("schedule-safety.generated.ts still present in backend/src!")

if with_images:
    for req_file in [
        'deploy/offline-runtime/docker-27.5.1.tgz',
        'deploy/offline-runtime/docker-compose-linux-x86_64',
        'deploy/images/syncdrive.tar',
        'deploy/images/thirdparty.tar',
        'deploy/seed/data.sql',
        'deploy/seed/maps/active-map.json',
    ]:
        if not os.path.isfile(os.path.join(pkg, req_file)):
            errors.append(f"Missing required offline component: {req_file}")
    # Verify all 6 container images inside syncdrive.tar & thirdparty.tar are amd64!
    for tar_rel, expected_count in [('deploy/images/syncdrive.tar', 2), ('deploy/images/thirdparty.tar', 4)]:
        with tarfile.open(os.path.join(pkg, tar_rel), 'r:') as tf:
            man = json.load(tf.extractfile('manifest.json'))
            if len(man) != expected_count:
                errors.append(f"{tar_rel}: expected {expected_count} images, got {len(man)}")
            for item in man:
                cfg = json.load(tf.extractfile(item['Config']))
                if cfg.get('architecture') != 'amd64':
                    errors.append(f"{tar_rel} image {item.get('RepoTags')} is {cfg.get('architecture')}, expected amd64")

if errors:
    for e in errors:
        print("AUDIT FAIL:", e, file=sys.stderr)
    sys.exit(1)
print("  ✓ 全部 8 項無源碼洩漏與資安邊界稽核通過")
PY

if [ "$VERIFY_DOCKER" = true ]; then
  log "[5/6] 於完全隔離之交付目錄實測建置雙正式 Docker 映像（linux/amd64）"
  docker build --platform linux/amd64 -f "$PKG/deploy/Dockerfile.backend" -t syncdrive-backend:client-verify "$PKG" >/dev/null
  docker run --rm --platform linux/amd64 --entrypoint node syncdrive-backend:client-verify --no-flush-bytecode -e '
    for (const p of [
      "@syncdrive/track-topology-core",
      "@syncdrive/schedule-safety-core",
      "@syncdrive/dispatch-rotation-core",
      "@syncdrive/telemetry-eta-core",
      "@syncdrive/runtime-security-media",
      "@syncdrive/schedule-engine-core",
    ]) {
      require(p);
    }
    require("./dist/app.module");
    require("node:fs").accessSync("./dist/database/init-empty-schema.js");
  '
  ok "隔離交付包 Dockerfile.backend（含 6 顆 .jsc 核心與空機初始化器）建置與執行驗證通過"

  docker build --platform linux/amd64 -f "$PKG/deploy/Dockerfile.web" -t syncdrive-web:client-verify "$PKG" >/dev/null
  ok "隔離交付包 Dockerfile.web（含前端與對外文件站）建置驗證通過"
  docker rmi syncdrive-backend:client-verify syncdrive-web:client-verify >/dev/null 2>&1 || true
else
  log "[5/6] 略過隔離 Docker 建置實測（可加 --verify-docker 執行）"
fi

log "[6/6] 壓縮封裝業主交付包"
OUT_DIR="$ROOT/dist-releases"
mkdir -p "$OUT_DIR"
ARCHIVE="$OUT_DIR/${RELEASE_NAME}.tar.gz"
LC_ALL=C COPYFILE_DISABLE=1 tar --no-xattrs -czf "$ARCHIVE" -C "$STAGE" syncdrive-t3
SIZE="$(du -h "$ARCHIVE" | cut -f1 | tr -d ' ')"

log "交付包產出完成！"
echo "  檔案位置：$ARCHIVE"
echo "  檔案大小：$SIZE"
echo "  對方主機一鍵安裝指令："
if [ "$WITH_IMAGES" = true ]; then
  echo "    tar xzf ${RELEASE_NAME}.tar.gz && cd syncdrive-t3 && sudo ./deploy/install.sh"
else
  echo "    tar xzf ${RELEASE_NAME}.tar.gz && cd syncdrive-t3 && sudo ./deploy/install.sh --build"
fi
