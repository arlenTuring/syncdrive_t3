/**
 * 通用 SQL 查詢（POST datasource/query）一律切到這個資料庫角色執行。
 *
 * 只看得到 planReaderGrants 授權的表與欄位：帳號、權限、稽核日誌、金鑰、備份表、測試清理表、
 * 存放密碼或密文的欄位都不授權。新建的表預設看不到（白名單），不必每次補黑名單。
 */
export const QUERY_READER_ROLE = 'syncdrive_query_reader';

/** 帳號、權限、稽核與設定：各自有專屬權限的 API，不能經由通用 SQL 讀取 */
const PROTECTED_TABLE_NAMES = new Set([
  'login_logs',
  'operator_action_logs',
  'permission_change_logs',
  'accounts',
  'account_sessions',
  'account_roles',
  'roles',
  'role_permissions',
  'permissions',
  'partner_api_keys',
  'data_admin_audits',
  'data_sources',
  'system_settings',
]);

/** 備份、暫存、測試清理留下的表：內容是正式表的複本（可能含密碼雜湊），一律不授權 */
const COPY_TABLE = /^(test_|tmp_|temp_|bak_|backup_)|(_backup|_bak|_old|_tmp|_copy)(_|$)|_\d{8}(_\d+)?$/i;

/** 密碼、密文、金鑰、權杖類欄位：表本身可讀，但這些欄位不授權 */
export const SENSITIVE_COLUMN = /(password|passwd|secret|cipher|token|api_key|key_hash|credential|private_key|csrf)/i;

export interface TableColumn {
  table_name: string;
  column_name: string;
}

export interface ReaderGrant {
  table: string;
  /** null＝整張表可讀；陣列＝只授權這些欄位 */
  columns: string[] | null;
}

export function isReaderExcludedTable(table: string): boolean {
  return PROTECTED_TABLE_NAMES.has(table.toLowerCase()) || COPY_TABLE.test(table);
}

export function planReaderGrants(columns: TableColumn[]): ReaderGrant[] {
  const byTable = new Map<string, string[]>();
  for (const c of columns) {
    const list = byTable.get(c.table_name) ?? [];
    list.push(c.column_name);
    byTable.set(c.table_name, list);
  }
  const grants: ReaderGrant[] = [];
  for (const [table, cols] of [...byTable.entries()].sort(([a], [b]) => a.localeCompare(b))) {
    if (isReaderExcludedTable(table)) continue;
    const safe = cols.filter((c) => !SENSITIVE_COLUMN.test(c));
    if (safe.length === 0) continue;
    grants.push({ table, columns: safe.length === cols.length ? null : safe });
  }
  return grants;
}

export function quoteIdent(name: string): string {
  return `"${name.replace(/"/g, '""')}"`;
}

/** 依授權計畫產生 SQL（先全部收回再逐表授權，重跑結果相同） */
export function readerGrantStatements(grants: ReaderGrant[]): string[] {
  const role = quoteIdent(QUERY_READER_ROLE);
  const statements = [
    `REVOKE ALL ON ALL TABLES IN SCHEMA public FROM ${role}`,
    `GRANT USAGE ON SCHEMA public TO ${role}`,
  ];
  for (const g of grants) {
    const table = `public.${quoteIdent(g.table)}`;
    if (g.columns === null) statements.push(`GRANT SELECT ON ${table} TO ${role}`);
    else statements.push(`GRANT SELECT (${g.columns.map(quoteIdent).join(', ')}) ON ${table} TO ${role}`);
  }
  return statements;
}
