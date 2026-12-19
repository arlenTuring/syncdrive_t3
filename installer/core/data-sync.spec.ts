import * as assert from 'node:assert/strict';
import * as path from 'node:path';
import { describe, it } from 'node:test';
import { computeDataDiffFromRecords, makeSyncItemId } from './data-diff';
import {
  buildSyncPreviewSummary,
  createDefaultSelectionState,
  resolveSelectionWithDependencies,
  toggleItemSelection,
} from './selection-resolver';
import { loadSyncTablesConfig, toSyncRowRecord } from './sync-data-export';
import type { SyncRowRecord, SyncTableConfig, SyncTablesConfig } from './types';

function loadRealConfig(): SyncTablesConfig {
  return loadSyncTablesConfig(path.resolve(__dirname, '..', '..', 'deploy', 'sync-tables.json'));
}

function findTableConfig(cfg: SyncTablesConfig, tableName: string): SyncTableConfig {
  for (const cat of cfg.categories) {
    for (const tc of cat.tables) {
      if (tc.table === tableName) return tc;
    }
  }
  throw new Error(`Table config not found: ${tableName}`);
}

describe('資料比對（四種狀態、目標較新、JSON 第一層差異、自然鍵、群組子表與關聯連帶）', () => {
  it('正確判定 added / updated (含 targetNewer 與 JSON 第一層鍵) / identical / target_only 四種狀態與預設勾選', () => {
    const cfg = loadRealConfig();
    const shiftTc = findTableConfig(cfg, 'operation_shifts');

    const bundleRecs: SyncRowRecord[] = [
      // 1. 新增 (added)：僅更新包有
      toSyncRowRecord(
        {
          shift_id: 'OS-ADDED',
          name: '新班表_1216',
          updated_at: '2026-12-16T08:00:00Z',
          body: { timeTemplateId: 'TT-EXISTING', version: 1 },
        },
        shiftTc,
      ),
      // 2. 更新 (updated) 且目標較新 (targetNewer = true)
      toSyncRowRecord(
        {
          shift_id: 'OS-UPDATED',
          name: '更新包班表名稱',
          updated_at: '2026-12-10T08:00:00Z',
          body: { routeIds: ['R1'], dwellSec: 30, unchangedKey: 'same' },
        },
        shiftTc,
      ),
      // 3. 相同 (identical)：updated_at 不同但內容相同
      toSyncRowRecord(
        {
          shift_id: 'OS-SAME',
          name: '相同班表',
          updated_at: '2026-12-01T00:00:00Z',
          body: { a: 1, b: 2 },
        },
        shiftTc,
      ),
    ];

    const targetRecs: SyncRowRecord[] = [
      toSyncRowRecord(
        {
          shift_id: 'OS-UPDATED',
          name: '現場改過的班表名稱',
          updated_at: '2026-12-15T12:00:00Z',
          body: { routeIds: ['R1'], dwellSec: 45, unchangedKey: 'same' },
        },
        shiftTc,
      ),
      toSyncRowRecord(
        {
          shift_id: 'OS-SAME',
          name: '相同班表',
          updated_at: '2026-12-14T00:00:00Z',
          body: { b: 2, a: 1 },
        },
        shiftTc,
      ),
      // 4. 僅目標有 (target_only)
      toSyncRowRecord(
        {
          shift_id: 'OS-TARGET-ONLY',
          name: '現場舊班表',
          updated_at: '2026-11-20T00:00:00Z',
          body: {},
        },
        shiftTc,
      ),
    ];

    const diff = computeDataDiffFromRecords({
      syncConfig: cfg,
      bundleRecordsByTable: new Map([['operation_shifts', bundleRecs]]),
      targetRecordsByTable: new Map([['operation_shifts', targetRecs]]),
    });

    const shiftCat = diff.categories.find((c) => c.id === 'shifts')!;
    assert.equal(shiftCat.addedCount, 1);
    assert.equal(shiftCat.updatedCount, 1);
    assert.equal(shiftCat.identicalCount, 1);
    assert.equal(shiftCat.targetOnlyCount, 1);

    const addedItem = shiftCat.items.find((i) => i.key.shift_id === 'OS-ADDED')!;
    const updatedItem = shiftCat.items.find((i) => i.key.shift_id === 'OS-UPDATED')!;
    const sameItem = shiftCat.items.find((i) => i.key.shift_id === 'OS-SAME')!;
    const targetOnlyItem = shiftCat.items.find((i) => i.key.shift_id === 'OS-TARGET-ONLY')!;

    assert.equal(addedItem.status, 'added');
    assert.equal(updatedItem.status, 'updated');
    assert.equal(updatedItem.targetNewer, true);
    assert.equal(sameItem.status, 'identical');
    assert.equal(targetOnlyItem.status, 'target_only');

    // 檢查欄位差異與 JSON 第一層鍵
    const nameChange = updatedItem.fieldChanges.find((f) => f.field === 'name')!;
    assert.equal(nameChange.currentValue, '現場改過的班表名稱');
    assert.equal(nameChange.nextValue, '更新包班表名稱');

    const bodyChange = updatedItem.fieldChanges.find((f) => f.field === 'body')!;
    assert.deepEqual(bodyChange.changedTopKeys, ['dwellSec']);

    // 預設勾選：只勾 added，不勾 updated / identical / target_only
    const defSel = createDefaultSelectionState(diff);
    assert.deepEqual(defSel.effectiveIds, [addedItem.itemId]);
  });

  it('自然鍵比對：vehicles 以 vehicle_code 比對，兩邊 UUID 不同時視為同一筆且不把 id 列為差異', () => {
    const cfg = loadRealConfig();
    const vehicleTc = findTableConfig(cfg, 'vehicles');

    const bVehicleSame = toSyncRowRecord(
      {
        id: '11111111-1111-4111-8111-111111111111',
        vehicle_code: 'PMS01',
        display_name: '一號車',
        is_active: true,
        service_enabled: true,
        initial_mileage_km: '100.000',
      },
      vehicleTc,
    );
    const tVehicleSame = toSyncRowRecord(
      {
        id: '99999999-9999-4999-8999-999999999999',
        vehicle_code: 'PMS01',
        display_name: '一號車',
        is_active: true,
        service_enabled: true,
        initial_mileage_km: '100.000',
      },
      vehicleTc,
    );

    const bVehicleUpd = toSyncRowRecord(
      {
        id: '22222222-2222-4222-8222-222222222222',
        vehicle_code: 'PMS02',
        display_name: '二號車_新版',
        is_active: true,
      },
      vehicleTc,
    );
    const tVehicleUpd = toSyncRowRecord(
      {
        id: '88888888-8888-4888-8888-888888888888',
        vehicle_code: 'PMS02',
        display_name: '二號車_舊版',
        is_active: true,
      },
      vehicleTc,
    );

    const diff = computeDataDiffFromRecords({
      syncConfig: cfg,
      bundleRecordsByTable: new Map([['vehicles', [bVehicleSame, bVehicleUpd]]]),
      targetRecordsByTable: new Map([['vehicles', [tVehicleSame, tVehicleUpd]]]),
    });

    const vehCat = diff.categories.find((c) => c.id === 'vehicles')!;
    assert.equal(vehCat.identicalCount, 1);
    assert.equal(vehCat.updatedCount, 1);
    assert.equal(vehCat.addedCount, 0);
    assert.equal(vehCat.targetOnlyCount, 0);

    const pms02 = vehCat.items.find((i) => i.key.vehicle_code === 'PMS02')!;
    assert.deepEqual(
      pms02.fieldChanges.map((f) => f.field),
      ['display_name'],
    );
  });

  it('關聯連帶勾選（驗收 5）：勾選班表時自動勾起目標缺少的時間模板／地圖／路線並標「連帶」；取消「連帶」項目時一併取消依賴它的班表', () => {
    const cfg = loadRealConfig();
    const shiftTc = findTableConfig(cfg, 'operation_shifts');
    const ttTc = findTableConfig(cfg, 'time_templates');
    const mapTc = findTableConfig(cfg, 'maps');

    // 班表參照到目標沒有的 TT-MISSING 與 MAP-MISSING，以及目標已有的 TT-ON-TARGET
    const bShift1 = toSyncRowRecord(
      {
        shift_id: 'OS-NEED-MISSING',
        name: '需新模板班表',
        body: {
          timeTemplateId: 'TT-MISSING',
          routeGroupsMapId: 'MAP-MISSING',
          maintenanceTaskSkipped: true,
        },
      },
      shiftTc,
    );
    const bShift2 = toSyncRowRecord(
      {
        shift_id: 'OS-HAS-TARGET-TT',
        name: '用既有模板班表',
        body: {
          timeTemplateId: 'TT-ON-TARGET',
          maintenanceTaskSkipped: true,
        },
      },
      shiftTc,
    );

    const bTtMissing = toSyncRowRecord({ template_id: 'TT-MISSING', name: '全新時間模板' }, ttTc);
    const bTtExisting = toSyncRowRecord({ template_id: 'TT-ON-TARGET', name: '既有模板_包內版' }, ttTc);
    const tTtExisting = toSyncRowRecord({ template_id: 'TT-ON-TARGET', name: '既有模板_現場版' }, ttTc);

    const bMapMissing = toSyncRowRecord(
      { id: 'uuid-m1', map_id: 'MAP-MISSING', display_name: '全新地圖' },
      mapTc,
    );

    const fileSizes = new Map<string, number>([
      ['files/maps/MAP-MISSING.json', 4096],
      ['files/maps/MAP-MISSING.meta.json', 512],
    ]);

    const diff = computeDataDiffFromRecords({
      syncConfig: cfg,
      bundleRecordsByTable: new Map([
        ['operation_shifts', [bShift1, bShift2]],
        ['time_templates', [bTtMissing, bTtExisting]],
        ['maps', [bMapMissing]],
      ]),
      targetRecordsByTable: new Map([['time_templates', [tTtExisting]]]),
      bundleFileSizes: fileSizes,
    });

    const shift1Id = makeSyncItemId('shifts', 'operation_shifts', ['shift_id'], {
      shift_id: 'OS-NEED-MISSING',
    });
    const shift2Id = makeSyncItemId('shifts', 'operation_shifts', ['shift_id'], {
      shift_id: 'OS-HAS-TARGET-TT',
    });
    const ttMissingId = makeSyncItemId('timeTemplates', 'time_templates', ['template_id'], {
      template_id: 'TT-MISSING',
    });
    const ttExistingId = makeSyncItemId('timeTemplates', 'time_templates', ['template_id'], {
      template_id: 'TT-ON-TARGET',
    });
    const mapMissingId = makeSyncItemId('maps', 'maps', ['map_id'], { map_id: 'MAP-MISSING' });

    // 只手動勾選 OS-NEED-MISSING：TT-MISSING 與 MAP-MISSING 必須自動勾起並列入 autoLinkedIds（標「連帶」）
    const sel1 = resolveSelectionWithDependencies(diff, [shift1Id]);
    assert.deepEqual(sel1.explicitIds, [shift1Id]);
    assert.deepEqual(sel1.autoLinkedIds, [mapMissingId, ttMissingId].sort());
    assert.deepEqual(sel1.effectiveIds, [shift1Id, mapMissingId, ttMissingId].sort());

    // 只勾選 OS-HAS-TARGET-TT：因為 TT-ON-TARGET 目標已有（status='updated'），不應強制連帶覆寫現場版
    const sel2 = resolveSelectionWithDependencies(diff, [shift2Id]);
    assert.equal(sel2.effectiveIds.includes(ttExistingId), false);
    assert.equal(sel2.autoLinkedIds.length, 0);

    // 取消勾選「連帶」的 TT-MISSING 時，依賴它的 OS-NEED-MISSING 一併取消
    const afterUncheckLinked = toggleItemSelection(diff, sel1.explicitIds, ttMissingId, false);
    assert.equal(afterUncheckLinked.effectiveIds.includes(ttMissingId), false);
    assert.equal(afterUncheckLinked.effectiveIds.includes(shift1Id), false);

    // 預覽統計（含地圖檔案位元組數）
    const preview = buildSyncPreviewSummary(diff, sel1.effectiveIds);
    assert.equal(preview.totalAdded, 3);
    assert.equal(preview.totalUpdated, 0);
    assert.equal(preview.mapFileBytes, 4608);
  });
});
