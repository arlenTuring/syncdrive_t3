import * as crypto from 'node:crypto';
import * as fs from 'node:fs';
import * as http from 'node:http';
import * as https from 'node:https';
import * as os from 'node:os';
import * as path from 'node:path';
import type * as tls from 'node:tls';
import * as zlib from 'node:zlib';
import { BundleReader, BundleVerificationError } from './bundle';
import { serializeKeyObject } from './data-diff';
import { verifyManifestSignature } from './signing';
import { TarIndex } from './tar-reader';
import { compareSemver } from './target-analyzer';
import { KnownHostsStore } from '../server/agent-tls';
import type {
  BundleManifest,
  BundleSummary,
  ProgressEvent,
  ReleaseCatalogEntry,
  ReleaseMetadata,
  ReleaseRepoIndex,
  ReleaseRowDigest,
  SchemaExpected,
  SyncRowRecord,
  TargetState,
} from './types';

export const DEFAULT_GCP_HOST = '34.80.212.207';
export const DEFAULT_REMOTE_PORT = 9443;
export const DEFAULT_REPO_URL =
  process.env.SYNCDRIVE_REPO_URL ?? `https://${DEFAULT_GCP_HOST}:${DEFAULT_REMOTE_PORT}/v1/repo`;

/** 更新倉庫密碼（＝倉庫主機的 UPDATE_AGENT_TOKEN）；只存在記憶體，只送給 HTTPS 網址 */
let repoAccessToken = '';
export function setRepoAccessToken(token: string | undefined): void {
  repoAccessToken = (token ?? '').trim();
}

function repoAuthHeaders(parsed: URL): Record<string, string> {
  return repoAccessToken && parsed.protocol === 'https:'
    ? { Authorization: `Bearer ${repoAccessToken}` }
    : {};
}

// shortcut: 倉庫主機第一次連線自動記住憑證指紋（不跳確認），之後指紋不同就拒絕；要嚴格時改成跟遠端目標一樣先確認
function pinRepoCertificate(req: http.ClientRequest, parsed: URL): void {
  if (parsed.protocol !== 'https:') return;
  const port = Number(parsed.port) || 443;
  req.on('socket', (socket) => {
    (socket as tls.TLSSocket).on('secureConnect', () => {
      const cert = (socket as tls.TLSSocket).getPeerX509Certificate();
      if (!cert) {
        req.destroy(new Error(`無法取得 ${parsed.hostname}:${port} 之 TLS 憑證`));
        return;
      }
      const store = new KnownHostsStore();
      const check = store.check(parsed.hostname, port, cert.fingerprint256);
      if (check.status === 'mismatch') {
        req.destroy(new Error('更新倉庫憑證指紋不符，拒絕連線'));
      } else if (check.status === 'unknown') {
        store.trust(parsed.hostname, port, cert.fingerprint256, parsed.hostname);
      }
    });
  });
}

function serializeNaturalKey(keyObj: Record<string, unknown>): string {
  const cols = Object.keys(keyObj).sort();
  return serializeKeyObject(cols, keyObj);
}

/**
 * 從 .sdpkg 提取輕量級簽章元資料 (.sdmeta.json)。
 * 利用 TarIndex 隨機存取，不讀取數 GB 的 images/*.tar 與 runtime/*，
 * 僅需百毫秒即可提取完整結構與可同步資料摘要。
 */
export function extractReleaseMetadataFromBundle(
  sdpkgPath: string,
  opts?: {
    publicKeyPem?: string;
    includeFullSyncDataGzip?: boolean;
  },
): ReleaseMetadata {
  const absPath = path.resolve(sdpkgPath);
  const tar = TarIndex.open(absPath);

  if (!tar.has('manifest.json')) {
    throw new BundleVerificationError('BUNDLE_FILE_MISSING', '更新包缺少 manifest.json');
  }
  if (!tar.has('manifest.sig')) {
    throw new BundleVerificationError('BUNDLE_FILE_MISSING', '更新包缺少簽章檔 manifest.sig');
  }

  const manifestBytes = tar.readBuffer('manifest.json', 16 * 1024 * 1024);
  const sigBytes = tar.readBuffer('manifest.sig', 64 * 1024);
  const manifestRaw = manifestBytes.toString('utf8');
  const manifestSigBase64 = sigBytes.toString('base64');

  const sigOk = verifyManifestSignature(manifestBytes, sigBytes, opts?.publicKeyPem);
  if (!sigOk) {
    throw new BundleVerificationError('BUNDLE_SIGNATURE_INVALID', '更新包簽章驗證失敗');
  }

  let manifest: BundleManifest;
  try {
    manifest = JSON.parse(manifestRaw) as BundleManifest;
  } catch {
    throw new BundleVerificationError('BUNDLE_INVALID_FORMAT', 'manifest.json 格式損毀');
  }

  if (!tar.has('schema/expected.json')) {
    throw new BundleVerificationError('BUNDLE_FILE_MISSING', '更新包缺少 schema/expected.json');
  }
  let schema: SchemaExpected;
  try {
    schema = JSON.parse(tar.readText('schema/expected.json')) as SchemaExpected;
  } catch {
    throw new BundleVerificationError('BUNDLE_SCHEMA_INVALID', 'schema/expected.json 格式損毀');
  }

  const tableRowCounts: Record<string, number> = {};
  const syncRowDigests: Record<string, ReleaseRowDigest[]> = {};
  const rawNdjsonByTable: Record<string, string> = {};
  let mapFileCount = 0;
  let mediaFileCount = 0;

  for (const entry of tar.list()) {
    if (entry.path.startsWith('data/') && entry.path.endsWith('.ndjson')) {
      const table = entry.path.slice('data/'.length, -'.ndjson'.length);
      const text = tar.readText(entry.path).trim();
      rawNdjsonByTable[table] = text;
      const lines = text ? text.split('\n').filter((l) => l.trim().length > 0) : [];
      tableRowCounts[table] = lines.length;
      const digests: ReleaseRowDigest[] = [];
      for (const line of lines) {
        try {
          const rec = JSON.parse(line) as SyncRowRecord;
          digests.push({
            key: rec.key,
            keyStr: serializeNaturalKey(rec.key),
            label: rec.label,
            updatedAt: rec.updatedAt,
            hash: rec.hash,
          });
        } catch {
          // ignore malformed line
        }
      }
      syncRowDigests[table] = digests;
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

  let syncDataGzipBase64: string | undefined;
  if (opts?.includeFullSyncDataGzip !== false) {
    const gz = zlib.gzipSync(Buffer.from(JSON.stringify(rawNdjsonByTable), 'utf8'), {
      level: 6,
    });
    syncDataGzipBase64 = gz.toString('base64');
  }

  const bundleId = crypto.createHash('sha256').update(manifestBytes).digest('hex').slice(0, 16);

  return {
    format: 1,
    bundleId,
    fileName: path.basename(absPath),
    totalBytes: tar.fileSize,
    manifestRaw,
    manifestSigBase64,
    manifest,
    schema,
    tableRowCounts,
    mapFileCount,
    mediaFileCount,
    syncRowDigests,
    syncDataGzipBase64,
  };
}

export function ensureCachedMetadataForSdpkg(sdpkgPath: string): {
  meta: ReleaseMetadata;
  metaPath: string;
} {
  const absSdpkg = path.resolve(sdpkgPath);
  const metaPath = `${absSdpkg}.sdmeta.json`;
  const sdpkgStat = fs.statSync(absSdpkg);

  if (fs.existsSync(metaPath)) {
    try {
      const metaStat = fs.statSync(metaPath);
      if (metaStat.mtimeMs >= sdpkgStat.mtimeMs) {
        const parsed = JSON.parse(fs.readFileSync(metaPath, 'utf8')) as ReleaseMetadata;
        if (parsed && parsed.format === 1 && parsed.manifest && parsed.schema) {
          return { meta: parsed, metaPath };
        }
      }
    } catch {
      // regenerate below
    }
  }

  const meta = extractReleaseMetadataFromBundle(absSdpkg);
  try {
    fs.writeFileSync(metaPath, JSON.stringify(meta, null, 2) + '\n', 'utf8');
  } catch {
    // ignore read-only dir
  }
  return { meta, metaPath };
}

/**
 * 驗證遠端或本地載入的 ReleaseMetadata 數位簽章，並轉換為標準 BundleSummary。
 * 讓更新器在完全不下載 .sdpkg 的情況下，安全地進行所有差異與結構比對。
 */
export function verifyAndConvertMetadataToBundleSummary(
  meta: ReleaseMetadata,
  displayPath?: string,
  publicKeyPem?: string,
): BundleSummary {
  if (!meta || meta.format !== 1 || !meta.manifestRaw || !meta.manifestSigBase64) {
    throw new BundleVerificationError('BUNDLE_INVALID_FORMAT', '版本元資料格式不正確');
  }

  const manifestBytes = Buffer.from(meta.manifestRaw, 'utf8');
  const sigBytes = Buffer.from(meta.manifestSigBase64, 'base64');
  const sigOk = verifyManifestSignature(manifestBytes, sigBytes, publicKeyPem);
  if (!sigOk) {
    throw new BundleVerificationError('BUNDLE_SIGNATURE_INVALID', '版本元資料 Ed25519 簽章驗證失敗');
  }

  let verifiedManifest: BundleManifest;
  try {
    verifiedManifest = JSON.parse(meta.manifestRaw) as BundleManifest;
  } catch {
    throw new BundleVerificationError('BUNDLE_INVALID_FORMAT', 'manifest.json 格式損毀');
  }

  if (!meta.schema || typeof meta.schema.tables !== 'object') {
    throw new BundleVerificationError('BUNDLE_SCHEMA_INVALID', '版本元資料缺少資料庫結構定義');
  }

  const bundleId = crypto.createHash('sha256').update(manifestBytes).digest('hex').slice(0, 16);

  return {
    bundleId,
    filePath: displayPath ?? meta.fileName,
    totalBytes: meta.totalBytes,
    manifest: verifiedManifest,
    schema: meta.schema,
    tableRowCounts: meta.tableRowCounts ?? {},
    mapFileCount: meta.mapFileCount ?? 0,
    mediaFileCount: meta.mediaFileCount ?? 0,
  };
}

/**
 * 從 ReleaseMetadata 還原各可同步資料表的 SyncRowRecord[]，
 * 讓步驟五「資料同步」在尚未下載 2.2 GB .sdpkg 時也能直接展開比對每一筆業務資料。
 */
export function extractSyncRecordsFromMetadata(
  meta: ReleaseMetadata,
): Map<string, SyncRowRecord[]> {
  const out = new Map<string, SyncRowRecord[]>();
  if (meta.syncDataGzipBase64) {
    try {
      const jsonStr = zlib
        .gunzipSync(Buffer.from(meta.syncDataGzipBase64, 'base64'))
        .toString('utf8');
      const rawByTable = JSON.parse(jsonStr) as Record<string, string>;
      for (const [table, ndjson] of Object.entries(rawByTable)) {
        const rows: SyncRowRecord[] = [];
        for (const line of ndjson.split('\n')) {
          const trimmed = line.trim();
          if (!trimmed) continue;
          rows.push(JSON.parse(trimmed) as SyncRowRecord);
        }
        out.set(table, rows);
      }
      return out;
    } catch {
      // fallback to digests below
    }
  }

  for (const [table, digests] of Object.entries(meta.syncRowDigests ?? {})) {
    out.set(
      table,
      digests.map((d) => ({
        key: d.key,
        label: d.label,
        updatedAt: d.updatedAt,
        hash: d.hash,
        row: { ...d.key },
      })),
    );
  }
  return out;
}

export function extractBundleFileSizesFromManifest(
  manifest: BundleManifest,
): Map<string, number> {
  const out = new Map<string, number>();
  for (const f of manifest.files ?? []) {
    out.set(f.path, f.size);
  }
  return out;
}

/**
 * 快速比對 ReleaseMetadata 與 TargetState 的可同步業務資料筆數差異（免下載 .sdpkg）
 */
export function computeQuickSyncDiffCounts(
  meta: ReleaseMetadata | null | undefined,
  target: TargetState,
): {
  addedCount: number;
  updatedCount: number;
  identicalCount: number;
} | null {
  if (!meta || !meta.syncRowDigests) return null;
  if (!target.installed || !target.syncRowDigests) {
    const totalInBundle = Object.values(meta.syncRowDigests).reduce(
      (acc, arr) => acc + arr.length,
      0,
    );
    return {
      addedCount: totalInBundle,
      updatedCount: 0,
      identicalCount: 0,
    };
  }

  let addedCount = 0;
  let updatedCount = 0;
  let identicalCount = 0;

  // 只統計頂層業務主表（與 sync-tables.json 頂層項目一致）
  const rootTables = new Set([
    'operation_shifts',
    'maps',
    'time_templates',
    'maintenance_tasks',
    'operation_routes',
    'facility_slots',
    'vehicle_definitions',
    'vehicles',
    'media_library_items',
    'media_schedules',
    'media_play_schedules',
    'dashboard_planes',
    'module_dashboard_pages',
    'data_sources',
    'system_settings',
    'speed_limit_configs',
  ]);

  for (const [table, bDigests] of Object.entries(meta.syncRowDigests)) {
    if (!rootTables.has(table)) continue;
    const tDigests = target.syncRowDigests[table] ?? [];
    const tByKey = new Map<string, { hash: string; updatedAt: string | null }>();
    for (const td of tDigests) {
      tByKey.set(td.keyStr, td);
    }

    for (const bd of bDigests) {
      const hit = tByKey.get(bd.keyStr);
      if (!hit) {
        addedCount += 1;
      } else if (hit.hash !== bd.hash) {
        updatedCount += 1;
      } else {
        identicalCount += 1;
      }
    }
  }

  return { addedCount, updatedCount, identicalCount };
}

export function buildCatalogEntryFromMetadata(
  meta: ReleaseMetadata,
  opts: {
    source: 'remote-repo' | 'local-repo';
    metadataUrl: string;
    bundleUrl: string;
    localBundlePath?: string;
    localMetadataPath?: string;
    isLatest?: boolean;
  },
): ReleaseCatalogEntry {
  const syncRowCount = Object.values(meta.tableRowCounts ?? {}).reduce((a, b) => a + b, 0);
  const tableCount = Object.keys(meta.schema?.tables ?? {}).length;
  return {
    appVersion: meta.manifest.appVersion,
    gitSha: meta.manifest.gitSha,
    builtAt: meta.manifest.builtAt,
    totalBytes: meta.totalBytes,
    bundleId: meta.bundleId,
    fileName: meta.fileName,
    migrationCount: meta.manifest.migrations.length,
    tableCount,
    syncRowCount,
    hasData: Boolean(meta.manifest.dataSource && syncRowCount > 0),
    dataSourceHost: meta.manifest.dataSource?.host ?? null,
    dataSourceExportedAt: meta.manifest.dataSource?.exportedAt ?? null,
    isLatest: opts.isLatest ?? false,
    source: opts.source,
    metadataUrl: opts.metadataUrl,
    bundleUrl: opts.bundleUrl,
    localBundlePath: opts.localBundlePath,
    localMetadataPath: opts.localMetadataPath,
  };
}

/**
 * 掃描本機已存在的更新倉庫目錄與 dist-releases 目錄
 */
export function discoverLocalReleaseCatalog(installRoot?: string): {
  entries: ReleaseCatalogEntry[];
  metadataMap: Map<string, ReleaseMetadata>;
} {
  const candidateDirs = Array.from(
    new Set(
      [
        // 啟動腳本所在的資料夾（USB）：放了 .sdpkg 就直接列出來，現場不用連網
        process.env.SYNCDRIVE_MEDIA_DIR ?? '',
        installRoot ? path.join(installRoot, 'releases') : '',
        '/opt/syncdrive_t3/releases',
        path.resolve(__dirname, '..', '..', 'dist-releases', 'repo'),
        path.resolve(__dirname, '..', '..', 'dist-releases'),
        path.resolve(process.cwd(), 'dist-releases', 'repo'),
        path.resolve(process.cwd(), 'dist-releases'),
        path.resolve(process.cwd(), '..', 'dist-releases', 'repo'),
        path.resolve(process.cwd(), '..', 'dist-releases'),
      ].filter(Boolean),
    ),
  );

  const byVersion = new Map<string, ReleaseCatalogEntry>();
  const metadataMap = new Map<string, ReleaseMetadata>();

  for (const dir of candidateDirs) {
    if (!fs.existsSync(dir)) continue;
    let items: fs.Dirent[] = [];
    try {
      items = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      continue;
    }

    // 1. 檢查版本子資料夾 (例如 releases/v2.8.0/metadata.json)
    for (const ent of items) {
      if (!ent.isDirectory()) continue;
      const subDir = path.join(dir, ent.name);
      const subMetaPath = path.join(subDir, 'metadata.json');
      if (!fs.existsSync(subMetaPath)) continue;
      try {
        const meta = JSON.parse(fs.readFileSync(subMetaPath, 'utf8')) as ReleaseMetadata;
        verifyAndConvertMetadataToBundleSummary(meta, subMetaPath);
        const sdpkgCandidate = path.join(subDir, meta.fileName);
        const hasSdpkg = fs.existsSync(sdpkgCandidate);
        const ver = meta.manifest.appVersion;
        if (!byVersion.has(ver) || (hasSdpkg && !byVersion.get(ver)?.localBundlePath)) {
          metadataMap.set(ver, meta);
          byVersion.set(
            ver,
            buildCatalogEntryFromMetadata(meta, {
              source: 'local-repo',
              metadataUrl: `/api/repo/local/${encodeURIComponent(ver)}/metadata.json`,
              bundleUrl: `/api/repo/local/${encodeURIComponent(ver)}/bundle.sdpkg`,
              localBundlePath: hasSdpkg ? sdpkgCandidate : undefined,
              localMetadataPath: subMetaPath,
            }),
          );
        }
      } catch {
        // skip invalid metadata
      }
    }

    // 2. 檢查直接放在目錄下的 *.sdpkg 與 *.sdmeta.json
    for (const ent of items) {
      if (!ent.isFile() || !ent.name.endsWith('.sdpkg')) continue;
      if (ent.name.includes('壞掉')) continue;
      const sdpkgAbs = path.join(dir, ent.name);
      try {
        const { meta, metaPath } = ensureCachedMetadataForSdpkg(sdpkgAbs);
        const ver = meta.manifest.appVersion;
        if (!byVersion.has(ver) || !byVersion.get(ver)?.localBundlePath) {
          metadataMap.set(ver, meta);
          byVersion.set(
            ver,
            buildCatalogEntryFromMetadata(meta, {
              source: 'local-repo',
              metadataUrl: `/api/repo/local/${encodeURIComponent(ver)}/metadata.json`,
              bundleUrl: `/api/repo/local/${encodeURIComponent(ver)}/bundle.sdpkg`,
              localBundlePath: sdpkgAbs,
              localMetadataPath: metaPath,
            }),
          );
        }
      } catch {
        // skip unverified sdpkg
      }
    }
  }

  const entries = Array.from(byVersion.values()).sort((a, b) => {
    const cmp = compareSemver(b.appVersion, a.appVersion);
    if (cmp !== 0) return cmp;
    return b.builtAt.localeCompare(a.builtAt);
  });

  if (entries.length > 0) {
    entries[0].isLatest = true;
    for (let i = 1; i < entries.length; i += 1) {
      entries[i].isLatest = false;
    }
  }

  return { entries, metadataMap };
}

function fetchBufferFromUrl(
  urlStr: string,
  opts?: { timeoutMs?: number; maxBytes?: number; headers?: Record<string, string> },
): Promise<{ statusCode: number; headers: http.IncomingHttpHeaders; body: Buffer }> {
  const timeoutMs = opts?.timeoutMs ?? 5000;
  const maxBytes = opts?.maxBytes ?? 64 * 1024 * 1024;
  return new Promise((resolve, reject) => {
    let parsed: URL;
    try {
      parsed = new URL(urlStr);
    } catch (err) {
      reject(err);
      return;
    }
    const isHttps = parsed.protocol === 'https:';
    const lib = isHttps ? https : http;
    const req = lib.request(
      parsed,
      {
        method: 'GET',
        timeout: timeoutMs,
        headers: { ...repoAuthHeaders(parsed), ...opts?.headers },
        ...(isHttps ? { rejectUnauthorized: false, agent: false } : {}),
      },
      (res) => {
        const chunks: Buffer[] = [];
        let total = 0;
        res.on('data', (chunk: Buffer) => {
          const b = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
          total += b.length;
          if (total > maxBytes) {
            req.destroy(new Error('回應超過大小上限'));
            return;
          }
          chunks.push(b);
        });
        res.on('end', () => {
          resolve({
            statusCode: res.statusCode ?? 0,
            headers: res.headers,
            body: Buffer.concat(chunks),
          });
        });
      },
    );
    pinRepoCertificate(req, parsed);
    req.on('timeout', () => {
      req.destroy(new Error(`連線逾時 (${urlStr})`));
    });
    req.on('error', reject);
    req.end();
  });
}

const updaterHashCache = new Map<string, { mtimeMs: number; sha256: string; bytes: number }>();

/** latest/ 裡各平台更新器的雜湊（檔案沒變就用上次算的），給更新器判斷自己要不要換新 */
export function latestUpdaterHashes(latestDir: string): NonNullable<ReleaseRepoIndex['updaters']> {
  const out: NonNullable<ReleaseRepoIndex['updaters']> = {};
  if (!fs.existsSync(latestDir)) return out;
  for (const fn of fs.readdirSync(latestDir)) {
    if (!fn.startsWith('syncdrive-installer-')) continue;
    const file = path.join(latestDir, fn);
    const st = fs.statSync(file);
    let hit = updaterHashCache.get(file);
    if (!hit || hit.mtimeMs !== st.mtimeMs || hit.bytes !== st.size) {
      hit = { mtimeMs: st.mtimeMs, bytes: st.size, sha256: crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex') };
      updaterHashCache.set(file, hit);
    }
    out[fn] = { sha256: hit.sha256, bytes: hit.bytes };
  }
  return out;
}

/** 從更新倉庫拿一個檔（相對 /v1/repo/），帶倉庫密碼、釘憑證指紋 */
export async function fetchRepoFile(relPath: string, maxBytes = 16 * 1024 * 1024): Promise<Buffer> {
  const url = `${DEFAULT_REPO_URL.replace(/\/+$/, '')}/${relPath}`;
  const r = await fetchBufferFromUrl(url, { timeoutMs: 120000, maxBytes });
  if (r.statusCode === 401) throw new Error('更新倉庫密碼錯誤');
  if (r.statusCode === 429) throw new Error('更新倉庫暫時拒絕連線（密碼錯太多次），10 分鐘後再試');
  if (r.statusCode !== 200) throw new Error(`更新倉庫沒有 ${relPath}（HTTP ${r.statusCode}）`);
  return r.body;
}

function resolveRelativeRepoUrl(baseRepoUrl: string, relOrAbs: string): string {
  if (/^https?:\/\//i.test(relOrAbs) || relOrAbs.startsWith('/')) {
    return relOrAbs;
  }
  const cleanBase = baseRepoUrl.replace(/\/+$/, '');
  const cleanRel = relOrAbs.replace(/^\/+/, '');
  return `${cleanBase}/${cleanRel}`;
}

export async function fetchRemoteReleaseCatalog(
  repoUrl: string,
  timeoutMs = 3500,
): Promise<ReleaseRepoIndex | 'auth-required' | null> {
  const cleanBase = repoUrl.trim().replace(/\/+$/, '');
  if (!cleanBase) return null;
  let authRequired = false;

  const candidateIndexUrls: string[] = [`${cleanBase}/index.json`];
  try {
    const u = new URL(cleanBase);
    candidateIndexUrls.push(`https://${u.hostname}:${DEFAULT_REMOTE_PORT}/v1/repo/index.json`);
  } catch {
    // ignore
  }

  for (const idxUrl of candidateIndexUrls) {
    try {
      const res = await fetchBufferFromUrl(idxUrl, { timeoutMs, maxBytes: 8 * 1024 * 1024 });
      if (res.statusCode === 401 || res.statusCode === 429) authRequired = true;
      if (res.statusCode !== 200) continue;
      const parsed = JSON.parse(res.body.toString('utf8')) as ReleaseRepoIndex;
      if (!parsed || parsed.format !== 1 || !Array.isArray(parsed.releases)) continue;

      const baseForLinks = idxUrl.slice(0, idxUrl.lastIndexOf('/'));
      const releases: ReleaseCatalogEntry[] = parsed.releases.map((r) => ({
        ...r,
        source: 'remote-repo',
        metadataUrl: resolveRelativeRepoUrl(baseForLinks, r.metadataUrl),
        bundleUrl: resolveRelativeRepoUrl(baseForLinks, r.bundleUrl),
      }));
      return {
        format: 1,
        repoUrl: cleanBase,
        updatedAt: parsed.updatedAt,
        latestVersion: parsed.latestVersion,
        releases,
        updaters: parsed.updaters,
      };
    } catch {
      // try next candidate
    }
  }
  return authRequired ? 'auth-required' : null;
}

/**
 * 載入更新檔倉庫版次清單（結合遠端 GCP 倉庫與本機倉庫快取）
 */
export async function loadReleaseRepository(opts?: {
  repoUrl?: string;
  installRoot?: string;
  onEvent?: (e: ProgressEvent) => void;
}): Promise<{
  index: ReleaseRepoIndex;
  localMetadataMap: Map<string, ReleaseMetadata>;
  remoteReachable: boolean;
  remoteAuthRequired: boolean;
}> {
  const repoUrl = (opts?.repoUrl ?? DEFAULT_REPO_URL).trim() || DEFAULT_REPO_URL;
  opts?.onEvent?.({
    type: 'progress',
    stage: 'repo',
    label: '取得更新倉庫版次清單',
    done: 0,
    total: 2,
    detail: repoUrl,
  });

  const [remoteResult, localCatalog] = await Promise.all([
    fetchRemoteReleaseCatalog(repoUrl),
    Promise.resolve(discoverLocalReleaseCatalog(opts?.installRoot)),
  ]);

  const remoteIndex = remoteResult === 'auth-required' ? null : remoteResult;
  const mergedByVersion = new Map<string, ReleaseCatalogEntry>();

  for (const loc of localCatalog.entries) {
    mergedByVersion.set(loc.appVersion, { ...loc });
  }

  if (remoteIndex) {
    for (const rem of remoteIndex.releases) {
      const existingLocal = mergedByVersion.get(rem.appVersion);
      mergedByVersion.set(rem.appVersion, {
        ...rem,
        source: 'remote-repo',
        localBundlePath: existingLocal?.localBundlePath,
        localMetadataPath: existingLocal?.localMetadataPath,
      });
    }
  }

  const releases = Array.from(mergedByVersion.values()).sort((a, b) => {
    const cmp = compareSemver(b.appVersion, a.appVersion);
    if (cmp !== 0) return cmp;
    return b.builtAt.localeCompare(a.builtAt);
  });

  let latestVersion: string | null = null;
  if (releases.length > 0) {
    latestVersion = releases[0].appVersion;
    for (let i = 0; i < releases.length; i += 1) {
      releases[i].isLatest = i === 0;
    }
  }

  opts?.onEvent?.({
    type: 'progress',
    stage: 'repo',
    label: '取得更新倉庫版次清單',
    done: 1,
    total: 2,
    detail: latestVersion ? `v${latestVersion}` : '0',
  });

  return {
    index: {
      format: 1,
      repoUrl,
      updatedAt: remoteIndex?.updatedAt ?? new Date().toISOString(),
      latestVersion,
      releases,
      updaters: remoteIndex?.updaters,
    },
    localMetadataMap: localCatalog.metadataMap,
    remoteReachable: Boolean(remoteIndex),
    remoteAuthRequired: remoteResult === 'auth-required',
  };
}

/**
 * 載入指定發行版次的輕量簽章元資料 (ReleaseMetadata) 並驗證 Ed25519 簽章，
 * 無需下載數 GB 的 .sdpkg 即可獲得完整的結構與資料差異比對能力。
 */
export async function loadReleaseMetadataForEntry(
  entry: ReleaseCatalogEntry,
  localMetadataMap?: Map<string, ReleaseMetadata>,
  onEvent?: (e: ProgressEvent) => void,
): Promise<{ metadata: ReleaseMetadata; summary: BundleSummary }> {
  onEvent?.({
    type: 'progress',
    stage: 'repo_meta',
    label: '讀取版次元資料與驗證簽章',
    done: 1,
    total: 2,
    detail: `v${entry.appVersion}`,
  });

  let meta: ReleaseMetadata | undefined = localMetadataMap?.get(entry.appVersion);

  if (!meta && entry.localMetadataPath && fs.existsSync(entry.localMetadataPath)) {
    meta = JSON.parse(fs.readFileSync(entry.localMetadataPath, 'utf8')) as ReleaseMetadata;
  }

  if (!meta && /^https?:\/\//i.test(entry.metadataUrl)) {
    const res = await fetchBufferFromUrl(entry.metadataUrl, {
      timeoutMs: 10000,
      maxBytes: 32 * 1024 * 1024,
    });
    if (res.statusCode !== 200) {
      throw new Error(`無法從更新倉庫取得 v${entry.appVersion} 元資料 (HTTP ${res.statusCode})`);
    }
    meta = JSON.parse(res.body.toString('utf8')) as ReleaseMetadata;
  }

  if (!meta && entry.localBundlePath && fs.existsSync(entry.localBundlePath)) {
    meta = ensureCachedMetadataForSdpkg(entry.localBundlePath).meta;
  }

  if (!meta) {
    throw new Error(`找不到版次 v${entry.appVersion} 的元資料`);
  }

  const displaySource =
    entry.localBundlePath && fs.existsSync(entry.localBundlePath)
      ? entry.localBundlePath
      : `GCP 更新倉庫 (${entry.fileName})`;

  const summary = verifyAndConvertMetadataToBundleSummary(meta, displaySource);

  onEvent?.({
    type: 'progress',
    stage: 'repo_meta',
    label: '讀取版次元資料與驗證簽章',
    done: 2,
    total: 2,
    detail: `v${entry.appVersion}`,
  });

  return { metadata: meta, summary };
}

/**
 * 當使用者決定執行「系統更新」或需要完整更新包時，
 * 自動從 GCP 更新倉庫串流下載 .sdpkg（支援 HTTP Range 續傳）並執行完整驗簽與逐檔 SHA-256 核對。
 */
export async function ensureReleaseBundleDownloaded(
  entry: ReleaseCatalogEntry,
  opts?: {
    installRoot?: string;
    onEvent?: (e: ProgressEvent) => void;
  },
): Promise<string> {
  if (entry.localBundlePath && fs.existsSync(entry.localBundlePath)) {
    const st = fs.statSync(entry.localBundlePath);
    if (st.size === entry.totalBytes) {
      return entry.localBundlePath;
    }
  }

  const cacheDirs = [
    opts?.installRoot ? path.join(opts.installRoot, 'updater', 'cache') : '',
    path.join(os.homedir(), '.syncdrive', 'cache'),
    path.join(os.tmpdir(), 'syncdrive-release-cache'),
  ].filter(Boolean);

  let cacheDir = cacheDirs[cacheDirs.length - 1];
  for (const d of cacheDirs) {
    try {
      fs.mkdirSync(d, { recursive: true });
      cacheDir = d;
      break;
    } catch {
      // try next writable dir
    }
  }

  const destFile = path.join(cacheDir, entry.fileName || `syncdrive-t3-v${entry.appVersion}.sdpkg`);
  if (fs.existsSync(destFile) && fs.statSync(destFile).size === entry.totalBytes) {
    // 驗證快取檔案完整性
    BundleReader.open(destFile).verifyAndAnalyze();
    return destFile;
  }

  if (!/^https?:\/\//i.test(entry.bundleUrl)) {
    throw new Error(`找不到可下載的更新包網址：${entry.bundleUrl}`);
  }

  const partFile = `${destFile}.part`;
  const existingBytes = fs.existsSync(partFile) ? fs.statSync(partFile).size : 0;
  const totalExpected = entry.totalBytes;

  opts?.onEvent?.({
    type: 'progress',
    stage: 'download',
    label: '從更新倉庫下載更新包',
    done: existingBytes,
    total: totalExpected,
    detail: `v${entry.appVersion}`,
  });

  await new Promise<void>((resolve, reject) => {
    const parsed = new URL(entry.bundleUrl);
    const isHttps = parsed.protocol === 'https:';
    const lib = isHttps ? https : http;
    const headers: Record<string, string> = { ...repoAuthHeaders(parsed) };
    if (existingBytes > 0 && existingBytes < totalExpected) {
      headers.Range = `bytes=${existingBytes}-`;
    }

    const req = lib.request(
      parsed,
      {
        method: 'GET',
        headers,
        ...(isHttps ? { rejectUnauthorized: false, agent: false } : {}),
      },
      (res) => {
        const code = res.statusCode ?? 0;
        if (code !== 200 && code !== 206) {
          reject(new Error(`下載更新包失敗 (HTTP ${code})`));
          return;
        }
        const isResume = code === 206 && existingBytes > 0;
        let written = isResume ? existingBytes : 0;
        const outStream = fs.createWriteStream(partFile, {
          flags: isResume ? 'a' : 'w',
          mode: 0o644,
        });

        let lastEmitMs = 0;
        res.on('data', (chunk: Buffer) => {
          written += chunk.length;
          const now = Date.now();
          if (now - lastEmitMs >= 150 || written >= totalExpected) {
            lastEmitMs = now;
            const mbDone = (written / (1024 * 1024)).toFixed(0);
            const mbTotal = (totalExpected / (1024 * 1024)).toFixed(0);
            opts?.onEvent?.({
              type: 'progress',
              stage: 'download',
              label: '從更新倉庫下載更新包',
              done: written,
              total: totalExpected,
              detail: `${mbDone} / ${mbTotal} MB`,
            });
          }
        });

        res.pipe(outStream);
        outStream.on('finish', () => {
          outStream.close();
          resolve();
        });
        outStream.on('error', reject);
        res.on('error', reject);
      },
    );
    pinRepoCertificate(req, parsed);
    req.on('error', reject);
    req.end();
  });

  fs.renameSync(partFile, destFile);
  // 下載完成後執行完整 Ed25519 驗簽與逐檔 SHA-256 驗證
  BundleReader.open(destFile).verifyAndAnalyze(opts?.onEvent);
  return destFile;
}

/**
 * 將指定目錄下的所有 .sdpkg 整理發布為標準靜態更新倉庫結構 (index.json + v<ver>/metadata.json + v<ver>/<file>.sdpkg)
 */
export function buildStaticReleaseRepository(opts: {
  sourceBundles: string[];
  repoOutDir: string;
  installerBinDir?: string;
}): ReleaseRepoIndex {
  const repoOutDir = path.resolve(opts.repoOutDir);
  fs.mkdirSync(repoOutDir, { recursive: true });

  // 先載入目標倉庫既有的版本元資料（保留歷史時期發行的版本）
  const byVersion = new Map<string, { meta: ReleaseMetadata; hasLocalBundle: boolean }>();
  for (const ent of fs.readdirSync(repoOutDir, { withFileTypes: true })) {
    if (!ent.isDirectory() || !ent.name.startsWith('v')) continue;
    const metaFile = path.join(repoOutDir, ent.name, 'metadata.json');
    if (!fs.existsSync(metaFile)) continue;
    try {
      const m = JSON.parse(fs.readFileSync(metaFile, 'utf8')) as ReleaseMetadata;
      verifyAndConvertMetadataToBundleSummary(m, metaFile);
      const bFile = path.join(repoOutDir, ent.name, m.fileName);
      byVersion.set(m.manifest.appVersion, {
        meta: m,
        hasLocalBundle: fs.existsSync(bFile),
      });
    } catch {
      // ignore invalid
    }
  }

  for (const sdpkgPath of opts.sourceBundles) {
    const absSdpkg = path.resolve(sdpkgPath);
    if (!fs.existsSync(absSdpkg)) continue;
    const { meta } = ensureCachedMetadataForSdpkg(absSdpkg);
    const ver = meta.manifest.appVersion;
    const verDir = path.join(repoOutDir, `v${ver}`);
    fs.mkdirSync(verDir, { recursive: true });

    const destMeta = path.join(verDir, 'metadata.json');
    fs.writeFileSync(destMeta, JSON.stringify(meta, null, 2) + '\n', 'utf8');

    const destBundle = path.join(verDir, meta.fileName);
    if (path.resolve(absSdpkg) !== path.resolve(destBundle)) {
      if (!fs.existsSync(destBundle) || fs.statSync(destBundle).size !== meta.totalBytes) {
        try {
          fs.rmSync(destBundle, { force: true });
          fs.linkSync(absSdpkg, destBundle);
        } catch {
          fs.copyFileSync(absSdpkg, destBundle);
        }
      }
    }

    byVersion.set(ver, { meta, hasLocalBundle: true });
  }

  // 若提供 installerBinDir，同步複製最新版更新器執行檔到 latest/
  if (opts.installerBinDir && fs.existsSync(opts.installerBinDir)) {
    const latestDir = path.join(repoOutDir, 'latest');
    fs.mkdirSync(latestDir, { recursive: true });
    for (const fn of fs.readdirSync(opts.installerBinDir)) {
      if (!fn.startsWith('syncdrive-installer-')) continue;
      const src = path.join(opts.installerBinDir, fn);
      const dst = path.join(latestDir, fn);
      if (fs.statSync(src).isFile()) {
        fs.copyFileSync(src, dst);
        fs.chmodSync(dst, 0o755);
      }
    }
  }

  const sortedMetas = Array.from(byVersion.values())
    .map((v) => v.meta)
    .sort((a, b) => {
      const cmp = compareSemver(b.manifest.appVersion, a.manifest.appVersion);
      if (cmp !== 0) return cmp;
      return b.manifest.builtAt.localeCompare(a.manifest.builtAt);
    });

  const releases: ReleaseCatalogEntry[] = sortedMetas.map((meta, idx) => {
    const ver = meta.manifest.appVersion;
    return buildCatalogEntryFromMetadata(meta, {
      source: 'remote-repo',
      isLatest: idx === 0,
      metadataUrl: `v${ver}/metadata.json`,
      bundleUrl: `v${ver}/${meta.fileName}`,
    });
  });

  const updaters = latestUpdaterHashes(path.join(repoOutDir, 'latest'));

  const index: ReleaseRepoIndex = {
    format: 1,
    repoUrl: DEFAULT_REPO_URL,
    updatedAt: new Date().toISOString(),
    latestVersion: releases[0]?.appVersion ?? null,
    releases,
    updaters,
  };

  fs.writeFileSync(
    path.join(repoOutDir, 'index.json'),
    JSON.stringify(index, null, 2) + '\n',
    'utf8',
  );

  return index;
}
