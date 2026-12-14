-- 頁首通知（BUG-062）：通知去重鍵與各帳號已讀紀錄。可重複執行。
CREATE TABLE IF NOT EXISTS notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  level varchar(16) NOT NULL DEFAULT 'INFO',
  title varchar NOT NULL,
  message text NOT NULL,
  source_module varchar,
  target_account_id varchar,
  payload jsonb,
  read_at bigint,
  expires_at bigint,
  created_at bigint NOT NULL DEFAULT (EXTRACT(EPOCH FROM NOW()) * 1000)
);
ALTER TABLE notifications ADD COLUMN IF NOT EXISTS dedupe_key text;
CREATE UNIQUE INDEX IF NOT EXISTS uq_notifications_dedupe ON notifications (dedupe_key);
CREATE INDEX IF NOT EXISTS idx_notifications_created ON notifications (created_at DESC);

CREATE TABLE IF NOT EXISTS notification_reads (
  notification_id uuid NOT NULL,
  account_id varchar NOT NULL,
  read_at bigint NOT NULL,
  PRIMARY KEY (notification_id, account_id)
);
