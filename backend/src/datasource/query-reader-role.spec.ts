import { isReaderExcludedTable, planReaderGrants, readerGrantStatements } from './query-reader-role';

describe('通用查詢角色授權（BUG-081）', () => {
  it('備份表、測試清理表、帳號與權限表都不授權', () => {
    for (const t of [
      'test_cleanup_accounts_20261123',
      'security_event_logs_backup_20261005',
      'operation_orders_bak',
      'accounts',
      'account_sessions',
      'role_permissions',
      'partner_api_keys',
      'system_settings',
      'data_sources',
    ]) {
      expect(isReaderExcludedTable(t)).toBe(true);
    }
    for (const t of ['operation_orders', 'security_event_logs', 'vehicles', 'facility_slots', 'map_versions']) {
      expect(isReaderExcludedTable(t)).toBe(false);
    }
  });

  it('含密文欄位的表只授權其他欄位，map_hash 這類雜湊不算機敏', () => {
    const grants = planReaderGrants([
      { table_name: 'video_source_revisions', column_name: 'id' },
      { table_name: 'video_source_revisions', column_name: 'host' },
      { table_name: 'video_source_revisions', column_name: 'secret_ciphertext' },
      { table_name: 'degraded_replay_maps', column_name: 'id' },
      { table_name: 'degraded_replay_maps', column_name: 'map_hash' },
      { table_name: 'test_cleanup_accounts_20261123', column_name: 'password_hash' },
    ]);
    expect(grants).toEqual([
      { table: 'degraded_replay_maps', columns: null },
      { table: 'video_source_revisions', columns: ['id', 'host'] },
    ]);
  });

  it('先收回全部再授權，欄位授權加引號', () => {
    const sql = readerGrantStatements([
      { table: 'vehicles', columns: null },
      { table: 'video_source_revisions', columns: ['id', 'host'] },
    ]);
    expect(sql[0]).toBe('REVOKE ALL ON ALL TABLES IN SCHEMA public FROM "syncdrive_query_reader"');
    expect(sql).toContain('GRANT SELECT ON public."vehicles" TO "syncdrive_query_reader"');
    expect(sql).toContain('GRANT SELECT ("id", "host") ON public."video_source_revisions" TO "syncdrive_query_reader"');
  });
});
