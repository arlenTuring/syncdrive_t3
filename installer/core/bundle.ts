import * as crypto from 'node:crypto';
import { verifyManifestSignature } from './signing';
import { TarIndex } from './tar-reader';
import type {
  BundleManifest,
  BundleSummary,
  ProgressEvent,
  SchemaExpected,
  SyncRowRecord,
} from './types';

export class BundleVerificationError extends Error {
  constructor(
    public readonly code:
      | 'BUNDLE_INVALID_FORMAT'
      | 'BUNDLE_SIGNATURE_INVALID'
      | 'BUNDLE_HASH_MISMATCH'
      | 'BUNDLE_FILE_MISSING'
      | 'BUNDLE_UNLISTED_FILE'
      | 'BUNDLE_SCHEMA_INVALID',
    message: string,
  ) {
    super(message);
    this.name = 'BundleVerificationError';
  }
}

export class BundleReader {
  public readonly tar: TarIndex;

  private constructor(
    public readonly filePath: string,
    tar: TarIndex,
  ) {
    this.tar = tar;
  }

  static open(filePath: string): BundleReader {
    const tar = TarIndex.open(filePath);
    return new BundleReader(filePath, tar);
  }

  /**
   * 完整五階段載入與驗證（§3.2 & §5.2）：
   * 1. 讀取清單
   * 2. 驗證簽章（Ed25519）
   * 3. 驗證檔案完整性（逐檔核對大小與 SHA-256，並拒絕未列於 manifest 的多餘檔案）
   * 4. 讀取資料庫結構（schema/expected.json）
   * 5. 讀取可同步資料（data/*.ndjson、files/maps/*、files/media/*）
   */
  verifyAndAnalyze(onEvent?: (e: ProgressEvent) => void, publicKeyPem?: string): BundleSummary {
    const emit = (stage: string, label: string, done?: number, total?: number, detail?: string) => {
      onEvent?.({ type: 'progress', stage, label, done, total, detail });
    };

    // 1. 讀取清單
    emit('manifest', '讀取清單', 0, 5, 'manifest.json');
    if (!this.tar.has('manifest.json')) {
      throw new BundleVerificationError('BUNDLE_FILE_MISSING', '更新包缺少 manifest.json');
    }
    if (!this.tar.has('manifest.sig')) {
      throw new BundleVerificationError('BUNDLE_FILE_MISSING', '更新包缺少簽章檔 manifest.sig');
    }

    const manifestBytes = this.tar.readBuffer('manifest.json', 16 * 1024 * 1024);
    const sigBytes = this.tar.readBuffer('manifest.sig', 64 * 1024);

    let manifest: BundleManifest;
    try {
      manifest = JSON.parse(manifestBytes.toString('utf8')) as BundleManifest;
    } catch {
      throw new BundleVerificationError('BUNDLE_INVALID_FORMAT', 'manifest.json 格式損毀');
    }
    if (
      !manifest ||
      manifest.format !== 1 ||
      typeof manifest.appVersion !== 'string' ||
      !Array.isArray(manifest.files)
    ) {
      throw new BundleVerificationError('BUNDLE_INVALID_FORMAT', '不支援的更新包清單格式');
    }

    // 2. 驗證簽章
    emit('signature', '驗證簽章', 1, 5, 'manifest.sig');
    const sigOk = verifyManifestSignature(manifestBytes, sigBytes, publicKeyPem);
    if (!sigOk) {
      throw new BundleVerificationError('BUNDLE_SIGNATURE_INVALID', '更新包簽章驗證失敗');
    }

    // 3. 驗證檔案完整性
    const listedByPath = new Map<string, { size: number; sha256: string }>();
    for (const item of manifest.files) {
      if (!item.path || item.path === 'manifest.json' || item.path === 'manifest.sig') {
        throw new BundleVerificationError('BUNDLE_INVALID_FORMAT', `清單路徑不合法：${item.path}`);
      }
      if (listedByPath.has(item.path)) {
        throw new BundleVerificationError('BUNDLE_INVALID_FORMAT', `清單出現重複檔案：${item.path}`);
      }
      listedByPath.set(item.path, { size: item.size, sha256: item.sha256.toLowerCase() });
    }

    for (const actual of this.tar.list()) {
      if (actual.path === 'manifest.json' || actual.path === 'manifest.sig') continue;
      if (!listedByPath.has(actual.path)) {
        throw new BundleVerificationError(
          'BUNDLE_UNLISTED_FILE',
          `更新包含有未簽署的檔案：${actual.path}`,
        );
      }
    }

    const totalFiles = manifest.files.length;
    let verifiedCount = 0;
    for (const expected of manifest.files) {
      emit('files', '驗證檔案完整性', verifiedCount, totalFiles, expected.path);
      const meta = this.tar.get(expected.path);
      if (!meta) {
        throw new BundleVerificationError(
          'BUNDLE_FILE_MISSING',
          `更新包缺少檔案：${expected.path}`,
        );
      }
      if (meta.size !== expected.size) {
        throw new BundleVerificationError(
          'BUNDLE_HASH_MISMATCH',
          `檔案大小不符：${expected.path}`,
        );
      }
      const actualSha = this.tar.computeSha256(expected.path).toLowerCase();
      const expectedSha = expected.sha256.replace(/^sha256:/i, '').toLowerCase();
      if (actualSha !== expectedSha) {
        throw new BundleVerificationError(
          'BUNDLE_HASH_MISMATCH',
          `檔案雜湊不符：${expected.path}`,
        );
      }
      verifiedCount += 1;
    }
    emit('files', '驗證檔案完整性', totalFiles, totalFiles);

    // 4. 讀取資料庫結構
    emit('schema', '讀取資料庫結構', 4, 5, 'schema/expected.json');
    if (!this.tar.has('schema/expected.json')) {
      throw new BundleVerificationError('BUNDLE_FILE_MISSING', '更新包缺少 schema/expected.json');
    }
    let schema: SchemaExpected;
    try {
      schema = JSON.parse(this.tar.readText('schema/expected.json')) as SchemaExpected;
    } catch {
      throw new BundleVerificationError('BUNDLE_SCHEMA_INVALID', 'schema/expected.json 格式損毀');
    }
    if (!schema || typeof schema.tables !== 'object' || !Array.isArray(schema.migrationLedger)) {
      throw new BundleVerificationError('BUNDLE_SCHEMA_INVALID', 'schema/expected.json 結構不完整');
    }

    // 5. 讀取可同步資料統計
    emit('data', '讀取可同步資料', 5, 5);
    const tableRowCounts: Record<string, number> = {};
    let mapFileCount = 0;
    let mediaFileCount = 0;

    for (const entry of this.tar.list()) {
      if (entry.path.startsWith('data/') && entry.path.endsWith('.ndjson')) {
        const table = entry.path.slice('data/'.length, -'.ndjson'.length);
        const text = this.tar.readText(entry.path).trim();
        tableRowCounts[table] = text ? text.split('\n').filter((l) => l.trim().length > 0).length : 0;
      } else if (
        entry.path.startsWith('files/maps/') &&
        entry.path.endsWith('.json') &&
        !entry.path.endsWith('.meta.json') &&
        entry.path !== 'files/maps/active-map.json'
      ) {
        mapFileCount += 1;
      } else if (entry.path.startsWith('files/media/')) {
        mediaFileCount += 1;
      }
    }

    const bundleId = crypto.createHash('sha256').update(manifestBytes).digest('hex').slice(0, 16);

    return {
      bundleId,
      filePath: this.filePath,
      totalBytes: this.tar.fileSize,
      manifest,
      schema,
      tableRowCounts,
      mapFileCount,
      mediaFileCount,
    };
  }

  readTableRecords(table: string): SyncRowRecord[] {
    const p = `data/${table}.ndjson`;
    if (!this.tar.has(p)) return [];
    const text = this.tar.readText(p);
    const out: SyncRowRecord[] = [];
    for (const line of text.split('\n')) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      out.push(JSON.parse(trimmed) as SyncRowRecord);
    }
    return out;
  }
}
