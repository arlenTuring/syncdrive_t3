#!/usr/bin/env bash
#
# SyncDrive T3 — 產出簽署之安裝更新包 (.sdpkg)（規格書 §3.1–§3.5）
#
# 用法：
#   ./tools/build-update-bundle.sh                          # 預設從本機 syncdrive_postgres 匯出資料並產出 dist-releases/syncdrive-t3-v<版本>.sdpkg
#   ./tools/build-update-bundle.sh --data-from <資料庫容器>  # 指定匯出可同步資料的資料庫容器
#   ./tools/build-update-bundle.sh --no-data                # 產生只有程式與結構、不含資料的更新包
#   ./tools/build-update-bundle.sh --output <路徑.sdpkg>     # 自訂輸出檔案路徑
#
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

export PATH="/Applications/Docker.app/Contents/Resources/bin:/usr/local/bin:$PATH"

DATA_FROM="syncdrive_postgres"
NO_DATA=false
OUTPUT_PATH=""
APP_VERSION_OVERRIDE=""
EXTRA_MIGRATIONS=()
REUSE_IMAGES_DIR=""
REBUILD_CORE=false

while [ $# -gt 0 ]; do
  case "$1" in
    --data-from)
      [ $# -ge 2 ] || { echo "缺少 --data-from 參數值" >&2; exit 2; }
      DATA_FROM="$2"
      shift 2
      ;;
    --no-data)
      NO_DATA=true
      shift
      ;;
    --output)
      [ $# -ge 2 ] || { echo "缺少 --output 參數值" >&2; exit 2; }
      OUTPUT_PATH="$2"
      shift 2
      ;;
    --app-version)
      [ $# -ge 2 ] || { echo "缺少 --app-version 參數值" >&2; exit 2; }
      APP_VERSION_OVERRIDE="$2"
      shift 2
      ;;
    --extra-migration)
      [ $# -ge 2 ] || { echo "缺少 --extra-migration 參數值" >&2; exit 2; }
      EXTRA_MIGRATIONS+=("$2")
      shift 2
      ;;
    --reuse-images-dir)
      [ $# -ge 2 ] || { echo "缺少 --reuse-images-dir 參數值" >&2; exit 2; }
      REUSE_IMAGES_DIR="$2"
      shift 2
      ;;
    --rebuild-core)
      REBUILD_CORE=true
      shift
      ;;
    -h|--help)
      sed -n '3,11p' "$0" | sed 's/^# \{0,1\}//'
      exit 0
      ;;
    *)
      echo "未知參數：$1" >&2
      exit 2
      ;;
  esac
done

log()  { printf '\033[1;36m==>\033[0m %s\n' "$*"; }
ok()   { printf '  \033[1;32m✓\033[0m %s\n' "$*"; }
die()  { printf '\033[1;31m失敗：\033[0m %s\n' "$*" >&2; exit 1; }

if [ -n "$APP_VERSION_OVERRIDE" ]; then
  APP_VERSION="$APP_VERSION_OVERRIDE"
else
  APP_VERSION="$(python3 -c "import re; s=open('frontend/src/config/appVersion.ts').read(); print(re.search(r\"APP_VERSION\s*=\s*'([^']+)'\", s).group(1))")"
fi
GIT_SHA="$(git rev-parse --short=12 HEAD 2>/dev/null || echo unknown)"

if [ -z "$OUTPUT_PATH" ]; then
  OUTPUT_PATH="$ROOT/dist-releases/syncdrive-t3-v${APP_VERSION}.sdpkg"
fi

TSX_BIN="$ROOT/frontend/node_modules/.bin/tsx"
if [ ! -x "$TSX_BIN" ] && [ -x "$ROOT/installer/node_modules/.bin/tsx" ]; then
  TSX_BIN="$ROOT/installer/node_modules/.bin/tsx"
fi
[ -x "$TSX_BIN" ] || die "找不到 tsx 執行檔（$ROOT/frontend/node_modules/.bin/tsx）"

# 確保簽章金鑰對已存在於 ~/.syncdrive/release-signing.key (0600)
"$TSX_BIN" "$ROOT/installer/build/keygen.ts" >/dev/null

if [ "$REBUILD_CORE" = true ] || [ ! -f "$ROOT/backend/vendor/schedule-engine-core/bin/core.linux-x64-v8-11.3.jsc" ] || [ ! -d "$ROOT/frontend/vendor/client-algorithms/esm" ]; then
  log "[1/7] 重新編譯核心套件"
  node "$ROOT/tools/build-private-packages.mjs"
  node "$ROOT/tools/build-frontend-vendor.mjs"
else
  log "[1/7] 沿用目前已建置並驗證通過的核心套件（backend/vendor 與 frontend/vendor）"
fi
"$ROOT/deploy/migrate.sh" --validate

WORK_STAGE="$(mktemp -d)"
trap 'rm -rf "$WORK_STAGE"' EXIT
PKG="$WORK_STAGE/src-stage"
BUNDLE_STAGE="$WORK_STAGE/bundle-stage"
mkdir -p "$PKG" "$BUNDLE_STAGE"

log "[2/7] 準備乾淨應用建置樹與部署檔（剝除 .git、packages-private、tools、內部紀錄與 .DS_Store）"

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

# 2. Frontend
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

if [ -n "$APP_VERSION_OVERRIDE" ]; then
  python3 - "$PKG/frontend/src/config/appVersion.ts" "$APP_VERSION" <<'PY'
import re, sys
p, ver = sys.argv[1], sys.argv[2]
s = open(p, encoding='utf-8').read()
s = re.sub(r"APP_VERSION\s*=\s*'[^']+'", f"APP_VERSION = '{ver}'", s)
open(p, 'w', encoding='utf-8').write(s)
PY
fi

python3 - "$PKG/frontend/src" <<'PY'
import os, sys, shutil

fsrc = sys.argv[1]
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
  sync-tables.json \
  data-snapshot.sh \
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
[ -d "$ROOT/deploy/updater" ] && cp -R "$ROOT/deploy/updater" "$PKG/deploy/updater"
cp -R "$ROOT/deploy/systemd" "$PKG/deploy/systemd"

for f in mosquitto.conf mosquitto.prod.conf aclfile; do
  [ -f "$ROOT/mosquitto/config/$f" ] && cp "$ROOT/mosquitto/config/$f" "$PKG/mosquitto/config/$f"
done

# 4. Document（包含 index.html 首頁，排除所有開發／測試紀錄、帳號檔、.DS_Store 與 Word 鎖檔）
mkdir -p "$PKG/document"
for f in index.html README.md _sidebar.md 班表Timetable-API.md 班表ETA取用範例.html 班表班次檢視.html 點位拓撲規格.md; do
  [ -f "$ROOT/document/$f" ] && cp "$ROOT/document/$f" "$PKG/document/$f"
done
cp -R "$ROOT/document/對外介接" "$PKG/document/對外介接"
[ -d "$ROOT/document/模組指引" ] && cp -R "$ROOT/document/模組指引" "$PKG/document/模組指引"
if [ -d "$ROOT/document/官方交付文件" ]; then
  cp -R "$ROOT/document/官方交付文件" "$PKG/document/官方交付文件"
fi
find "$PKG" \( -name '.DS_Store' -o -name '~$*' \) -delete
# 文件首頁與側欄是開發用 Wiki，會連到沒打包的開發紀錄；只留打包進來的文件
python3 "$ROOT/tools/prune-shipped-doc-links.py" "$PKG/document"

cp "$ROOT/.dockerignore" "$PKG/.dockerignore"
[ -f "$ROOT/README.md" ] && cp "$ROOT/README.md" "$PKG/README.md"

TAG="v${APP_VERSION}"
sed -i.bak "s|^IMAGE_TAG=.*|IMAGE_TAG=${TAG}|" "$PKG/deploy/.env.example" && rm -f "$PKG/deploy/.env.example.bak"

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

# 組裝 .sdpkg 之 app/ 與 migrations/
mkdir -p \
  "$BUNDLE_STAGE/app/backend/src/database/migrations" \
  "$BUNDLE_STAGE/migrations/deploy/migrations" \
  "$BUNDLE_STAGE/migrations/backend/src/database/migrations" \
  "$BUNDLE_STAGE/images" \
  "$BUNDLE_STAGE/runtime" \
  "$BUNDLE_STAGE/bin"
cp -R "$PKG/deploy" "$BUNDLE_STAGE/app/deploy"
cp -R "$PKG/mosquitto" "$BUNDLE_STAGE/app/mosquitto"
cp -R "$PKG/document" "$BUNDLE_STAGE/app/document"
cp "$PKG/backend/src/database/migrations/"*.sql "$BUNDLE_STAGE/app/backend/src/database/migrations/"
cp "$PKG/.dockerignore" "$BUNDLE_STAGE/app/.dockerignore"
[ -f "$PKG/README.md" ] && cp "$PKG/README.md" "$BUNDLE_STAGE/app/README.md"

cp "$PKG/deploy/migrations/order.txt" "$BUNDLE_STAGE/migrations/order.txt"
cp "$PKG/deploy/migrations/"*.sql "$BUNDLE_STAGE/migrations/deploy/migrations/"
cp "$PKG/backend/src/database/migrations/"*.sql "$BUNDLE_STAGE/migrations/backend/src/database/migrations/"

if [ "${#EXTRA_MIGRATIONS[@]}" -gt 0 ]; then
  for extra_mig in "${EXTRA_MIGRATIONS[@]}"; do
    [ -f "$extra_mig" ] || die "找不到 --extra-migration 檔案：$extra_mig"
    EXTRA_BASE="$(basename "$extra_mig")"
    cp "$extra_mig" "$BUNDLE_STAGE/migrations/deploy/migrations/$EXTRA_BASE"
    cp "$extra_mig" "$BUNDLE_STAGE/app/deploy/migrations/$EXTRA_BASE"
    printf 'deploy/migrations/%s\n' "$EXTRA_BASE" >> "$BUNDLE_STAGE/migrations/order.txt"
    printf 'deploy/migrations/%s\n' "$EXTRA_BASE" >> "$BUNDLE_STAGE/app/deploy/migrations/order.txt"
  done
fi

# bin/（附上已編譯之各平台更新器執行檔與版本標記）
NEED_REBUILD_SEA=false
if [ ! -f "$ROOT/installer/dist-bin/syncdrive-installer-linux-x64" ]; then
  NEED_REBUILD_SEA=true
elif [ -n "$(find "$ROOT/installer/core" "$ROOT/installer/server" "$ROOT/installer/ui" "$ROOT/installer/build" "$ROOT/installer/cli.ts" -newer "$ROOT/installer/dist-bin/syncdrive-installer-linux-x64" 2>/dev/null | head -1)" ]; then
  NEED_REBUILD_SEA=true
fi
if [ "$NEED_REBUILD_SEA" = true ]; then
  log "建置各平台單一執行檔 (installer/dist-bin/)"
  npm --prefix "$ROOT/installer" run build:sea
fi
printf '%s\n' "$APP_VERSION" > "$BUNDLE_STAGE/bin/VERSION"
if [ -d "$ROOT/installer/dist-bin" ]; then
  for b in "$ROOT/installer/dist-bin"/syncdrive-installer-*; do
    [ -f "$b" ] || continue
    cp "$b" "$BUNDLE_STAGE/bin/$(basename "$b")"
    chmod +x "$BUNDLE_STAGE/bin/$(basename "$b")" || true
  done
fi

# Docker 27.x（runc 1.2）在 Ubuntu 26.04（AppArmor 5）上容器內互送信號會被擋，PostgreSQL 起不來；29.10.2（runc 1.5.3）已修
DOCKER_VERSION=29.10.2
log "[3/7] 準備離線 Docker Engine ${DOCKER_VERSION} 與 Docker Compose v2.32.4 (runtime/)"
OFFLINE_CACHE="$ROOT/tools/.offline-cache"
mkdir -p "$OFFLINE_CACHE"
if [ ! -f "$OFFLINE_CACHE/docker-${DOCKER_VERSION}.tgz" ]; then
  curl -fL --retry 3 -o "$OFFLINE_CACHE/docker-${DOCKER_VERSION}.tgz" https://download.docker.com/linux/static/stable/x86_64/docker-${DOCKER_VERSION}.tgz
fi
if [ ! -f "$OFFLINE_CACHE/docker-compose-linux-x86_64" ]; then
  curl -fL --retry 3 -o "$OFFLINE_CACHE/docker-compose-linux-x86_64" https://github.com/docker/compose/releases/download/v2.32.4/docker-compose-linux-x86_64
fi
cp "$OFFLINE_CACHE/docker-${DOCKER_VERSION}.tgz" "$BUNDLE_STAGE/runtime/docker-${DOCKER_VERSION}.tgz"
cp "$OFFLINE_CACHE/docker-compose-linux-x86_64" "$BUNDLE_STAGE/runtime/docker-compose-linux-x86_64"
chmod +x "$BUNDLE_STAGE/runtime/docker-compose-linux-x86_64"
ok "已附上 runtime/ (Docker ${DOCKER_VERSION} + Compose v2.32.4)"

log "[4/7] 建置或載入跨架構 (linux/amd64) 系統與第三方容器映像 (images/)"
if [ -n "$REUSE_IMAGES_DIR" ] && [ -f "$REUSE_IMAGES_DIR/syncdrive.tar" ] && [ -f "$REUSE_IMAGES_DIR/thirdparty.tar" ]; then
  cp "$REUSE_IMAGES_DIR/syncdrive.tar" "$BUNDLE_STAGE/images/syncdrive.tar"
  cp "$REUSE_IMAGES_DIR/thirdparty.tar" "$BUNDLE_STAGE/images/thirdparty.tar"
  ok "已重用既有映像檔：$REUSE_IMAGES_DIR"
else
  docker build --platform linux/amd64 -f "$PKG/deploy/Dockerfile.backend" -t "syncdrive-backend:${TAG}" "$PKG" >/dev/null
  ok "已建置 syncdrive-backend:${TAG} (linux/amd64)"
  docker build --platform linux/amd64 -f "$PKG/deploy/Dockerfile.web" -t "syncdrive-web:${TAG}" "$PKG" >/dev/null
  ok "已建置 syncdrive-web:${TAG} (linux/amd64)"
  docker save -o "$BUNDLE_STAGE/images/syncdrive.tar" "syncdrive-backend:${TAG}" "syncdrive-web:${TAG}"
  docker rmi "syncdrive-backend:${TAG}" "syncdrive-web:${TAG}" >/dev/null 2>&1 || true

  if [ -f "$OFFLINE_CACHE/thirdparty.tar" ]; then
    cp "$OFFLINE_CACHE/thirdparty.tar" "$BUNDLE_STAGE/images/thirdparty.tar"
    ok "已使用快取之 4 個第三方基底映像 (linux/amd64)"
  else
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
    docker save -o "$OFFLINE_CACHE/thirdparty.tar" \
      syncdrive-offline/timescaledb:2.19.3-pg15 \
      syncdrive-offline/redis:7-alpine \
      syncdrive-offline/mosquitto:2 \
      syncdrive-offline/mediamtx:1.21.2-ffmpeg
    cp "$OFFLINE_CACHE/thirdparty.tar" "$BUNDLE_STAGE/images/thirdparty.tar"
    docker rmi \
      syncdrive-offline/timescaledb:2.19.3-pg15 \
      syncdrive-offline/redis:7-alpine \
      syncdrive-offline/mosquitto:2 \
      syncdrive-offline/mediamtx:1.21.2-ffmpeg >/dev/null 2>&1 || true
    ok "已建置並快取 4 個第三方基底映像 (linux/amd64)"
  fi
fi

log "[5/7] 在全新暫時資料庫跑完 Migration 並匯出 schema/expected.json (§3.3)"
"$TSX_BIN" "$ROOT/installer/build/export-expected-schema.ts" \
  --app-root "$BUNDLE_STAGE/app" \
  --output "$BUNDLE_STAGE/schema/expected.json"

log "[6/7] 匯出可同步資料與關聯地圖／媒體檔 (§3.4)"
if [ "$NO_DATA" = true ]; then
  "$TSX_BIN" "$ROOT/installer/build/export-sync-data.ts" \
    --out-dir "$BUNDLE_STAGE" \
    --no-data
else
  if ! docker ps --format '{{.Names}}' 2>/dev/null | grep -qx "$DATA_FROM"; then
    die "指定的資料庫容器未執行：${DATA_FROM}（若要產出無資料包請加 --no-data）"
  fi
  "$TSX_BIN" "$ROOT/installer/build/export-sync-data.ts" \
    --out-dir "$BUNDLE_STAGE" \
    --data-from "$DATA_FROM"
fi

log "[7/7] 執行資安稽核、Ed25519 簽章與封裝 .sdpkg (§3.1–§3.2)"
python3 - "$BUNDLE_STAGE" <<'PY'
import os, sys, tarfile, json

stage = sys.argv[1]
errors = []

forbidden = [
    'app/.git', 'app/packages-private', 'app/tools', 'app/.claude', 'app/CLAUDE.md',
    'app/deploy/.env', 'app/deploy/.htpasswd', 'app/deploy/.htpasswd-web', 'app/deploy/.htpasswd-external',
    'app/mosquitto/config/passwordfile', 'app/mosquitto/certs',
    'app/document/開發紀錄', 'app/document/測試紀錄', 'app/document/廠驗測試帳號.txt',
    'release-signing.key',
]
for rel in forbidden:
    if os.path.exists(os.path.join(stage, rel)):
        errors.append(f"Forbidden path in bundle: {rel}")

for dp, _, fns in os.walk(stage):
    for fn in fns:
        if fn == '.DS_Store' or fn.endswith('release-signing.key'):
            errors.append(f"Forbidden file in bundle: {os.path.join(dp, fn)}")

if not os.path.isfile(os.path.join(stage, 'app/document/index.html')):
    errors.append("Missing app/document/index.html (internal docs landing page)")

for tar_rel, expected_count in [('images/syncdrive.tar', 2), ('images/thirdparty.tar', 4)]:
    full_tar = os.path.join(stage, tar_rel)
    if not os.path.isfile(full_tar):
        errors.append(f"Missing {tar_rel}")
        continue
    with tarfile.open(full_tar, 'r:') as tf:
        man = json.load(tf.extractfile('manifest.json'))
        if len(man) != expected_count:
            errors.append(f"{tar_rel}: expected {expected_count} images, got {len(man)}")
        for item in man:
            cfg = json.load(tf.extractfile(item['Config']))
            if cfg.get('architecture') != 'amd64':
                errors.append(f"{tar_rel} image {item.get('RepoTags')} is {cfg.get('architecture')}, expected amd64")

if errors:
    for e in errors:
        print("BUNDLE AUDIT FAIL:", e, file=sys.stderr)
    sys.exit(1)
print("  ✓ 封裝前資安邊界、文件首頁與雙映像 amd64 架構檢查通過")
PY

"$TSX_BIN" "$ROOT/installer/build/pack-sdpkg.ts" \
  --stage-dir "$BUNDLE_STAGE" \
  --output "$OUTPUT_PATH" \
  --app-version "$APP_VERSION" \
  --git-sha "$GIT_SHA"

SIZE="$(du -h "$OUTPUT_PATH" | cut -f1 | tr -d ' ')"
log "更新包產出完成！"
echo "  檔案位置：$OUTPUT_PATH"
echo "  檔案大小：$SIZE"
