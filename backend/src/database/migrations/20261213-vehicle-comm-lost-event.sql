-- 車輛通訊中斷事件（BUG-077）：失聯巡檢判定在線→失聯時由中心端記一筆，車端不能回報。
-- 可重複執行。
ALTER TYPE security_event_logs_event_code_enum ADD VALUE IF NOT EXISTS 'VEHICLE_COMM_LOST';

INSERT INTO event_type_definitions (code, name, severity, sort_order, created_at, updated_at)
VALUES ('VEHICLE_COMM_LOST', '車輛通訊中斷', 'WARNING', 9,
        (extract(epoch FROM now()) * 1000)::bigint, (extract(epoch FROM now()) * 1000)::bigint)
ON CONFLICT (code) DO NOTHING;
