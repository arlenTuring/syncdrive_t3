-- BUG-065／066（2026-12-14）：加速或重播測試寫入的輪替紀錄要能辨識。
-- clock_run：寫入時營運時鐘是測試時鐘（重播、加速）就記它的執行身分（replay:<runId>），正式營運為 NULL。
-- 正式營運時派遣、輪替頁、車輛運行班表都不採用帶 clock_run 的紀錄；回到實際時間後由輪替監看清除。
ALTER TABLE vehicle_rotation_items ADD COLUMN IF NOT EXISTS clock_run varchar(120);
CREATE INDEX IF NOT EXISTS vehicle_rotation_items_clock_run_idx ON vehicle_rotation_items (clock_run) WHERE clock_run IS NOT NULL;
-- 輪替報告同理：測試時鐘產的報告不算正式營運那一天已經產過
ALTER TABLE vehicle_rotation_reports ADD COLUMN IF NOT EXISTS clock_run varchar(120);
