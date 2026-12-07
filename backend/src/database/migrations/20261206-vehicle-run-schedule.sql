-- 車輛運行班表：每天產出的班表版本與更新紀錄。可重複執行。
CREATE TABLE IF NOT EXISTS vehicle_run_schedules (
  id uuid PRIMARY KEY,
  operating_day varchar(10) NOT NULL,
  window_start bigint NOT NULL,
  window_end bigint NOT NULL,
  trigger varchar(16) NOT NULL CHECK (trigger IN ('auto','manual')),
  settings jsonb NOT NULL,
  cards jsonb NOT NULL,
  generated_at bigint NOT NULL,
  generated_by varchar(64)
);
CREATE INDEX IF NOT EXISTS idx_vehicle_run_schedules_day ON vehicle_run_schedules (operating_day, generated_at DESC);
CREATE INDEX IF NOT EXISTS idx_vehicle_run_schedules_window ON vehicle_run_schedules (window_end);

CREATE TABLE IF NOT EXISTS vehicle_run_schedule_log (
  id bigserial PRIMARY KEY,
  schedule_id uuid,
  operating_day varchar(10),
  kind varchar(16) NOT NULL CHECK (kind IN ('generate','settings','plan_change','deviation')),
  at bigint NOT NULL,
  title text NOT NULL,
  detail jsonb NOT NULL DEFAULT '{}',
  dedupe_key text UNIQUE,
  -- 要通知的偏差；notified_at 留給之後的通知機制
  notify boolean NOT NULL DEFAULT false,
  notified_at bigint,
  actor varchar(64)
);
CREATE INDEX IF NOT EXISTS idx_vehicle_run_schedule_log_at ON vehicle_run_schedule_log (at DESC);
CREATE INDEX IF NOT EXISTS idx_vehicle_run_schedule_log_notify ON vehicle_run_schedule_log (notify, notified_at);
