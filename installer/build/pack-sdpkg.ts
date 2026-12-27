import * as crypto from 'node:crypto';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { BundleReader } from '../core/bundle';
import {
  buildStaticReleaseRepository,
  ensureCachedMetadataForSdpkg,
} from '../core/release-repo';
import { DEFAULT_SIGNING_KEY_PATH, signManifestBytes } from '../core/signing';
import { TarIndex } from '../core/tar-reader';
import { TarWriter } from '../core/tar-writer';
import type {
  BundleDataSourceInfo,
  BundleFileEntry,
  BundleImageEntry,
  BundleManifest,
  BundleMigrationEntry,
} from '../core/types';

interface CliOptions {
  stageDir: string;
  output: string;
  appVersion: string;
  gitSha: string;
  signingKeyPath: string;
  minAgentProtocol: number;
}

function parseArgs(argv: string[]): CliOptions {
  let stageDir = '';
  let output = '';
  let appVersion = '';
  let gitSha = 'unknown';
  let signingKeyPath = process.env.SYNCDRIVE_SIGNING_KEY || DEFAULT_SIGNING_KEY_PATH;
  let minAgentProtocol = 1;

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--stage-dir' && argv[i + 1]) {
      stageDir = path.resolve(argv[i + 1]);
      i += 1;
    } else if (arg === '--output' && argv[i + 1]) {
      output = path.resolve(argv[i + 1]);
      i += 1;
    } else if (arg === '--app-version' && argv[i + 1]) {
      appVersion = argv[i + 1];
      i += 1;
    } else if (arg === '--git-sha' && argv[i + 1]) {
      gitSha = argv[i + 1];
      i += 1;
    } else if (arg === '--signing-key' && argv[i + 1]) {
      signingKeyPath = path.resolve(argv[i + 1]);
      i += 1;
    } else if (arg === '--min-agent-protocol' && argv[i + 1]) {
      minAgentProtocol = Number(argv[i + 1]);
      i += 1;
    }
  }

  if (!stageDir || !output || !appVersion) {
    throw new Error(
      '用法：pack-sdpkg.ts --stage-dir <dir> --output <file.sdpkg> --app-version <ver> [--git-sha <sha>] [--signing-key <keyPath>]',
    );
  }
  return { stageDir, output, appVersion, gitSha, signingKeyPath, minAgentProtocol };
}

function formatLocalIsoWithOffset(d: Date): string {
  const pad = (n: number) => String(Math.abs(Math.trunc(n))).padStart(2, '0');
  const tzMin = -d.getTimezoneOffset();
  const sign = tzMin >= 0 ? '+' : '-';
  const hh = pad(Math.floor(Math.abs(tzMin) / 60));
  const mm = pad(Math.abs(tzMin) % 60);
  return (
    `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}` +
    `T${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}${sign}${hh}:${mm}`
  );
}

function computeFileSha256(filePath: string): { size: number; sha256: string } {
  const st = fs.statSync(filePath);
  const hash = crypto.createHash('sha256');
  const fd = fs.openSync(filePath, 'r');
  const buf = Buffer.allocUnsafe(1024 * 1024);
  let remaining = st.size;
  let pos = 0;
  try {
    while (remaining > 0) {
      const toRead = Math.min(buf.length, remaining);
      const n = fs.readSync(fd, buf, 0, toRead, pos);
      if (n <= 0) break;
      hash.update(n === buf.length ? buf : buf.subarray(0, n));
      remaining -= n;
      pos += n;
    }
  } finally {
    fs.closeSync(fd);
  }
  return { size: st.size, sha256: hash.digest('hex') };
}

function collectFilesRecursively(rootDir: string): Array<{ relPath: string; absPath: string }> {
  const results: Array<{ relPath: string; absPath: string }> = [];
  const walk = (currDir: string, relPrefix: string) => {
    const entries = fs.readdirSync(currDir, { withFileTypes: true }).sort((a, b) =>
      a.name.localeCompare(b.name),
    );
    for (const ent of entries) {
      if (ent.name === '.DS_Store' || ent.name.startsWith('~$')) continue;
      if (!relPrefix && (ent.name === '.data-source.json' || ent.name === 'manifest.json' || ent.name === 'manifest.sig')) {
        continue;
      }
      const abs = path.join(currDir, ent.name);
      const rel = relPrefix ? `${relPrefix}/${ent.name}` : ent.name;
      if (ent.isDirectory()) {
        walk(abs, rel);
      } else if (ent.isFile()) {
        results.push({ relPath: rel, absPath: abs });
      }
    }
  };
  walk(rootDir, '');
  return results;
}

function inspectDockerSaveTar(tarAbsPath: string, bundleRelPath: string): BundleImageEntry[] {
  if (!fs.existsSync(tarAbsPath)) return [];
  const tar = TarIndex.open(tarAbsPath);
  if (!tar.has('manifest.json')) return [];
  const raw = JSON.parse(tar.readText('manifest.json')) as Array<{
    Config: string;
    RepoTags?: string[];
  }>;
  const digests = new Map<string, string>();
  if (tar.has('index.json')) {
    const index = JSON.parse(tar.readText('index.json')) as {
      manifests: Array<{ digest: string; annotations?: Record<string, string> }>;
    };
    for (const m of index.manifests) {
      const name = m.annotations?.['io.containerd.image.name'];
      if (name) digests.set(name.replace(/^docker\.io\/(library\/)?/, ''), m.digest);
    }
  }
  const out: BundleImageEntry[] = [];
  for (const item of raw) {
    const configSha = tar.has(item.Config)
      ? `sha256:${tar.computeSha256(item.Config)}`
      : `sha256:${path.basename(item.Config, '.json')}`;
    for (const tag of item.RepoTags ?? []) {
      out.push({
        ref: tag,
        id: configSha,
        manifestDigest: digests.get(tag),
        file: bundleRelPath,
      });
    }
  }
  return out;
}

function readMigrationsList(stageDir: string): BundleMigrationEntry[] {
  const orderPath = path.join(stageDir, 'migrations', 'order.txt');
  if (!fs.existsSync(orderPath)) {
    throw new Error(`缺少 migrations/order.txt：${orderPath}`);
  }
  const lines = fs.readFileSync(orderPath, 'utf8').split(/\r?\n/);
  const out: BundleMigrationEntry[] = [];
  for (const line of lines) {
    const id = line.replace(/\s+#.*$/, '').trim();
    if (!id || id.startsWith('#')) continue;
    const sqlPath = path.join(stageDir, 'migrations', id);
    if (!fs.existsSync(sqlPath)) {
      throw new Error(`migrations/order.txt 列出的檔案不存在：migrations/${id}`);
    }
    const { sha256 } = computeFileSha256(sqlPath);
    out.push({ id, checksum: `sha256:${sha256}` });
  }
  return out;
}

function entrySortRank(relPath: string): number {
  if (relPath.startsWith('schema/')) return 1;
  if (relPath.startsWith('migrations/')) return 2;
  if (relPath.startsWith('data/')) return 3;
  if (relPath.startsWith('files/')) return 4;
  if (relPath.startsWith('app/')) return 5;
  if (relPath.startsWith('bin/')) return 6;
  if (relPath.startsWith('runtime/')) return 7;
  if (relPath.startsWith('images/')) return 8;
  return 9;
}

export function packSdpkg(opts: CliOptions): void {
  if (!fs.existsSync(opts.signingKeyPath)) {
    throw new Error(
      `找不到簽章私鑰：${opts.signingKeyPath}（請先執行 npm --prefix installer run keygen）`,
    );
  }
  const privateKeyPem = fs.readFileSync(opts.signingKeyPath, 'utf8');

  const collected = collectFilesRecursively(opts.stageDir).sort((a, b) => {
    const ra = entrySortRank(a.relPath);
    const rb = entrySortRank(b.relPath);
    if (ra !== rb) return ra - rb;
    return a.relPath.localeCompare(b.relPath);
  });

  console.log(`==> 計算包內 ${collected.length} 個檔案之 SHA-256 雜湊...`);
  const files: BundleFileEntry[] = collected.map(({ relPath, absPath }) => {
    const { size, sha256 } = computeFileSha256(absPath);
    return { path: relPath, size, sha256 };
  });

  const images: BundleImageEntry[] = [
    ...inspectDockerSaveTar(path.join(opts.stageDir, 'images', 'syncdrive.tar'), 'images/syncdrive.tar'),
    ...inspectDockerSaveTar(path.join(opts.stageDir, 'images', 'thirdparty.tar'), 'images/thirdparty.tar'),
  ];

  const migrations = readMigrationsList(opts.stageDir);

  let dataSource: BundleDataSourceInfo | null = null;
  const dsMetaPath = path.join(opts.stageDir, '.data-source.json');
  if (fs.existsSync(dsMetaPath)) {
    const parsed = JSON.parse(fs.readFileSync(dsMetaPath, 'utf8')) as {
      dataSource: BundleDataSourceInfo | null;
    };
    dataSource = parsed.dataSource ?? null;
  }

  const manifest: BundleManifest = {
    format: 1,
    appVersion: opts.appVersion,
    gitSha: opts.gitSha,
    builtAt: formatLocalIsoWithOffset(new Date()),
    arch: 'linux-x64',
    minAgentProtocol: opts.minAgentProtocol,
    images,
    migrations,
    dataSource,
    files,
  };

  const manifestBytes = Buffer.from(JSON.stringify(manifest, null, 2) + '\n', 'utf8');
  const sigBytes = signManifestBytes(manifestBytes, privateKeyPem);

  fs.mkdirSync(path.dirname(opts.output), { recursive: true });
  console.log(`==> 寫入並簽署更新包：${opts.output}`);
  const writer = new TarWriter(opts.output);
  try {
    writer.addBuffer('manifest.json', manifestBytes, { mode: 0o644 });
    writer.addBuffer('manifest.sig', sigBytes, { mode: 0o644 });
    for (const { relPath, absPath } of collected) {
      writer.addFile(relPath, absPath);
    }
  } finally {
    writer.close();
  }

  console.log('==> 以內嵌公鑰重新開啟 .sdpkg 進行完整簽章與逐檔 SHA-256 自我驗證...');
  const reader = BundleReader.open(opts.output);
  const summary = reader.verifyAndAnalyze();
  const mb = (summary.totalBytes / (1024 * 1024)).toFixed(1);
  console.log(
    `  ✓ 更新包驗證通過：v${summary.manifest.appVersion} (${mb} MiB, ${summary.manifest.files.length} 檔案, ${summary.manifest.images.length} 映像, ${summary.manifest.migrations.length} 支 Migration)`,
  );

  console.log('==> 產出免下載差異探知元資料 (.sdmeta.json) 並更新本地發行倉庫索引...');
  const { metaPath } = ensureCachedMetadataForSdpkg(opts.output);
  const outDir = path.dirname(opts.output);
  const repoDir = path.join(outDir, 'repo');
  const binDir = path.join(opts.stageDir, 'bin');
  const repoIndex = buildStaticReleaseRepository({
    sourceBundles: [opts.output],
    repoOutDir: repoDir,
    installerBinDir: fs.existsSync(binDir) ? binDir : undefined,
  });
  console.log(
    `  ✓ 已產生元資料：${metaPath}，倉庫索引共 ${repoIndex.releases.length} 個版次（最新：v${repoIndex.latestVersion ?? summary.manifest.appVersion}）`,
  );
}

if (require.main === module) {
  try {
    packSdpkg(parseArgs(process.argv.slice(2)));
  } catch (err) {
    console.error('封裝 .sdpkg 失敗：', err);
    process.exit(1);
  }
}
