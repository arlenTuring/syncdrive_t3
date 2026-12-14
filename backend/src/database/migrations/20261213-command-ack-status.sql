-- 車端 ack 的結果（BUG-001）：門控在行駛中會被拒絕，原因要留下來給畫面顯示。可重複執行。
ALTER TABLE command_logs ADD COLUMN IF NOT EXISTS ack_status varchar(16);
ALTER TABLE command_logs ADD COLUMN IF NOT EXISTS ack_reason text;
