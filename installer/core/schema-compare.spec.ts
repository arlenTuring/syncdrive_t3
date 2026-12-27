import * as assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { describe, it } from 'node:test';
import { pruneOldBackups } from './backup-restore';
import { mergeEnvExamplePreservingExisting, readEnvMap } from './env-file';
import { redactSecrets } from './logger';
import { compareExpectedAndActualSchema } from './schema-compare';
import { compareSemver, computeSystemDiff } from './target-analyzer';
import type { BundleSummary, SchemaExpected, TargetState } from './types';

function makeBaseSchema(): SchemaExpected {
  return {
    tables: {
      vehicles: {
        columns: {
          id: { type: 'uuid', nullable: false, default: 'gen_random_uuid()' },
          vehicle_code: { type: 'character varying', nullable: false, default: null, maxLength: 64 },
          service_enabled: { type: 'boolean', nullable: false, default: 'true' },
        },
        primaryKey: ['id'],
        uniques: [['vehicle_code']],
        indexes: {
          IDX_VEHICLE_ACTIVE: 'CREATE INDEX "IDX_VEHICLE_ACTIVE" ON public.vehicles USING btree (service_enabled)',
        },
        foreignKeys: {},
      },
    },
    hypertables: {
      telemetry_logs: { timeColumn: 'timestamp', compression: true },
    },
    extensions: ['pgcrypto', 'timescaledb', 'uuid-ossp'],
    migrationLedger: [
      { id: 'deploy/migrations/20261008-required-extensions.sql', checksum: 'sha256:aaaa' },
    ],
  };
}

describe('compareExpectedAndActualSchema (§5.6 資料庫結構比對)', () => {
  it('結構完全一致且忽略 _timescaledb_ 內部表時回傳 consistent=true, blocking=false', () => {
    const expected = makeBaseSchema();
    const actual: SchemaExpected = JSON.parse(JSON.stringify(expected));
    actual.tables._timescaledb_internal_chunk = {
      columns: { dummy: { type: 'integer', nullable: true, default: null } },
      primaryKey: [],
      uniques: [],
      indexes: {},
      foreignKeys: {},
    };

    const diff = compareExpectedAndActualSchema(expected, actual);
    assert.equal(diff.consistent, true);
    assert.equal(diff.blocking, false);
    assert.deepEqual(diff.summary, { missing: 0, different: 0, extra: 0 });
    assert.equal(diff.counts.tables, 1);
    assert.equal(diff.counts.columns, 3);
  });

  it('缺少欄位或索引時標示 missing 且 blocking=true（鎖住步驟六）', () => {
    const expected = makeBaseSchema();
    const actual: SchemaExpected = JSON.parse(JSON.stringify(expected));
    delete actual.tables.vehicles.columns.service_enabled;
    delete actual.tables.vehicles.indexes.IDX_VEHICLE_ACTIVE;

    const diff = compareExpectedAndActualSchema(expected, actual);
    assert.equal(diff.consistent, false);
    assert.equal(diff.blocking, true);
    assert.equal(diff.summary.missing, 2);
    assert.ok(diff.items.some((i) => i.kind === 'missing' && i.objectName === 'vehicles.service_enabled'));
    assert.ok(diff.items.some((i) => i.kind === 'missing' && i.objectName === 'IDX_VEHICLE_ACTIVE'));
  });

  it('欄位型別不符時標示 different 且 blocking=true（鎖住步驟六）', () => {
    const expected = makeBaseSchema();
    const actual: SchemaExpected = JSON.parse(JSON.stringify(expected));
    actual.tables.vehicles.columns.vehicle_code.maxLength = 16;

    const diff = compareExpectedAndActualSchema(expected, actual);
    assert.equal(diff.consistent, false);
    assert.equal(diff.blocking, true);
    assert.equal(diff.summary.different, 1);
    assert.equal(diff.items[0].objectName, 'vehicles.vehicle_code 型別');
    assert.equal(diff.items[0].expected, 'character varying(64)');
    assert.equal(diff.items[0].actual, 'character varying(16)');
  });

  it('僅目標多出資料表或欄位時標示 extra 且 blocking=false（不鎖步驟六）', () => {
    const expected = makeBaseSchema();
    const actual: SchemaExpected = JSON.parse(JSON.stringify(expected));
    actual.tables.old_backup_20261101 = {
      columns: { id: { type: 'integer', nullable: false, default: null } },
      primaryKey: ['id'],
      uniques: [],
      indexes: {},
      foreignKeys: {},
    };

    const diff = compareExpectedAndActualSchema(expected, actual);
    assert.equal(diff.consistent, false);
    assert.equal(diff.blocking, false);
    assert.equal(diff.summary.extra, 1);
    assert.equal(diff.summary.missing, 0);
    assert.equal(diff.summary.different, 0);
  });

  it('pg_dump / pg_restore 還原後之 ARRAY 字串轉型等價索引不會誤判為不一致', () => {
    const expected = makeBaseSchema();
    expected.tables.vehicles.indexes.UQ_TEST =
      "CREATE UNIQUE INDEX uq_test ON public.vehicles USING btree (vehicle_code) WHERE ((vehicle_code)::text = ANY ((ARRAY['PMS01'::character varying, 'PMS02'::character varying])::text[]))";
    const actual: SchemaExpected = JSON.parse(JSON.stringify(expected));
    actual.tables.vehicles.indexes.UQ_TEST =
      "CREATE UNIQUE INDEX uq_test ON public.vehicles USING btree (vehicle_code) WHERE ((vehicle_code)::text = ANY (ARRAY[('PMS01'::character varying)::text, ('PMS02'::character varying)::text]))";

    const diff = compareExpectedAndActualSchema(expected, actual);
    assert.equal(diff.consistent, true);
    assert.equal(diff.blocking, false);
  });

  it('舊主機由 migration 建的等價寫法（小寫索引名、全 DESC、唯一限制、常數轉型）不算差異', () => {
    const expected = makeBaseSchema();
    const v = expected.tables.vehicles;
    v.columns.mileage = { type: 'bigint', nullable: false, default: "'0'::bigint" };
    v.columns.updated_at = { type: 'bigint', nullable: false, default: '(EXTRACT(epoch FROM now()) * (1000)::numeric)' };
    v.columns.id.default = 'uuid_generate_v4()';
    v.indexes.IDX_VEHICLE_TIME = 'CREATE INDEX "IDX_VEHICLE_TIME" ON public.vehicles USING btree (updated_at, id)';
    v.indexes.idx_vehicle_time = 'CREATE INDEX idx_vehicle_time ON public.vehicles USING btree (updated_at, id)';
    v.indexes.IDX_VEHICLE_MILEAGE = 'CREATE UNIQUE INDEX "IDX_VEHICLE_MILEAGE" ON public.vehicles USING btree (mileage)';
    const actual: SchemaExpected = JSON.parse(JSON.stringify(expected));
    const a = actual.tables.vehicles;
    a.columns.mileage.default = '0';
    a.columns.updated_at.default = '((EXTRACT(epoch FROM now()) * (1000)::numeric))::bigint';
    a.columns.id.default = 'gen_random_uuid()';
    a.uniques.push(['mileage']);
    a.indexes = {
      IDX_VEHICLE_ACTIVE: v.indexes.IDX_VEHICLE_ACTIVE,
      idx_vehicle_time: 'CREATE INDEX idx_vehicle_time ON public.vehicles USING btree (updated_at DESC, id DESC)',
    };

    const diff = compareExpectedAndActualSchema(expected, actual);
    assert.deepEqual(diff.items, []);

    // 方向混用、條件不同仍是差異
    a.indexes.idx_vehicle_time = 'CREATE INDEX idx_vehicle_time ON public.vehicles USING btree (updated_at DESC, id)';
    a.columns.mileage.default = '1';
    const diff2 = compareExpectedAndActualSchema(expected, actual);
    assert.deepEqual(
      diff2.items.map((i) => `${i.kind} ${i.objectName}`).sort(),
      ['different IDX_VEHICLE_TIME', 'different idx_vehicle_time', 'different vehicles.mileage 預設值'],
    );
    assert.equal(diff2.blocking, true);

    // 一般索引、pgcrypto 只列出不鎖；唯一索引、必要擴充套件照樣鎖
    a.columns.mileage.default = '0';
    actual.extensions = ['timescaledb', 'uuid-ossp'];
    const diff3 = compareExpectedAndActualSchema(expected, actual);
    assert.equal(diff3.consistent, false);
    assert.equal(diff3.blocking, false);
    a.uniques = a.uniques.filter((u) => u[0] !== 'mileage');
    assert.equal(compareExpectedAndActualSchema(expected, actual).blocking, true);
    a.uniques.push(['mileage']);
    actual.extensions = ['timescaledb'];
    assert.equal(compareExpectedAndActualSchema(expected, actual).blocking, true);
  });
});

describe('步驟三差異、降版攔截、.env 補新鍵、備份保留上限與密碼遮罩', () => {
  it('compareSemver 與 computeSystemDiff 阻擋降版並正確計算待執行 Migration', () => {
    assert.equal(compareSemver('2.9.0', '2.8.0'), 1);
    assert.equal(compareSemver('2.8.0', '2.9.0'), -1);
    assert.equal(compareSemver('2.8.0', 'v2.8.0'), 0);

    const schema = makeBaseSchema();
    const bundle: BundleSummary = {
      bundleId: 'b1',
      filePath: '/tmp/test.sdpkg',
      totalBytes: 1024,
      manifest: {
        format: 1,
        appVersion: '2.8.0',
        gitSha: '1234',
        builtAt: '2026-12-16T00:00:00+08:00',
        arch: 'linux-x64',
        minAgentProtocol: 1,
        images: [
          { ref: 'syncdrive-backend:v2.8.0', id: 'sha256:newbe', file: 'images/syncdrive.tar' },
          { ref: 'syncdrive-web:v2.8.0', id: 'sha256:newweb', file: 'images/syncdrive.tar' },
        ],
        migrations: [
          ...schema.migrationLedger,
          { id: 'deploy/migrations/20261220-new.sql', checksum: 'sha256:bbbb' },
        ],
        dataSource: null,
        files: [],
      },
      schema,
      tableRowCounts: {},
      mapFileCount: 0,
      mediaFileCount: 0,
    };

    const targetHigher: TargetState = {
      installed: true,
      hostname: 'host1',
      appVersion: '2.9.0',
      backendImageId: 'sha256:oldbe',
      webImageId: 'sha256:oldweb',
      appliedMigrations: schema.migrationLedger,
      schema,
      diskAvailableBytes: 50 * 1024 * 1024 * 1024,
      diskRequiredBytes: 9 * 1024 * 1024 * 1024,
      activeVehicles: ['PMS01'],
    };

    const downgradeDiff = computeSystemDiff(bundle, targetHigher);
    assert.equal(downgradeDiff.isDowngrade, true);
    assert.equal(downgradeDiff.canProceed, false);
    assert.equal(downgradeDiff.pendingMigrations.length, 1);

    const upgradeDiff = computeSystemDiff(
      { ...bundle, manifest: { ...bundle.manifest, appVersion: '2.9.1' } },
      targetHigher,
    );
    assert.equal(upgradeDiff.isDowngrade, false);
    assert.equal(upgradeDiff.canProceed, true);

    // Docker 29（containerd）回報的是 manifestDigest：同一個映像要比得出一樣
    const images = [{ ref: 'syncdrive-backend:v2.9.0', id: 'sha256:config', manifestDigest: 'sha256:oldbe', file: 'images/syncdrive.tar' }];
    const sameImage = computeSystemDiff({ ...bundle, manifest: { ...bundle.manifest, images } }, targetHigher);
    assert.equal(sameImage.currentBackendImageId, sameImage.nextBackendImageId);
    assert.equal(sameImage.currentWebImageId, 'sha256:oldweb');
  });

  it('mergeEnvExamplePreservingExisting 只補新鍵、絕不覆寫既有密碼，且 pruneOldBackups 只留最近 5 份', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'env-backup-test-'));
    try {
      const envPath = path.join(tmpDir, '.env');
      const exPath = path.join(tmpDir, '.env.example');
      fs.writeFileSync(
        envPath,
        'IMAGE_TAG=v2.8.0\nDB_PASSWORD=keep_my_secret_pw\nVTMS_API_KEY=keep_my_api_key\n',
        'utf8',
      );
      fs.writeFileSync(
        exPath,
        'IMAGE_TAG=v2.9.0\nDB_PASSWORD=changeme\nVTMS_API_KEY=changeme\nNEW_FEATURE_FLAG=enabled\n',
        'utf8',
      );

      const res = mergeEnvExamplePreservingExisting({
        envPath,
        envExamplePath: exPath,
        newImageTag: 'v2.9.0',
      });
      const merged = readEnvMap(envPath);
      assert.equal(merged.get('DB_PASSWORD'), 'keep_my_secret_pw');
      assert.equal(merged.get('VTMS_API_KEY'), 'keep_my_api_key');
      assert.equal(merged.get('NEW_FEATURE_FLAG'), 'enabled');
      assert.equal(merged.get('IMAGE_TAG'), 'v2.9.0');
      assert.ok(res.agentToken.length >= 32);

      // 測試備份保留最近 5 份
      const backupsDir = path.join(tmpDir, 'backups');
      fs.mkdirSync(backupsDir, { recursive: true });
      for (const n of [
        '20261201-010000-before-2.8.1',
        '20261202-010000-before-2.8.2',
        '20261203-010000-before-2.8.3',
        '20261204-010000-before-2.8.4',
        '20261205-010000-before-2.8.5',
        '20261206-010000-before-2.8.6',
        '20261207-010000-before-2.9.0',
      ]) {
        fs.mkdirSync(path.join(backupsDir, n));
      }
      pruneOldBackups(tmpDir, 5);
      const kept = fs.readdirSync(backupsDir).sort();
      assert.equal(kept.length, 5);
      assert.equal(kept[0], '20261203-010000-before-2.8.3');
      assert.equal(kept[4], '20261207-010000-before-2.9.0');

      // 測試紀錄密碼遮罩
      const masked = redactSecrets(
        'Authorization: Bearer my-secret-token DB_PASSWORD=supersecret -u syncdrive:pw123',
      );
      assert.equal(masked.includes('my-secret-token'), false);
      assert.equal(masked.includes('supersecret'), false);
      assert.equal(masked.includes('pw123'), false);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
