import * as path from 'node:path';
import embeddedSyncTablesJson from '../../deploy/sync-tables.json';
import type { BundleReader } from './bundle';
import { canonicalizeValue, computeRowContentHash } from './canonical-hash';
import { resolveDockerBin } from './docker-bin';
import {
  extractJsonPathValues,
  flattenSyncTables,
  loadSyncTablesConfig,
  querySyncTableRowsInDockerPostgres,
} from './sync-data-export';
import type {
  DataDiff,
  ProgressEvent,
  ReleaseMetadata,
  SyncCategoryConfig,
  SyncDiffItem,
  SyncFieldChange,
  SyncItemStatus,
  SyncRowRecord,
  SyncTableConfig,
  SyncTablesConfig,
} from './types';
import {
  extractBundleFileSizesFromManifest,
  extractSyncRecordsFromMetadata,
} from './release-repo';

export function serializeKeyObject(cols: readonly string[], keyOrRow: Record<string, unknown>): string {
  return cols
    .map((c) => {
      const v = keyOrRow[c];
      return `${c}=${v === null || v === undefined ? '' : String(v)}`;
    })
    .join('|');
}

export function makeSyncItemId(
  categoryId: string,
  table: string,
  matchKeyCols: readonly string[],
  keyOrRow: Record<string, unknown>,
): string {
  return `${categoryId}:${table}:${serializeKeyObject(matchKeyCols, keyOrRow)}`;
}

export function computeFieldChanges(
  targetRow: Record<string, unknown>,
  bundleRow: Record<string, unknown>,
  ignoreColumns: readonly string[] = [],
): SyncFieldChange[] {
  const ignored = new Set(ignoreColumns);
  const allKeys = Array.from(new Set([...Object.keys(targetRow), ...Object.keys(bundleRow)])).sort();
  const changes: SyncFieldChange[] = [];

  for (const col of allKeys) {
    if (ignored.has(col)) continue;
    const curCanon = canonicalizeValue(targetRow[col]);
    const nextCanon = canonicalizeValue(bundleRow[col]);
    if (JSON.stringify(curCanon) === JSON.stringify(nextCanon)) continue;

    let changedTopKeys: string[] | undefined;
    if (
      curCanon &&
      nextCanon &&
      typeof curCanon === 'object' &&
      typeof nextCanon === 'object' &&
      !Array.isArray(curCanon) &&
      !Array.isArray(nextCanon)
    ) {
      const curObj = curCanon as Record<string, unknown>;
      const nextObj = nextCanon as Record<string, unknown>;
      const topKeys = Array.from(new Set([...Object.keys(curObj), ...Object.keys(nextObj)])).sort();
      changedTopKeys = topKeys.filter(
        (k) => JSON.stringify(curObj[k]) !== JSON.stringify(nextObj[k]),
      );
    }

    changes.push({
      field: col,
      currentValue: targetRow[col] ?? null,
      nextValue: bundleRow[col] ?? null,
      ...(changedTopKeys && changedTopKeys.length > 0 ? { changedTopKeys } : {}),
    });
  }
  return changes;
}

function computeAggregateHash(parentHash: string, childGroups: Array<{ table: string; records: SyncRowRecord[] }>): string {
  const payload: Record<string, unknown> = { parent: parentHash };
  for (const cg of childGroups) {
    payload[cg.table] = cg.records.map((r) => ({ key: r.key, hash: r.hash }));
  }
  return computeRowContentHash(payload, []);
}

function isTimestampNewer(targetTs: string | null, bundleTs: string | null): boolean {
  if (!targetTs || !bundleTs) return false;
  const tMs = Date.parse(targetTs);
  const bMs = Date.parse(bundleTs);
  if (!Number.isFinite(tMs) || !Number.isFinite(bMs)) return false;
  return tMs > bMs;
}

function resolveFileBytesForRow(
  tc: SyncTableConfig,
  row: Record<string, unknown>,
  bundleFileSizes: ReadonlyMap<string, number>,
): number {
  if (!tc.files) return 0;
  let bytes = 0;
  if (tc.files.kind === 'published-map') {
    const keyCol = tc.files.keyColumn ?? 'map_id';
    const mapId = String(row[keyCol] ?? '').trim();
    if (mapId) {
      bytes += bundleFileSizes.get(`files/maps/${mapId}.json`) ?? 0;
      bytes += bundleFileSizes.get(`files/maps/${mapId}.meta.json`) ?? 0;
    }
  } else if (tc.files.kind === 'media-object') {
    const jsonPath = tc.files.jsonPath ?? 'body.file.storageKey';
    for (const rawKey of extractJsonPathValues(row, jsonPath)) {
      const k = String(rawKey ?? '').trim();
      if (k) {
        bytes += bundleFileSizes.get(`files/media/${k}`) ?? 0;
      }
    }
  }
  return bytes;
}

function getChildTablesForParent(category: SyncCategoryConfig, parentTable: string): SyncTableConfig[] {
  return category.tables.filter((t) => t.parentTable === parentTable);
}

function indexChildRecordsByParentMatchKey(args: {
  parentTableConfig: SyncTableConfig;
  parentRecords: SyncRowRecord[];
  childTableConfig: SyncTableConfig;
  childRecords: SyncRowRecord[];
}): Map<string, SyncRowRecord[]> {
  const out = new Map<string, SyncRowRecord[]>();
  const parentColOnChild = args.childTableConfig.parentKeyColumn;
  if (!parentColOnChild) return out;

  // 若子表外鍵指向父表自動產生的 id（例如 media_play_schedule_items.schedule_id -> media_play_schedules.id），先轉成父表自然鍵字串
  const parentIdCol = args.childTableConfig.parentTargetIdColumn;
  const idToParentNaturalKey = new Map<string, string>();
  if (parentIdCol) {
    for (const pRec of args.parentRecords) {
      const idVal = pRec.row[parentIdCol];
      if (idVal !== null && idVal !== undefined) {
        idToParentNaturalKey.set(
          String(idVal),
          serializeKeyObject(args.parentTableConfig.matchKey, pRec.key),
        );
      }
    }
  }

  for (const cRec of args.childRecords) {
    const fkVal = cRec.row[parentColOnChild];
    if (fkVal === null || fkVal === undefined) continue;
    let parentKeyStr: string | undefined;
    if (parentIdCol) {
      parentKeyStr = idToParentNaturalKey.get(String(fkVal));
    } else {
      parentKeyStr = serializeKeyObject(args.parentTableConfig.matchKey, {
        [parentColOnChild]: fkVal,
      });
    }
    if (!parentKeyStr) continue;
    const arr = out.get(parentKeyStr) ?? [];
    arr.push(cRec);
    out.set(parentKeyStr, arr);
  }

  for (const arr of out.values()) {
    arr.sort((a, b) =>
      serializeKeyObject(args.childTableConfig.matchKey, a.key).localeCompare(
        serializeKeyObject(args.childTableConfig.matchKey, b.key),
      ),
    );
  }
  return out;
}

export function computeDataDiffFromRecords(args: {
  syncConfig: SyncTablesConfig;
  bundleRecordsByTable: ReadonlyMap<string, SyncRowRecord[]>;
  targetRecordsByTable: ReadonlyMap<string, SyncRowRecord[]>;
  bundleFileSizes?: ReadonlyMap<string, number>;
  onEvent?: (e: ProgressEvent) => void;
}): DataDiff {
  const fileSizes = args.bundleFileSizes ?? new Map<string, number>();

  args.onEvent?.({ type: 'progress', stage: 'compare', label: '比對', done: 0, total: 2 });

  // 索引每個 table 的項目 (table -> singleMatchKeyValue -> SyncDiffItem) 供跨表關聯查詢
  const itemLookupByTableAndSingleKey = new Map<string, SyncDiffItem>();
  const bundleRowByItemId = new Map<string, { tc: SyncTableConfig; row: Record<string, unknown>; childRows: Array<{ tc: SyncTableConfig; row: Record<string, unknown> }> }>();

  const categoriesOut: DataDiff['categories'] = [];

  for (const cat of args.syncConfig.categories) {
    const items: SyncDiffItem[] = [];

    // 找出頂層表（沒有 parentTable 的表）
    const rootTables = cat.tables.filter((t) => !t.parentTable);

    for (const tc of rootTables) {
      const childTables = getChildTablesForParent(cat, tc.table);
      const bRecs = args.bundleRecordsByTable.get(tc.table) ?? [];
      const tRecs = args.targetRecordsByTable.get(tc.table) ?? [];

      const bMap = new Map<string, SyncRowRecord>();
      for (const r of bRecs) bMap.set(serializeKeyObject(tc.matchKey, r.key), r);
      const tMap = new Map<string, SyncRowRecord>();
      for (const r of tRecs) tMap.set(serializeKeyObject(tc.matchKey, r.key), r);

      const bChildrenByChildTable = new Map<string, Map<string, SyncRowRecord[]>>();
      const tChildrenByChildTable = new Map<string, Map<string, SyncRowRecord[]>>();
      for (const ctc of childTables) {
        bChildrenByChildTable.set(
          ctc.table,
          indexChildRecordsByParentMatchKey({
            parentTableConfig: tc,
            parentRecords: bRecs,
            childTableConfig: ctc,
            childRecords: args.bundleRecordsByTable.get(ctc.table) ?? [],
          }),
        );
        tChildrenByChildTable.set(
          ctc.table,
          indexChildRecordsByParentMatchKey({
            parentTableConfig: tc,
            parentRecords: tRecs,
            childTableConfig: ctc,
            childRecords: args.targetRecordsByTable.get(ctc.table) ?? [],
          }),
        );
      }

      const allKeys = Array.from(new Set([...bMap.keys(), ...tMap.keys()])).sort();
      for (const keyStr of allKeys) {
        const bRec = bMap.get(keyStr);
        const tRec = tMap.get(keyStr);
        const itemId = makeSyncItemId(cat.id, tc.table, tc.matchKey, (bRec ?? tRec)!.key);

        let status: SyncItemStatus;
        let fieldChanges: SyncFieldChange[] = [];
        let targetNewer = false;

        const bChildGroups = childTables.map((ctc) => ({
          table: ctc.table,
          tc: ctc,
          records: bChildrenByChildTable.get(ctc.table)?.get(keyStr) ?? [],
        }));
        const tChildGroups = childTables.map((ctc) => ({
          table: ctc.table,
          tc: ctc,
          records: tChildrenByChildTable.get(ctc.table)?.get(keyStr) ?? [],
        }));

        if (bRec && !tRec) {
          status = 'added';
        } else if (!bRec && tRec) {
          status = 'target_only';
        } else {
          const bAggHash =
            childTables.length > 0
              ? computeAggregateHash(bRec!.hash, bChildGroups)
              : bRec!.hash;
          const tAggHash =
            childTables.length > 0
              ? computeAggregateHash(tRec!.hash, tChildGroups)
              : tRec!.hash;

          if (bAggHash === tAggHash) {
            status = 'identical';
          } else {
            status = 'updated';
            targetNewer = isTimestampNewer(tRec!.updatedAt, bRec!.updatedAt);
            fieldChanges = computeFieldChanges(tRec!.row, bRec!.row, tc.ignoreColumns);
            for (let i = 0; i < childTables.length; i += 1) {
              const bc = bChildGroups[i];
              const tcGrp = tChildGroups[i];
              const bHashes = bc.records.map((r) => r.hash).join(',');
              const tHashes = tcGrp.records.map((r) => r.hash).join(',');
              if (bHashes !== tHashes) {
                fieldChanges.push({
                  field: bc.table,
                  currentValue: `${tcGrp.records.length} 筆`,
                  nextValue: `${bc.records.length} 筆`,
                });
              }
            }
          }
        }

        const fileBytes = bRec ? resolveFileBytesForRow(tc, bRec.row, fileSizes) : 0;

        const diffItem: SyncDiffItem = {
          itemId,
          categoryId: cat.id,
          table: tc.table,
          key: (bRec ?? tRec)!.key,
          label: (bRec ?? tRec)!.label,
          status,
          targetNewer,
          bundleUpdatedAt: bRec?.updatedAt ?? null,
          targetUpdatedAt: tRec?.updatedAt ?? null,
          fieldChanges,
          dependencies: [],
          fileBytes,
        };
        items.push(diffItem);

        if (tc.matchKey.length === 1) {
          const singleVal = (bRec ?? tRec)!.key[tc.matchKey[0]];
          if (singleVal !== null && singleVal !== undefined) {
            itemLookupByTableAndSingleKey.set(`${tc.table}::${String(singleVal)}`, diffItem);
          }
        }

        if (bRec) {
          const childRows: Array<{ tc: SyncTableConfig; row: Record<string, unknown> }> = [];
          for (const grp of bChildGroups) {
            for (const cr of grp.records) {
              childRows.push({ tc: grp.tc, row: cr.row });
            }
          }
          bundleRowByItemId.set(itemId, { tc, row: bRec.row, childRows });
        }
      }
    }

    const statusOrder: Record<SyncItemStatus, number> = {
      added: 1,
      updated: 2,
      target_only: 3,
      identical: 4,
    };
    items.sort((a, b) => {
      if (statusOrder[a.status] !== statusOrder[b.status]) {
        return statusOrder[a.status] - statusOrder[b.status];
      }
      return a.label.localeCompare(b.label);
    });

    categoriesOut.push({
      id: cat.id,
      label: cat.label,
      addedCount: items.filter((i) => i.status === 'added').length,
      updatedCount: items.filter((i) => i.status === 'updated').length,
      identicalCount: items.filter((i) => i.status === 'identical').length,
      targetOnlyCount: items.filter((i) => i.status === 'target_only').length,
      items,
    });
  }

  // 3. 檢查關聯 (§5.7 第 410 行：只記錄參照到「目標沒有」(status === 'added') 的被依賴項目，以觸發自動勾選與「連帶」標記)
  args.onEvent?.({ type: 'progress', stage: 'relations', label: '檢查關聯', done: 1, total: 2 });

  const collectDepsFromRow = (
    tc: SyncTableConfig,
    row: Record<string, unknown>,
    selfItemId: string,
    depSet: Set<string>,
  ) => {
    for (const dep of tc.dependsOn ?? []) {
      if (dep.unlessTrue) {
        const skipVal = extractJsonPathValues(row, dep.unlessTrue)[0];
        if (skipVal === true) continue;
      }
      const refValues = extractJsonPathValues(row, dep.via);
      for (const rawRef of refValues) {
        if (rawRef === null || rawRef === undefined || rawRef === '') continue;
        const targetItem = itemLookupByTableAndSingleKey.get(`${dep.table}::${String(rawRef)}`);
        if (targetItem && targetItem.itemId !== selfItemId && targetItem.status === 'added') {
          depSet.add(targetItem.itemId);
        }
      }
    }
  };

  for (const cat of categoriesOut) {
    for (const item of cat.items) {
      const bundleInfo = bundleRowByItemId.get(item.itemId);
      if (!bundleInfo) continue;
      const depSet = new Set<string>();
      collectDepsFromRow(bundleInfo.tc, bundleInfo.row, item.itemId, depSet);
      for (const child of bundleInfo.childRows) {
        collectDepsFromRow(child.tc, child.row, item.itemId, depSet);
      }
      item.dependencies = Array.from(depSet).sort();
    }
  }

  args.onEvent?.({ type: 'progress', stage: 'relations', label: '檢查關聯', done: 2, total: 2 });

  return { categories: categoriesOut };
}

export function resolveSyncTablesConfigPath(installRoot?: string): string {
  const candidates = [
    installRoot ? path.join(installRoot, 'deploy', 'sync-tables.json') : '',
    path.resolve(process.cwd(), 'deploy', 'sync-tables.json'),
    path.resolve(process.cwd(), '..', 'deploy', 'sync-tables.json'),
    path.resolve(__dirname, '..', '..', 'deploy', 'sync-tables.json'),
  ].filter(Boolean);
  for (const p of candidates) {
    try {
      loadSyncTablesConfig(p);
      return p;
    } catch {
      // try next
    }
  }
  throw new Error('找不到 deploy/sync-tables.json');
}

export function resolveSyncTablesConfig(
  installRoot?: string,
  bundle?: BundleReader,
): SyncTablesConfig {
  try {
    return loadSyncTablesConfig(resolveSyncTablesConfigPath(installRoot));
  } catch {
    if (bundle && bundle.tar.has('app/deploy/sync-tables.json')) {
      const raw = bundle.tar.readText('app/deploy/sync-tables.json');
      return JSON.parse(raw) as SyncTablesConfig;
    }
    return embeddedSyncTablesJson as unknown as SyncTablesConfig;
  }
}

export function diffBundleAndTargetData(opts: {
  bundle: BundleReader;
  syncConfig?: SyncTablesConfig;
  installRoot?: string;
  container?: string;
  dockerBin?: string;
  onEvent?: (e: ProgressEvent) => void;
}): DataDiff {
  const docker = resolveDockerBin(opts.dockerBin);
  const container = opts.container ?? 'syncdrive_postgres';
  const syncConfig =
    opts.syncConfig ?? resolveSyncTablesConfig(opts.installRoot, opts.bundle);
  const flatTables = flattenSyncTables(syncConfig);

  const bundleRecordsByTable = new Map<string, SyncRowRecord[]>();
  const targetRecordsByTable = new Map<string, SyncRowRecord[]>();

  const total = flatTables.length;
  for (let i = 0; i < total; i += 1) {
    const { tableConfig } = flatTables[i];
    opts.onEvent?.({
      type: 'progress',
      stage: 'target_data',
      label: '讀取目標資料',
      done: i + 1,
      total,
      detail: `${tableConfig.table} (${i + 1}／${total})`,
    });
    bundleRecordsByTable.set(tableConfig.table, opts.bundle.readTableRecords(tableConfig.table));
    targetRecordsByTable.set(
      tableConfig.table,
      querySyncTableRowsInDockerPostgres({
        dockerBin: docker,
        container,
        tableConfig,
      }),
    );
  }

  const bundleFileSizes = new Map<string, number>();
  for (const ent of opts.bundle.tar.list()) {
    if (ent.path.startsWith('files/')) {
      bundleFileSizes.set(ent.path, ent.size);
    }
  }

  return computeDataDiffFromRecords({
    syncConfig,
    bundleRecordsByTable,
    targetRecordsByTable,
    bundleFileSizes,
    onEvent: opts.onEvent,
  });
}

export function diffReleaseMetadataAndTargetData(opts: {
  metadata: ReleaseMetadata;
  syncConfig?: SyncTablesConfig;
  installRoot?: string;
  container?: string;
  dockerBin?: string;
  onEvent?: (e: ProgressEvent) => void;
}): DataDiff {
  const docker = resolveDockerBin(opts.dockerBin);
  const container = opts.container ?? 'syncdrive_postgres';
  const syncConfig = opts.syncConfig ?? resolveSyncTablesConfig(opts.installRoot);
  const flatTables = flattenSyncTables(syncConfig);

  const bundleRecordsByTable = extractSyncRecordsFromMetadata(opts.metadata);
  const targetRecordsByTable = new Map<string, SyncRowRecord[]>();

  const total = flatTables.length;
  for (let i = 0; i < total; i += 1) {
    const { tableConfig } = flatTables[i];
    opts.onEvent?.({
      type: 'progress',
      stage: 'target_data',
      label: '讀取目標資料',
      done: i + 1,
      total,
      detail: `${tableConfig.table} (${i + 1}／${total})`,
    });
    targetRecordsByTable.set(
      tableConfig.table,
      querySyncTableRowsInDockerPostgres({
        dockerBin: docker,
        container,
        tableConfig,
      }),
    );
  }

  const bundleFileSizes = extractBundleFileSizesFromManifest(opts.metadata.manifest);

  return computeDataDiffFromRecords({
    syncConfig,
    bundleRecordsByTable,
    targetRecordsByTable,
    bundleFileSizes,
    onEvent: opts.onEvent,
  });
}
