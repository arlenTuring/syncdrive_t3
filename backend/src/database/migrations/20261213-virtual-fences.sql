-- 虛擬圍籬存到後端（BUG-002）。圍籬內容（涵蓋軌道、頂點、進出行為、速限）整包存 jsonb，跟著地圖 ID。可重複執行。
CREATE TABLE IF NOT EXISTS virtual_fences (
  id varchar(64) PRIMARY KEY,
  map_id varchar(128) NOT NULL,
  name varchar(200) NOT NULL,
  enabled boolean NOT NULL DEFAULT true,
  data jsonb NOT NULL,
  created_at bigint NOT NULL,
  created_by varchar(64),
  updated_at bigint NOT NULL,
  updated_by varchar(64)
);
CREATE INDEX IF NOT EXISTS idx_virtual_fences_map ON virtual_fences (map_id);
