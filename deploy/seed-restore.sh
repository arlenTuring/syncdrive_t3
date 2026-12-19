#!/usr/bin/env bash
#
# 把起始設定資料（data.sql / seed.dump）、已發布地圖與內建提示音匯入這台機器。
#
#   ./deploy/seed-restore.sh
#
# 匯入是可重複執行的（UPSERT / ON CONFLICT），不會刪除既有營運資料。

set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

log() { printf '\033[1;36m==>\033[0m %s\n' "$*"; }
die() { printf '\033[1;31m失敗：\033[0m %s\n' "$*" >&2; exit 1; }

SEED_DIR="$ROOT/deploy/seed"
[ -f "$SEED_DIR/data.sql" ] || [ -f "$SEED_DIR/seed.dump" ] \
  || die "找不到 $SEED_DIR/data.sql 或 $SEED_DIR/seed.dump"

ENV_FILE="$ROOT/deploy/.env"
[ -f "$ENV_FILE" ] || die "找不到 deploy/.env，請先跑 ./deploy/bootstrap.sh"
DB_USER="$(grep '^DB_USER=' "$ENV_FILE" | cut -d= -f2)"
DB_NAME="$(grep '^DB_NAME=' "$ENV_FILE" | cut -d= -f2)"
IMAGE_TAG="$(grep '^IMAGE_TAG=' "$ENV_FILE" | cut -d= -f2 || true)"
IMAGE_TAG="${IMAGE_TAG:-latest}"
COMPOSE="docker compose -f deploy/docker-compose.prod.yml --env-file $ENV_FILE"

run_sql_file() {
  local sql_file="$1"
  if $COMPOSE ps --services 2>/dev/null | grep -qx postgres; then
    $COMPOSE exec -T postgres psql -X -q -1 -v ON_ERROR_STOP=1 -U "$DB_USER" -d "$DB_NAME" < "$sql_file"
  else
    command -v psql >/dev/null 2>&1 || die "使用外部資料庫時需要本機有 psql"
    DB_HOST="$(grep '^DB_HOST=' "$ENV_FILE" | cut -d= -f2)"
    DB_PASSWORD="$(grep '^DB_PASSWORD=' "$ENV_FILE" | cut -d= -f2)"
    PGPASSWORD="$DB_PASSWORD" psql -X -q -1 -v ON_ERROR_STOP=1 -h "$DB_HOST" -U "$DB_USER" -d "$DB_NAME" < "$sql_file"
  fi
}

# ── 1. 資料庫設定資產 ─────────────────────────────────────────
if [ -f "$SEED_DIR/data.sql" ]; then
  log "匯入系統起始設定（模板、班表、儀表板、圖資索引與內建媒體目錄）"
  run_sql_file "$SEED_DIR/data.sql"
elif [ -f "$SEED_DIR/seed.dump" ]; then
  log "匯入舊版種子資料（seed.dump）"
  run_sql_file "$SEED_DIR/seed.dump"
fi

# ── 2. 已發布地圖與內建媒體實體檔（寫入 backenddata volume）──
if [ -d "$SEED_DIR/maps" ] || [ -d "$SEED_DIR/media" ]; then
  log "寫入已發布地圖與內建提示音檔案至後端資料卷"
  docker run --rm --user 0 --entrypoint sh --volumes-from syncdrive_backend \
    -v "$SEED_DIR:/seed:ro" "syncdrive-backend:$IMAGE_TAG" -c '
      set -eu
      mkdir -p /app/data/media/objects /app/data/published-maps
      if [ -d /seed/media ]; then
        for f in /seed/media/*; do
          [ -f "$f" ] || continue
          cp "$f" "/app/data/media/objects/$(basename "$f")"
        done
      fi
      if [ -d /seed/maps ]; then
        cp -R /seed/maps/. /app/data/published-maps/
      fi
      chown -R 1000:1000 /app/data/media /app/data/published-maps
    '
elif [ -f "$SEED_DIR/published-maps.tar.gz" ]; then
  log "還原已發布地圖（published-maps.tar.gz）"
  mkdir -p "$ROOT/backend/data"
  tar -xzf "$SEED_DIR/published-maps.tar.gz" -C "$ROOT/backend/data"
  $COMPOSE cp "$ROOT/backend/data/published-maps" backend:/app/data/published-maps \
    || log "  （後端容器尚未啟動，稍後重啟時會由掛載帶入）"
fi

log "起始資料匯入完成"
