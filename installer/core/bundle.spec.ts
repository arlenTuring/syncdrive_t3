import * as assert from 'node:assert/strict';
import * as crypto from 'node:crypto';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { describe, it } from 'node:test';
import { BundleReader, BundleVerificationError } from './bundle';
import { computeRowContentHash } from './canonical-hash';
import { signManifestBytes } from './signing';
import { flattenSyncTables, loadSyncTablesConfig, toSyncRowRecord } from './sync-data-export';
import { TarWriter } from './tar-writer';
import type { BundleManifest, ProgressEvent, SchemaExpected } from './types';

function makeTempKeypair(): { publicKeyPem: string; privateKeyPem: string } {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519', {
    publicKeyEncoding: { type: 'spki', format: 'pem' },
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  });
  return { publicKeyPem: publicKey, privateKeyPem: privateKey };
}

function sha256Hex(buf: Buffer): string {
  return crypto.createHash('sha256').update(buf).digest('hex');
}

function buildSampleSdpkg(args: {
  outPath: string;
  privateKeyPem: string;
  extraUnlistedEntry?: { path: string; content: Buffer };
  omitListedFile?: string;
}): void {
  const schemaObj: SchemaExpected = {
    tables: {
      vehicles: {
        columns: {
          id: { type: 'uuid', nullable: false, default: 'gen_random_uuid()' },
          vehicle_code: { type: 'character varying', nullable: false, default: null, maxLength: 64 },
        },
        primaryKey: ['id'],
        uniques: [['vehicle_code']],
        indexes: {},
        foreignKeys: {},
      },
    },
    hypertables: {
      telemetry_logs: { timeColumn: 'timestamp', compression: true },
    },
    extensions: ['pgcrypto', 'timescaledb', 'uuid-ossp'],
    migrationLedger: [
      { id: 'deploy/migrations/20261008-required-extensions.sql', checksum: 'sha256:1111' },
    ],
  };

  const payloadFiles: Array<{ path: string; bytes: Buffer }> = [
    {
      path: 'schema/expected.json',
      bytes: Buffer.from(JSON.stringify(schemaObj, null, 2), 'utf8'),
    },
    {
      path: 'migrations/order.txt',
      bytes: Buffer.from('deploy/migrations/20261008-required-extensions.sql\n', 'utf8'),
    },
    {
      path: 'data/vehicles.ndjson',
      bytes: Buffer.from(
        JSON.stringify({
          key: { vehicle_code: 'PMS01' },
          label: 'PMS01',
          updatedAt: '2026-12-15T08:00:00.000Z',
          hash: 'sha256:abcd',
          row: { id: 'uuid-1', vehicle_code: 'PMS01', is_active: true },
        }) + '\n',
        'utf8',
      ),
    },
    {
      path: 'files/maps/map-1.json',
      bytes: Buffer.from('{"id":"map-1"}', 'utf8'),
    },
    {
      path: 'files/maps/active-map.json',
      bytes: Buffer.from('{"activeMapId":"map-1"}', 'utf8'),
    },
    {
      path: 'files/media/chime.mp3',
      bytes: Buffer.from('FAKE_MP3_BYTES_1234567890', 'utf8'),
    },
    {
      path: 'app/document/對外介接/MQTT 通訊架構與 Topic 命名規範.md',
      bytes: Buffer.from('# MQTT 通訊規範\n', 'utf8'),
    },
  ];

  const manifest: BundleManifest = {
    format: 1,
    appVersion: '2.9.0',
    gitSha: 'abcdef123456',
    builtAt: '2026-12-15T12:00:00+08:00',
    arch: 'linux-x64',
    minAgentProtocol: 1,
    images: [],
    migrations: schemaObj.migrationLedger,
    dataSource: { host: 'test-host', exportedAt: '2026-12-15T11:59:00+08:00' },
    files: payloadFiles.map((f) => ({
      path: f.path,
      size: f.bytes.length,
      sha256: sha256Hex(f.bytes),
    })),
  };

  const manifestBytes = Buffer.from(JSON.stringify(manifest, null, 2) + '\n', 'utf8');
  const sigBytes = signManifestBytes(manifestBytes, args.privateKeyPem);

  const writer = new TarWriter(args.outPath);
  try {
    writer.addBuffer('manifest.json', manifestBytes);
    writer.addBuffer('manifest.sig', sigBytes);
    for (const f of payloadFiles) {
      if (args.omitListedFile === f.path) continue;
      writer.addBuffer(f.path, f.bytes);
    }
    if (args.extraUnlistedEntry) {
      writer.addBuffer(args.extraUnlistedEntry.path, args.extraUnlistedEntry.content);
    }
  } finally {
    writer.close();
  }
}

describe('BundleReader (.sdpkg) 簽章與完整性驗證', () => {
  it('能正確索引 PAX 中文長路徑、驗證 Ed25519 簽章與逐檔 SHA-256 並回報五階段進度', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sdpkg-test-'));
    try {
      const kp = makeTempKeypair();
      const sdpkgPath = path.join(tmpDir, 'valid.sdpkg');
      buildSampleSdpkg({ outPath: sdpkgPath, privateKeyPem: kp.privateKeyPem });

      const events: ProgressEvent[] = [];
      const reader = BundleReader.open(sdpkgPath);
      const summary = reader.verifyAndAnalyze((e) => events.push(e), kp.publicKeyPem);

      assert.equal(summary.manifest.appVersion, '2.9.0');
      assert.equal(summary.tableRowCounts.vehicles, 1);
      assert.equal(summary.mapFileCount, 1);
      assert.equal(summary.mediaFileCount, 1);
      assert.equal(
        reader.tar.readText('app/document/對外介接/MQTT 通訊架構與 Topic 命名規範.md'),
        '# MQTT 通訊規範\n',
      );
      assert.equal(reader.readTableRecords('vehicles')[0].key.vehicle_code, 'PMS01');

      const stages = Array.from(new Set(events.map((e) => e.stage)));
      assert.deepEqual(stages, ['manifest', 'signature', 'files', 'schema', 'data']);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('竄改更新包內任一檔案的一個位元組時立即拋出 BUNDLE_HASH_MISMATCH', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sdpkg-tamper-'));
    try {
      const kp = makeTempKeypair();
      const sdpkgPath = path.join(tmpDir, 'tampered.sdpkg');
      buildSampleSdpkg({ outPath: sdpkgPath, privateKeyPem: kp.privateKeyPem });

      const readerBefore = BundleReader.open(sdpkgPath);
      const entry = readerBefore.tar.get('files/media/chime.mp3');
      assert.ok(entry);

      const raw = fs.readFileSync(sdpkgPath);
      raw[entry.dataOffset + 3] ^= 0xff;
      fs.writeFileSync(sdpkgPath, raw);

      const readerAfter = BundleReader.open(sdpkgPath);
      assert.throws(
        () => readerAfter.verifyAndAnalyze(undefined, kp.publicKeyPem),
        (err: unknown) =>
          err instanceof BundleVerificationError && err.code === 'BUNDLE_HASH_MISMATCH',
      );
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('竄改 manifest.json 或使用非信任私鑰簽署時立即拋出 BUNDLE_SIGNATURE_INVALID', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sdpkg-sig-'));
    try {
      const trusted = makeTempKeypair();
      const untrusted = makeTempKeypair();
      const sdpkgPath = path.join(tmpDir, 'forged.sdpkg');
      buildSampleSdpkg({ outPath: sdpkgPath, privateKeyPem: untrusted.privateKeyPem });

      const reader = BundleReader.open(sdpkgPath);
      assert.throws(
        () => reader.verifyAndAnalyze(undefined, trusted.publicKeyPem),
        (err: unknown) =>
          err instanceof BundleVerificationError && err.code === 'BUNDLE_SIGNATURE_INVALID',
      );
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('包內缺少清單所列檔案時拋出 BUNDLE_FILE_MISSING，夾帶未簽署檔案時拋出 BUNDLE_UNLISTED_FILE', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sdpkg-extra-'));
    try {
      const kp = makeTempKeypair();

      const missingPath = path.join(tmpDir, 'missing.sdpkg');
      buildSampleSdpkg({
        outPath: missingPath,
        privateKeyPem: kp.privateKeyPem,
        omitListedFile: 'files/maps/map-1.json',
      });
      assert.throws(
        () => BundleReader.open(missingPath).verifyAndAnalyze(undefined, kp.publicKeyPem),
        (err: unknown) =>
          err instanceof BundleVerificationError && err.code === 'BUNDLE_FILE_MISSING',
      );

      const unlistedPath = path.join(tmpDir, 'unlisted.sdpkg');
      buildSampleSdpkg({
        outPath: unlistedPath,
        privateKeyPem: kp.privateKeyPem,
        extraUnlistedEntry: { path: 'app/backdoor.sh', content: Buffer.from('id\n') },
      });
      assert.throws(
        () => BundleReader.open(unlistedPath).verifyAndAnalyze(undefined, kp.publicKeyPem),
        (err: unknown) =>
          err instanceof BundleVerificationError && err.code === 'BUNDLE_UNLISTED_FILE',
      );
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});

describe('sync-tables.json 與列內容正規化雜湊', () => {
  it('忽略 id / created_at / updated_at / row_version 且不受 JSON 欄位順序影響', () => {
    const rowA = {
      id: '11111111-1111-1111-1111-111111111111',
      vehicle_code: 'PMS01',
      updated_at: '2026-12-01T00:00:00Z',
      row_version: 1,
      body: { b: 2, a: [1, { z: 9, y: 8 }] },
    };
    const rowB = {
      id: '99999999-9999-9999-9999-999999999999',
      vehicle_code: 'PMS01',
      updated_at: '2026-12-15T12:00:00Z',
      row_version: 42,
      body: { a: [1, { y: 8, z: 9 }], b: 2 },
    };
    const ignore = ['id', 'created_at', 'updated_at', 'row_version'];
    assert.equal(computeRowContentHash(rowA, ignore), computeRowContentHash(rowB, ignore));
  });

  it('deploy/sync-tables.json 涵蓋 11 個分類、20 張可同步表，且不含禁止同步的敏感表', () => {
    const configPath = path.resolve(__dirname, '..', '..', 'deploy', 'sync-tables.json');
    const cfg = loadSyncTablesConfig(configPath);
    assert.equal(cfg.categories.length, 11);

    const flat = flattenSyncTables(cfg);
    assert.equal(flat.length, 20);

    const forbidden = new Set([
      'accounts',
      'roles',
      'permissions',
      'account_roles',
      'role_permissions',
      'partner_api_keys',
      'operation_orders',
      'telemetry_logs',
      'vehicle_history_frames',
      'security_event_logs',
      'operator_action_logs',
      'login_logs',
    ]);
    for (const { tableConfig } of flat) {
      assert.equal(forbidden.has(tableConfig.table), false, `不應包含敏感表 ${tableConfig.table}`);
      assert.ok(tableConfig.matchKey.length > 0, `${tableConfig.table} 必須指定 matchKey`);
    }

    const vehicleSpec = flat.find((t) => t.tableConfig.table === 'vehicles')!.tableConfig;
    assert.deepEqual(vehicleSpec.matchKey, ['vehicle_code']);
    const rec = toSyncRowRecord(
      {
        id: 'uuid-abc',
        vehicle_code: 'PMS01',
        updated_at: '2026-12-15T09:00:00Z',
        is_active: true,
      },
      vehicleSpec,
    );
    assert.deepEqual(rec.key, { vehicle_code: 'PMS01' });
    assert.equal(rec.label, 'PMS01');
  });
});
