-- BUG-092（2026-12-14）：運行管理紀錄查某台車一段時間有幾筆紀錄（vehicle-history.service vehicleRecords）。
-- 查詢條件有「紀錄種類」（stream），舊索引 (vehicle_code, received_at, seq) 沒有它，每一筆都要回表讀整列
-- 才能篩種類：12 小時約 8.6 萬筆、讀約 5.6 萬個資料頁（約 440 MB）。索引多帶 stream 後只讀索引：
-- 本機實測同一段查詢 0.5～15 秒（記憶體不足時第一次最慢）→ 0.02 秒、約 740 頁（約 6 MB）。
-- 新索引的欄位順序和舊的一樣，原本用舊索引的查詢都能改用它，所以舊索引刪掉，不多一份寫入成本。
-- deploy/migrate.sh 以單一 transaction 執行，不能用 CONCURRENTLY；建索引期間寫入會等待
-- （本機 215 萬列約 47 秒），部署時做。
CREATE INDEX IF NOT EXISTS "IDX_VEHICLE_HISTORY_VEHICLE_STREAM_TIME"
  ON vehicle_history_frames (vehicle_code, received_at, seq) INCLUDE (stream);
DROP INDEX IF EXISTS "IDX_VEHICLE_HISTORY_VEHICLE_TIME";
