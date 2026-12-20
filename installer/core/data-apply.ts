import { execFileSync, spawnSync } from 'node:child_process';
import * as crypto from 'node:crypto';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { runHealthcheckWithWarmupRetry, waitForServicesHealthy } from './backup-restore';
import type { BundleReader } from './bundle';
import {
  diffBundleAndTargetData,
  makeSyncItemId,
  resolveSyncTablesConfig,
  serializeKeyObject,
} from './data-diff';
import { resolveDockerBin } from './docker-bin';
import { extractTarEntryToFile } from './docker-runtime';
import type { UpdaterLogger } from './logger';
import { resolveSelectionWithDependencies } from './selection-resolver';
import { extractJsonPathValues, loadSyncTablesConfig } from './sync-data-export';
import type {
  ApplyResult,
  ProgressEvent,
  Selection,
  SyncCategoryConfig,
  SyncDiffItem,
  SyncRowRecord,
  SyncTableConfig,
  SyncTablesConfig,
} from './types';

export class DataSyncFailedError extends Error {
  public readonly code = 'DATA_SYNC_FAILED';

  constructor(
    public readonly failedItem: string,
    public readonly reason: string,
    public readonly logPath: string,
  ) {
    super(`同步失敗，資料未變更（${failedItem}：${reason}）`);
    this.name = 'DataSyncFailedError';
  }
}

const TABLE_WRITE_ORDER: readonly string[] = [
  'system_settings',
  'vehicle_definitions',
  'speed_limit_configs',
  'vehicles',
  'facility_slots',
  'maps',
  'map_versions',
  'operation_routes',
  'operation_route_stations',
  'operation_route_station_actions',
  'time_templates',
  'maintenance_tasks',
  'operation_shifts',
  'media_library_items',
  'media_schedules',
  'media_play_schedules',
  'media_play_schedule_items',
  'data_sources',
  'dashboard_planes',
  'module_dashboard_pages',
];

function formatTimestamp(d = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return (
    `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-` +
    `${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`
  );
}

function sqlIdent(name: string): string {
  return `"${name.replace(/"/g, '""')}"`;
}

function dollarQuote(text: string): string {
  let tag = `sd_${crypto.randomBytes(6).toString('hex')}`;
  while (text.includes(`$${tag}$`)) {
    tag = `sd_${crypto.randomBytes(6).toString('hex')}`;
  }
  return `$${tag}$${text}$${tag}$`;
}

interface TableColumnMeta {
  name: string;
  udtName: string;
}

function queryTargetTableColumns(
  docker: string,
  container: string,
  tables: readonly string[],
): Map<string, TableColumnMeta[]> {
  const out = new Map<string, TableColumnMeta[]>();
  if (tables.length === 0) return out;
  const listLiteral = tables.map((t) => `'${t.replace(/'/g, "''")}'`).join(',');
  const sql = `
    SELECT table_name || '|' || column_name || '|' || udt_name
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name IN (${listLiteral})
    ORDER BY table_name, ordinal_position;
  `;
  const raw = execFileSync(
    docker,
    ['exec', '-i', container, 'sh', '-c', 'psql -X -q -At -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB"'],
    { input: sql, encoding: 'utf8' },
  ).trim();

  for (const line of raw.split('\n')) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    const [tbl, col, udt] = trimmed.split('|');
    const arr = out.get(tbl) ?? [];
    arr.push({ name: col, udtName: udt });
    out.set(tbl, arr);
  }
  return out;
}

function buildRowUpsertSql(args: {
  tc: SyncTableConfig;
  row: Record<string, unknown>;
  columns: TableColumnMeta[];
  columnOverridesSql?: Record<string, string>;
}): string {
  const { tc, row, columns } = args;
  const overrides = args.columnOverridesSql ?? {};
  const validCols = columns.filter((c) => Object.prototype.hasOwnProperty.call(row, c.name) || overrides[c.name]);
  if (validCols.length === 0) return '';

  const preserveSet = new Set(tc.preserveTargetColumns ?? []);
  const matchSet = new Set(tc.matchKey);
  const updatableCols = validCols.filter((c) => !preserveSet.has(c.name) && !matchSet.has(c.name));

  const jsonLit = dollarQuote(JSON.stringify(row));
  const tblRef = `public.${sqlIdent(tc.table)}`;

  const wherePredicates = tc.matchKey.map((mk) => {
    const colId = sqlIdent(mk);
    const exprIn = overrides[mk] ?? `i.${colId}`;
    if (tc.table === 'vehicles' && mk === 'vehicle_code') {
      return `lower((t.${colId})::text) = lower((${exprIn})::text)`;
    }
    return `t.${colId} IS NOT DISTINCT FROM (${exprIn})`;
  });

  let setClause: string;
  if (updatableCols.length === 0) {
    const firstMatch = sqlIdent(tc.matchKey[0]);
    setClause = `${firstMatch} = t.${firstMatch}`;
  } else if (updatableCols.length === 1) {
    const c = updatableCols[0].name;
    const cid = sqlIdent(c);
    const valExpr = overrides[c] ?? `i.${cid}`;
    setClause = `${cid} = (SELECT ${valExpr} FROM incoming i)`;
  } else {
    const lhs = updatableCols.map((c) => sqlIdent(c.name)).join(', ');
    const rhs = updatableCols.map((c) => overrides[c.name] ?? `i.${sqlIdent(c.name)}`).join(', ');
    setClause = `(${lhs}) = (SELECT ${rhs} FROM incoming i)`;
  }

  const insertColList = validCols.map((c) => sqlIdent(c.name)).join(', ');
  const insertValList = validCols
    .map((c) => {
      if (overrides[c.name]) return overrides[c.name];
      const cid = sqlIdent(c.name);
      if (preserveSet.has(c.name) && c.name === 'id' && c.udtName === 'uuid') {
        return `CASE WHEN i.${cid} IS NULL OR EXISTS (SELECT 1 FROM ${tblRef} x WHERE x.${cid} = i.${cid}) THEN gen_random_uuid() ELSE i.${cid} END`;
      }
      return `i.${cid}`;
    })
    .join(', ');

  return `
    WITH incoming AS (
      SELECT * FROM jsonb_populate_record(NULL::${tblRef}, ${jsonLit}::jsonb)
    ),
    upd AS (
      UPDATE ${tblRef} AS t
      SET ${setClause}
      WHERE EXISTS (SELECT 1 FROM incoming i WHERE ${wherePredicates.join(' AND ')})
      RETURNING 1
    )
    INSERT INTO ${tblRef} (${insertColList})
    SELECT ${insertValList}
    FROM incoming i
    WHERE NOT EXISTS (SELECT 1 FROM upd);
  `;
}

function parsePostgresSyncError(rawOutput: string): { failedItem: string; reason: string } {
  const clean = rawOutput.replace(/\x1b\[[0-9;]*m/g, '');
  const tagged = clean.match(/SYNC_ITEM_FAILED\s*\[([^\]]+)\]\s*([^\r\n]+)/);
  if (tagged) {
    return {
      failedItem: tagged[1].trim(),
      reason: tagged[2].trim(),
    };
  }
  const errLine =
    clean
      .split(/\r?\n/)
      .map((l) => l.trim())
      .find((l) => l.startsWith('ERROR:')) ?? clean.trim().slice(0, 200);
  return {
    failedItem: '資料庫交易',
    reason: errLine.replace(/^ERROR:\s*/, ''),
  };
}

interface SelectedBundlePayload {
  diffItem: SyncDiffItem;
  category: SyncCategoryConfig;
  rootTc: SyncTableConfig;
  rootRecord: SyncRowRecord;
  children: Array<{ tc: SyncTableConfig; records: SyncRowRecord[] }>;
}

export function applySelectedDataToTarget(opts: {
  bundle: BundleReader;
  selection: Selection;
  syncConfig?: SyncTablesConfig;
  installRoot?: string;
  dbContainer?: string;
  backendContainer?: string;
  dockerBin?: string;
  /** 僅供單元／驗收測試模擬寫入違反資料庫限制（驗收 10）或略過服務重啟 */
  rowMutatorForTest?: (table: string, row: Record<string, unknown>) => Record<string, unknown>;
  skipServiceReloadAndHealthcheck?: boolean;
  logger: UpdaterLogger;
  onEvent?: (e: ProgressEvent) => void;
}): ApplyResult {
  const installRoot = opts.installRoot ?? process.env.SYNCDRIVE_INSTALL_DIR ?? '/opt/syncdrive_t3';
  const docker = resolveDockerBin(opts.dockerBin);
  const dbContainer = opts.dbContainer ?? 'syncdrive_postgres';
  const backendContainer = opts.backendContainer ?? 'syncdrive_backend';
  const syncConfig =
    opts.syncConfig ?? resolveSyncTablesConfig(installRoot, opts.bundle);

  const emit = (stage: string, label: string, done: number, total: number, detail?: string) => {
    opts.onEvent?.({ type: 'progress', stage, label, done, total, detail });
  };

  const finishWithoutWrites = (): ApplyResult => {
    opts.logger.info('未勾選任何資料同步項目，略過資料寫入');
    let hcPassed = 0;
    if (!opts.skipServiceReloadAndHealthcheck && fs.existsSync(path.join(installRoot, 'deploy', 'healthcheck.sh'))) {
      const hc = runHealthcheckWithWarmupRetry({ installRoot, logger: opts.logger });
      hcPassed = hc.passed;
    }
    return {
      addedCount: 0,
      updatedCount: 0,
      copiedMapFiles: 0,
      copiedMediaFiles: 0,
      backupDir: null,
      healthcheckPassed: hcPassed,
    };
  };

  // 沒勾任何項目時不必重新比對整份資料（連帶項目只會從已勾的項目長出來）
  if (opts.selection.itemIds.length === 0) {
    return finishWithoutWrites();
  }

  // 先計算最新 diff 與自動關聯連帶項目
  const currentDiff = diffBundleAndTargetData({
    bundle: opts.bundle,
    syncConfig,
    installRoot,
    container: dbContainer,
    dockerBin: docker,
  });
  const resolved = resolveSelectionWithDependencies(currentDiff, opts.selection.itemIds);

  if (resolved.effectiveIds.length === 0) {
    return finishWithoutWrites();
  }

  // 索引 bundle 內的所有列與選取項目
  const catById = new Map(syncConfig.categories.map((c) => [c.id, c]));
  const diffItemById = new Map<string, SyncDiffItem>();
  for (const cat of currentDiff.categories) {
    for (const item of cat.items) {
      diffItemById.set(item.itemId, item);
    }
  }

  const bundleRecordsCache = new Map<string, SyncRowRecord[]>();
  const getBundleRecords = (table: string): SyncRowRecord[] => {
    if (!bundleRecordsCache.has(table)) {
      bundleRecordsCache.set(table, opts.bundle.readTableRecords(table));
    }
    return bundleRecordsCache.get(table)!;
  };

  const selectedPayloads: SelectedBundlePayload[] = [];
  const touchedTablesSet = new Set<string>();

  for (const itemId of resolved.effectiveIds) {
    const diffItem = diffItemById.get(itemId);
    if (!diffItem) continue;
    const cat = catById.get(diffItem.categoryId);
    if (!cat) continue;
    const rootTc = cat.tables.find((t) => t.table === diffItem.table);
    if (!rootTc) continue;

    const rootRecs = getBundleRecords(rootTc.table);
    const wantKeyStr = serializeKeyObject(rootTc.matchKey, diffItem.key);
    const rootRecord = rootRecs.find((r) => serializeKeyObject(rootTc.matchKey, r.key) === wantKeyStr);
    if (!rootRecord) {
      throw new DataSyncFailedError(diffItem.label, '更新包內找不到該筆資料', opts.logger.logPath);
    }

    touchedTablesSet.add(rootTc.table);
    const childTables = cat.tables.filter((t) => t.parentTable === rootTc.table);
    const children: Array<{ tc: SyncTableConfig; records: SyncRowRecord[] }> = [];

    for (const ctc of childTables) {
      touchedTablesSet.add(ctc.table);
      const allChildRecs = getBundleRecords(ctc.table);
      const parentFkCol = ctc.parentKeyColumn!;
      const parentIdCol = ctc.parentTargetIdColumn;
      const expectedFkVal = parentIdCol
        ? rootRecord.row[parentIdCol]
        : rootRecord.row[parentFkCol];
      const matchedChildren = allChildRecs.filter(
        (cr) => String(cr.row[parentFkCol] ?? '') === String(expectedFkVal ?? ''),
      );
      children.push({ tc: ctc, records: matchedChildren });
    }

    selectedPayloads.push({
      diffItem,
      category: cat,
      rootTc,
      rootRecord,
      children,
    });
  }

  // 依關聯順序排序寫入項目（media_library_items 內先寫 media 再寫 group）
  const tableOrderRank = new Map(TABLE_WRITE_ORDER.map((t, idx) => [t, idx]));
  selectedPayloads.sort((a, b) => {
    const ra = tableOrderRank.get(a.rootTc.table) ?? 999;
    const rb = tableOrderRank.get(b.rootTc.table) ?? 999;
    if (ra !== rb) return ra - rb;
    if (a.rootTc.table === 'media_library_items') {
      const ka = a.rootRecord.row.kind === 'group' ? 1 : 0;
      const kb = b.rootRecord.row.kind === 'group' ? 1 : 0;
      if (ka !== kb) return ka - kb;
    }
    return a.diffItem.itemId.localeCompare(b.diffItem.itemId);
  });

  const touchedTables = Array.from(touchedTablesSet).sort(
    (a, b) => (tableOrderRank.get(a) ?? 999) - (tableOrderRank.get(b) ?? 999),
  );

  // ═══════════════════════════════════════════════════════════
  // 階段 1/5：備份會被寫到的資料表（pg_dump -t）
  // ═══════════════════════════════════════════════════════════
  let t0 = opts.logger.stageStart('sync_backup', '備份即將寫入的資料表');
  emit('backup', '備份', 0, 5, `${touchedTables.length} 張資料表`);
  const backupDir = path.join(installRoot, 'backups', `${formatTimestamp()}-before-sync`);
  fs.mkdirSync(backupDir, { recursive: true });
  const tableFlags = touchedTables.map((t) => `-t public.${sqlIdent(t)}`).join(' ');
  const dumpRes = spawnSync(
    docker,
    [
      'exec',
      dbContainer,
      'sh',
      '-c',
      `pg_dump -Fc -U "$POSTGRES_USER" -d "$POSTGRES_DB" ${tableFlags} -f /tmp/syncdrive-tables-sync.dump`,
    ],
    { encoding: 'utf8' },
  );
  if (dumpRes.status !== 0) {
    opts.logger.stageEnd('sync_backup', t0, 'FAIL');
    throw new DataSyncFailedError('備份資料表', (dumpRes.stderr || dumpRes.stdout || 'pg_dump 失敗').trim(), opts.logger.logPath);
  }
  execFileSync(docker, ['cp', `${dbContainer}:/tmp/syncdrive-tables-sync.dump`, path.join(backupDir, 'tables.dump')]);
  spawnSync(docker, ['exec', dbContainer, 'rm', '-f', '/tmp/syncdrive-tables-sync.dump']);
  opts.logger.stageEnd('sync_backup', t0, 'OK', backupDir);

  // ═══════════════════════════════════════════════════════════
  // 階段 2/5：單一交易寫入資料（任何一筆失敗整批回滾）
  // ═══════════════════════════════════════════════════════════
  t0 = opts.logger.stageStart('sync_write', '單一交易寫入資料');
  emit('write', '寫入資料', 1, 5, `${selectedPayloads.length} 項`);

  const tableColumnsMap = queryTargetTableColumns(docker, dbContainer, touchedTables);
  const sqlBlocks: string[] = [
    'DO $sync$',
    'DECLARE',
    "  v_current_item text := '';",
    'BEGIN',
  ];

  for (const payload of selectedPayloads) {
    const itemDesc = `${payload.category.label['zh-TW']}「${payload.diffItem.label}」`;
    sqlBlocks.push(`  v_current_item := ${dollarQuote(itemDesc)};`);

    const rootRowToWrite = opts.rowMutatorForTest
      ? opts.rowMutatorForTest(payload.rootTc.table, { ...payload.rootRecord.row })
      : payload.rootRecord.row;

    sqlBlocks.push(
      buildRowUpsertSql({
        tc: payload.rootTc,
        row: rootRowToWrite,
        columns: tableColumnsMap.get(payload.rootTc.table) ?? [],
      }),
    );

    // 處理群組子表
    if (payload.rootTc.table === 'operation_routes') {
      const routeIdLit = dollarQuote(String(rootRowToWrite.route_id));
      sqlBlocks.push(
        `DELETE FROM public."operation_route_station_actions" WHERE "route_id" = ${routeIdLit};`,
      );
      sqlBlocks.push(
        `DELETE FROM public."operation_route_stations" WHERE "route_id" = ${routeIdLit};`,
      );
      for (const childGrp of payload.children) {
        const cols = tableColumnsMap.get(childGrp.tc.table) ?? [];
        for (const cr of childGrp.records) {
          const childRow = opts.rowMutatorForTest
            ? opts.rowMutatorForTest(childGrp.tc.table, { ...cr.row })
            : cr.row;
          sqlBlocks.push(buildRowUpsertSql({ tc: childGrp.tc, row: childRow, columns: cols }));
        }
      }
    } else if (payload.rootTc.table === 'maps') {
      for (const childGrp of payload.children) {
        const cols = tableColumnsMap.get(childGrp.tc.table) ?? [];
        for (const cr of childGrp.records) {
          const childRow = opts.rowMutatorForTest
            ? opts.rowMutatorForTest(childGrp.tc.table, { ...cr.row })
            : cr.row;
          sqlBlocks.push(buildRowUpsertSql({ tc: childGrp.tc, row: childRow, columns: cols }));
        }
      }
    } else if (payload.rootTc.table === 'media_play_schedules') {
      // §6.2：父表以自然鍵 name 保留目標 id 時，子表 schedule_id 一併換成目標的 id
      const schedNameLit = dollarQuote(String(rootRowToWrite.name));
      const targetIdSubquery = `(SELECT p."id" FROM public."media_play_schedules" p WHERE p."name" = ${schedNameLit} AND p."deleted_at" IS NULL ORDER BY p."updated_at" DESC NULLS LAST LIMIT 1)`;
      sqlBlocks.push(
        `DELETE FROM public."media_play_schedule_items" WHERE "schedule_id" = ${targetIdSubquery};`,
      );
      for (const childGrp of payload.children) {
        const cols = tableColumnsMap.get(childGrp.tc.table) ?? [];
        for (const cr of childGrp.records) {
          const childRow = opts.rowMutatorForTest
            ? opts.rowMutatorForTest(childGrp.tc.table, { ...cr.row })
            : cr.row;
          sqlBlocks.push(
            buildRowUpsertSql({
              tc: childGrp.tc,
              row: childRow,
              columns: cols,
              columnOverridesSql: { schedule_id: targetIdSubquery },
            }),
          );
        }
      }
    }
  }

  sqlBlocks.push(
    'EXCEPTION WHEN OTHERS THEN',
    "  RAISE EXCEPTION 'SYNC_ITEM_FAILED [%] %', v_current_item, SQLERRM;",
    'END',
    '$sync$;',
  );

  const txSql = sqlBlocks.join('\n');
  const psqlRes = spawnSync(
    docker,
    [
      'exec',
      '-i',
      dbContainer,
      'sh',
      '-c',
      'psql -X -q -v ON_ERROR_STOP=1 -1 -U "$POSTGRES_USER" -d "$POSTGRES_DB"',
    ],
    { input: txSql, encoding: 'utf8', maxBuffer: 128 * 1024 * 1024 },
  );

  if (psqlRes.status !== 0) {
    const parsed = parsePostgresSyncError((psqlRes.stderr ?? '') + '\n' + (psqlRes.stdout ?? ''));
    opts.logger.error(`單一交易寫入失敗並已回滾 [${parsed.failedItem}]：${parsed.reason}`);
    opts.logger.stageEnd('sync_write', t0, 'FAIL', `${parsed.failedItem}: ${parsed.reason}`);
    throw new DataSyncFailedError(parsed.failedItem, parsed.reason, opts.logger.logPath);
  }
  opts.logger.stageEnd('sync_write', t0, 'OK');

  // ═══════════════════════════════════════════════════════════
  // 階段 3/5：複製地圖與媒體實體檔並逐檔驗證 SHA-256
  // ═══════════════════════════════════════════════════════════
  t0 = opts.logger.stageStart('sync_files', '複製地圖與媒體檔');
  emit('files', '複製檔案', 2, 5);

  const filesToCopy: Array<{
    bundlePath: string;
    containerDestPath: string;
    kind: 'map' | 'media';
    itemLabel: string;
  }> = [];

  const syncedMapIds = new Set<string>();
  for (const p of selectedPayloads) {
    if (p.rootTc.files?.kind === 'published-map') {
      const keyCol = p.rootTc.files.keyColumn ?? 'map_id';
      const mapId = String(p.rootRecord.row[keyCol] ?? '').trim();
      if (!mapId) continue;
      syncedMapIds.add(mapId);
      for (const fn of [`${mapId}.json`, `${mapId}.meta.json`]) {
        const bp = `files/maps/${fn}`;
        if (opts.bundle.tar.has(bp)) {
          filesToCopy.push({
            bundlePath: bp,
            containerDestPath: `/app/data/published-maps/${fn}`,
            kind: 'map',
            itemLabel: p.diffItem.label,
          });
        }
      }
    } else if (p.rootTc.files?.kind === 'media-object') {
      const jsonPath = p.rootTc.files.jsonPath ?? 'body.file.storageKey';
      for (const rawKey of extractJsonPathValues(p.rootRecord.row, jsonPath)) {
        const storageKey = String(rawKey ?? '').trim();
        if (!storageKey || storageKey.includes('..') || storageKey.startsWith('/')) continue;
        const bp = `files/media/${storageKey}`;
        if (opts.bundle.tar.has(bp)) {
          filesToCopy.push({
            bundlePath: bp,
            containerDestPath: `/app/data/media/objects/${storageKey}`,
            kind: 'media',
            itemLabel: p.diffItem.label,
          });
        }
      }
    }
  }

  if (syncedMapIds.size > 0 && opts.bundle.tar.has('files/maps/active-map.json')) {
    let shouldCopyActiveMap = false;
    try {
      const activeObj = JSON.parse(opts.bundle.tar.readText('files/maps/active-map.json')) as {
        activeMapId?: string;
        mapId?: string;
      };
      const activeId = activeObj.activeMapId ?? activeObj.mapId ?? '';
      if (syncedMapIds.has(activeId)) {
        shouldCopyActiveMap = true;
      }
    } catch {
      // ignore
    }
    const checkExistingActive = spawnSync(
      docker,
      ['exec', backendContainer, 'test', '-f', '/app/data/published-maps/active-map.json'],
      { stdio: 'ignore' },
    );
    if (checkExistingActive.status !== 0) {
      shouldCopyActiveMap = true;
    }
    if (shouldCopyActiveMap) {
      filesToCopy.push({
        bundlePath: 'files/maps/active-map.json',
        containerDestPath: '/app/data/published-maps/active-map.json',
        kind: 'map',
        itemLabel: 'active-map.json',
      });
    }
  }

  let copiedMapFiles = 0;
  let copiedMediaFiles = 0;
  const backendRunning =
    spawnSync(docker, ['inspect', '-f', '{{.State.Running}}', backendContainer], {
      encoding: 'utf8',
    }).stdout?.trim() === 'true';

  if (filesToCopy.length > 0 && backendRunning) {
    const stageTmp = fs.mkdtempSync(path.join(os.tmpdir(), 'syncdrive-files-'));
    const newlyCreatedContainerPaths: string[] = [];
    const overwrittenBackups: Array<{ containerPath: string; hostBackupPath: string }> = [];

    try {
      for (const f of filesToCopy) {
        const expectedSha = opts.bundle.tar.computeSha256(f.bundlePath).toLowerCase();
        const localTmp = path.join(stageTmp, f.bundlePath.replace(/\//g, '__'));
        extractTarEntryToFile(opts.bundle, f.bundlePath, localTmp, 0o644);

        const existsInContainer =
          spawnSync(docker, ['exec', backendContainer, 'test', '-f', f.containerDestPath]).status === 0;
        if (existsInContainer) {
          const bakLocal = `${localTmp}.prev`;
          execFileSync(docker, ['cp', `${backendContainer}:${f.containerDestPath}`, bakLocal]);
          overwrittenBackups.push({ containerPath: f.containerDestPath, hostBackupPath: bakLocal });
        } else {
          newlyCreatedContainerPaths.push(f.containerDestPath);
        }

        const containerDir = path.posix.dirname(f.containerDestPath);
        execFileSync(docker, ['exec', '-u', '0', backendContainer, 'mkdir', '-p', containerDir]);
        execFileSync(docker, ['cp', localTmp, `${backendContainer}:${f.containerDestPath}`]);

        const actualSha = execFileSync(
          docker,
          ['exec', backendContainer, 'sha256sum', f.containerDestPath],
          { encoding: 'utf8' },
        )
          .trim()
          .split(/\s+/)[0]
          .toLowerCase();
        if (actualSha !== expectedSha) {
          throw new Error(`檔案雜湊驗證不符：${f.containerDestPath}`);
        }

        if (f.kind === 'map' && !f.bundlePath.endsWith('.meta.json') && !f.bundlePath.endsWith('active-map.json')) {
          copiedMapFiles += 1;
        } else if (f.kind === 'media') {
          copiedMediaFiles += 1;
        }
      }
      execFileSync(docker, ['exec', '-u', '0', backendContainer, 'chown', '-R', '1000:1000', '/app/data']);
    } catch (fileErr) {
      // §5.7 第 424 行：失敗時已複製的檔案要刪掉，並還原剛寫入的資料表備份確保資料未變更
      for (const createdPath of newlyCreatedContainerPaths) {
        spawnSync(docker, ['exec', '-u', '0', backendContainer, 'rm', '-f', createdPath]);
      }
      for (const bak of overwrittenBackups) {
        spawnSync(docker, ['cp', bak.hostBackupPath, `${backendContainer}:${bak.containerPath}`]);
      }
      spawnSync(docker, ['cp', path.join(backupDir, 'tables.dump'), `${dbContainer}:/tmp/syncdrive-rollback-sync.dump`]);
      spawnSync(
        docker,
        [
          'exec',
          dbContainer,
          'sh',
          '-c',
          'pg_restore --clean --if-exists --no-owner --no-privileges -U "$POSTGRES_USER" -d "$POSTGRES_DB" /tmp/syncdrive-rollback-sync.dump && rm -f /tmp/syncdrive-rollback-sync.dump',
        ],
      );
      opts.logger.stageEnd('sync_files', t0, 'FAIL');
      throw new DataSyncFailedError(
        '複製檔案',
        fileErr instanceof Error ? fileErr.message : String(fileErr),
        opts.logger.logPath,
      );
    } finally {
      fs.rmSync(stageTmp, { recursive: true, force: true });
    }
  }
  opts.logger.stageEnd('sync_files', t0, 'OK', `maps=${copiedMapFiles}, media=${copiedMediaFiles}`);

  // ═══════════════════════════════════════════════════════════
  // 階段 4/5：重新載入後端快取
  // ═══════════════════════════════════════════════════════════
  t0 = opts.logger.stageStart('sync_reload', '重新載入服務快取');
  emit('reload', '重新載入', 3, 5);
  if (!opts.skipServiceReloadAndHealthcheck && backendRunning) {
    execFileSync(docker, ['restart', backendContainer], { stdio: 'ignore' });
    waitForServicesHealthy({ installRoot, dockerBin: docker, timeoutSec: 180, logger: opts.logger });
  }
  opts.logger.stageEnd('sync_reload', t0, 'OK');

  // ═══════════════════════════════════════════════════════════
  // 階段 5/5：重新計算被寫入項目的雜湊並跑 healthcheck.sh
  // ═══════════════════════════════════════════════════════════
  t0 = opts.logger.stageStart('sync_verify', '檢查寫入雜湊與系統驗收');
  emit('verify', '檢查', 4, 5);

  const postDiff = diffBundleAndTargetData({
    bundle: opts.bundle,
    syncConfig,
    installRoot,
    container: dbContainer,
    dockerBin: docker,
  });
  const postItemById = new Map<string, SyncDiffItem>();
  for (const cat of postDiff.categories) {
    for (const item of cat.items) {
      postItemById.set(item.itemId, item);
    }
  }

  for (const p of selectedPayloads) {
    const after = postItemById.get(p.diffItem.itemId);
    if (!after || after.status !== 'identical') {
      opts.logger.stageEnd('sync_verify', t0, 'FAIL', `${p.diffItem.itemId} status=${after?.status}`);
      throw new DataSyncFailedError(
        p.diffItem.label,
        `寫入後重新計算雜湊不一致（目前狀態：${after?.status ?? 'missing'}）`,
        opts.logger.logPath,
      );
    }
  }

  let hcPassed = 0;
  if (!opts.skipServiceReloadAndHealthcheck && fs.existsSync(path.join(installRoot, 'deploy', 'healthcheck.sh'))) {
    const hc = runHealthcheckWithWarmupRetry({
      installRoot,
      logger: opts.logger,
      cmdLabel: './deploy/healthcheck.sh (post-sync)',
    });
    if (hc.status !== 0 || hc.failed > 0) {
      opts.logger.stageEnd('sync_verify', t0, 'FAIL');
      throw new Error(`資料同步完成但系統驗收未通過（通過 ${hc.passed} 項，失敗 ${hc.failed} 項）`);
    }
    hcPassed = hc.passed;
  }

  // §8.3：紀錄同步的項目清單（含鍵與名稱）
  let addedCount = 0;
  let updatedCount = 0;
  for (const p of selectedPayloads) {
    if (p.diffItem.status === 'added') addedCount += 1;
    else if (p.diffItem.status === 'updated') updatedCount += 1;
    opts.logger.info(
      `SYNCED [${p.diffItem.status}] ${p.rootTc.table} key=${JSON.stringify(p.diffItem.key)} label=${JSON.stringify(p.diffItem.label)}`,
    );
  }
  opts.logger.stageEnd('sync_verify', t0, 'OK', `added=${addedCount}, updated=${updatedCount}`);

  return {
    addedCount,
    updatedCount,
    copiedMapFiles,
    copiedMediaFiles,
    backupDir,
    healthcheckPassed: hcPassed,
  };
}
