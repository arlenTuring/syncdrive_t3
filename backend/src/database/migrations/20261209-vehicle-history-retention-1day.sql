-- 資料保存：一般運行歷史（vehicle_history）改為保留 1 天，並啟用自動清理，每小時檢查一次。
-- 模擬車隊一天約寫入 4～14 GB 運行歷史；原本預設停用、保留 30 天，部署前的備份空間檢查會因此失敗。
-- 已發布的 20261015 不再修改（避免已套用環境的 ledger 校驗不符），所以另開這支。可重跑。
DO $$
BEGIN
  IF to_regclass('public.data_retention_policies') IS NOT NULL THEN
    INSERT INTO data_retention_policies(category, enabled, retention_value, retention_unit, interval_minutes, next_run_at, updated_at)
    VALUES ('vehicle_history', true, 1, 'day', 60, (extract(epoch from now()) * 1000)::bigint, (extract(epoch from now()) * 1000)::bigint)
    ON CONFLICT (category) DO UPDATE SET
      enabled = true,
      retention_value = 1,
      retention_unit = 'day',
      interval_minutes = 60,
      next_run_at = EXCLUDED.next_run_at,
      updated_at = EXCLUDED.updated_at;
  END IF;
END $$;
