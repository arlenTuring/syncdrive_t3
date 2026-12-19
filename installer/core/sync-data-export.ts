import { execFileSync } from 'node:child_process';
import * as fs from 'node:fs';
import { computeRowContentHash, formatRowUpdatedAt } from './canonical-hash';
import { resolveDockerBin } from './docker-bin';
import type { SyncRowRecord, SyncTableConfig, SyncTablesConfig } from './types';

export function loadSyncTablesConfig(configPath: string): SyncTablesConfig {
  const raw = fs.readFileSync(configPath, 'utf8');
  const parsed = JSON.parse(raw) as SyncTablesConfig;
  if (!parsed || parsed.version !== 1 || !Array.isArray(parsed.categories)) {
    throw new Error(`sync-tables.json 格式錯誤：${configPath}`);
  }
  return parsed;
}

export function flattenSyncTables(config: SyncTablesConfig): Array<{
  categoryId: string;
  tableConfig: SyncTableConfig;
}> {
  const out: Array<{ categoryId: string; tableConfig: SyncTableConfig }> = [];
  for (const cat of config.categories) {
    for (const tc of cat.tables) {
      out.push({ categoryId: cat.id, tableConfig: tc });
    }
  }
  return out;
}

export function extractJsonPathValues(obj: unknown, dotPath: string): unknown[] {
  const parts = dotPath.split('.');
  const walk = (curr: unknown, idx: number): unknown[] => {
    if (curr === null || curr === undefined) return [];
    if (idx >= parts.length) return [curr];
    const part = parts[idx];
    if (part.endsWith('[]')) {
      const key = part.slice(0, -2);
      const nextVal =
        typeof curr === 'object' && !Array.isArray(curr)
          ? (curr as Record<string, unknown>)[key]
          : undefined;
      if (!Array.isArray(nextVal)) return [];
      const acc: unknown[] = [];
      for (const item of nextVal) {
        acc.push(...walk(item, idx + 1));
      }
      return acc;
    }
    if (typeof curr !== 'object' || Array.isArray(curr)) return [];
    return walk((curr as Record<string, unknown>)[part], idx + 1);
  };
  return walk(obj, 0);
}

export function toSyncRowRecord(
  row: Record<string, unknown>,
  tableConfig: SyncTableConfig,
): SyncRowRecord {
  const key: Record<string, unknown> = {};
  for (const col of tableConfig.matchKey) {
    key[col] = row[col] ?? null;
  }
  const rawLabel = row[tableConfig.labelColumn];
  const fallbackKeyStr = tableConfig.matchKey.map((k) => String(row[k] ?? '')).join(':');
  const label =
    rawLabel !== null && rawLabel !== undefined && String(rawLabel).trim() !== ''
      ? String(rawLabel)
      : fallbackKeyStr;

  const updatedAt = tableConfig.updatedAtColumn
    ? formatRowUpdatedAt(row[tableConfig.updatedAtColumn])
    : null;

  const hash = computeRowContentHash(row, tableConfig.ignoreColumns);

  return {
    key,
    label,
    updatedAt,
    hash,
    row,
  };
}

export function querySyncTableRowsInDockerPostgres(args: {
  dockerBin?: string;
  container: string;
  dbUser?: string;
  dbName?: string;
  tableConfig: SyncTableConfig;
}): SyncRowRecord[] {
  const docker = resolveDockerBin(args.dockerBin);
  const tc = args.tableConfig;
  const orderCols = (tc.matchKey.length > 0 ? tc.matchKey : tc.primaryKey)
    .map((c) => `"${c.replace(/"/g, '""')}" ASC`)
    .join(', ');
  const whereClause = tc.where && tc.where.trim() ? tc.where.trim() : '';

  const checkExistsSql = `SELECT to_regclass('public.${tc.table.replace(/'/g, "''")}') IS NOT NULL;`;
  const envArgs = args.dbName ? ['-e', `POSTGRES_DB=${args.dbName}`] : [];
  const userExpr = args.dbUser ? args.dbUser : '$POSTGRES_USER';
  const dbExpr = args.dbName ? args.dbName : '$POSTGRES_DB';

  const runPsql = (sql: string): string =>
    execFileSync(
      docker,
      [
        'exec',
        '-i',
        ...envArgs,
        args.container,
        'sh',
        '-c',
        `psql -X -q -At -v ON_ERROR_STOP=1 -U "${userExpr}" -d "${dbExpr}"`,
      ],
      { input: sql, encoding: 'utf8', maxBuffer: 128 * 1024 * 1024 },
    );

  if (runPsql(checkExistsSql).trim() !== 't') {
    return [];
  }

  const sql = `
    SELECT row_to_json(q)::text
    FROM (
      SELECT *
      FROM public."${tc.table.replace(/"/g, '""')}"
      ${whereClause}
      ${orderCols ? `ORDER BY ${orderCols}` : ''}
    ) q;
  `;

  const output = runPsql(sql);
  const records: SyncRowRecord[] = [];
  for (const line of output.split('\n')) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    const row = JSON.parse(trimmed) as Record<string, unknown>;
    records.push(toSyncRowRecord(row, tc));
  }
  return records;
}
