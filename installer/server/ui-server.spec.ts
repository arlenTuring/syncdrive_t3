import * as assert from 'node:assert/strict';
import * as crypto from 'node:crypto';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { describe, it } from 'node:test';
import { signManifestBytes } from '../core/signing';
import {
  buildStaticReleaseRepository,
  extractReleaseMetadataFromBundle,
  verifyAndConvertMetadataToBundleSummary,
} from '../core/release-repo';
import { TarWriter } from '../core/tar-writer';
import type { BundleManifest, SchemaExpected } from '../core/types';
import { enUS } from '../ui/i18n/en-US';
import { zhTW } from '../ui/i18n/zh-TW';
import { startInstallerUiServer } from './ui-server';

function buildSignedTestSdpkg(outPath: string): void {
  const signingKeyPath = path.join(os.homedir(), '.syncdrive', 'release-signing.key');
  const privateKeyPem = fs.readFileSync(signingKeyPath, 'utf8');

  const schema: SchemaExpected = {
    tables: {},
    hypertables: {},
    extensions: [],
    migrationLedger: [],
  };
  const schemaBuf = Buffer.from(JSON.stringify(schema), 'utf8');
  const migOrderBuf = Buffer.from('deploy/migrations/20261008-required-extensions.sql\n', 'utf8');

  const files = [
    {
      path: 'schema/expected.json',
      bytes: schemaBuf,
      sha256: crypto.createHash('sha256').update(schemaBuf).digest('hex'),
    },
    {
      path: 'migrations/order.txt',
      bytes: migOrderBuf,
      sha256: crypto.createHash('sha256').update(migOrderBuf).digest('hex'),
    },
  ];

  const manifest: BundleManifest = {
    format: 1,
    appVersion: '9.0.0',
    gitSha: 'testsha',
    builtAt: '2026-12-16T08:00:00+08:00',
    arch: 'linux-x64',
    minAgentProtocol: 1,
    images: [],
    migrations: [
      {
        id: 'deploy/migrations/20261008-required-extensions.sql',
        checksum: 'sha256:1111',
      },
    ],
    dataSource: null,
    files: files.map((f) => ({ path: f.path, size: f.bytes.length, sha256: f.sha256 })),
  };

  const manBytes = Buffer.from(JSON.stringify(manifest, null, 2) + '\n', 'utf8');
  const sigBytes = signManifestBytes(manBytes, privateKeyPem);

  const w = new TarWriter(outPath);
  try {
    w.addBuffer('manifest.json', manBytes);
    w.addBuffer('manifest.sig', sigBytes);
    for (const f of files) {
      w.addBuffer(f.path, f.bytes);
    }
  } finally {
    w.close();
  }
}

function collectAllStrings(obj: unknown, out: string[] = []): string[] {
  if (typeof obj === 'string') {
    out.push(obj);
  } else if (obj && typeof obj === 'object') {
    for (const v of Object.values(obj as Record<string, unknown>)) {
      collectAllStrings(v, out);
    }
  }
  return out;
}

describe('本機介面 HTTP 服務、一次性存取碼、NDJSON 串流與介面文字規範', () => {
  it('沒有或錯誤的一次性存取碼 (?k= / X-Installer-Key) 一律拒絕回傳 403 (§2)', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'installer-ui-srv-'));
    fs.writeFileSync(path.join(tmpDir, 'index.html'), '<!doctype html><html><body>OK</body></html>');
    const srv = await startInstallerUiServer({
      port: 0,
      staticUiDir: tmpDir,
      autoOpenBrowser: false,
      installRoot: tmpDir,
      requireLogin: false,
    });

    try {
      const noKeyRes = await fetch(`http://127.0.0.1:${srv.port}/api/session`);
      assert.equal(noKeyRes.status, 403);

      const badKeyRes = await fetch(`http://127.0.0.1:${srv.port}/api/session?k=wrongkey`);
      assert.equal(badKeyRes.status, 403);

      const okRes = await fetch(`http://127.0.0.1:${srv.port}/api/session`, {
        headers: { 'X-Installer-Key': srv.accessKey },
      });
      assert.equal(okRes.status, 200);
      const body = (await okRes.json()) as { localSupported: boolean };
      assert.equal(typeof body.localSupported, 'boolean');
    } finally {
      await srv.close();
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('要先用共用密碼登入；登入後其他 API 不用再給密碼', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'installer-login-'));
    fs.writeFileSync(path.join(tmpDir, 'index.html'), '<!doctype html><html><body>OK</body></html>');
    fs.mkdirSync(path.join(tmpDir, 'deploy'));
    fs.writeFileSync(path.join(tmpDir, 'deploy', '.env'), 'UPDATE_AGENT_TOKEN=shared-pass-1234\n');
    const srv = await startInstallerUiServer({ port: 0, staticUiDir: tmpDir, autoOpenBrowser: false, installRoot: tmpDir });
    const call = (p: string, body?: unknown) =>
      fetch(`http://127.0.0.1:${srv.port}${p}`, {
        method: body === undefined ? 'GET' : 'POST',
        headers: { 'X-Installer-Key': srv.accessKey, 'Content-Type': 'application/json' },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      });
    try {
      const session = (await (await call('/api/session')).json()) as { unlocked: boolean };
      assert.equal(session.unlocked, false);
      assert.equal((await call('/api/online/last')).status, 401);
      assert.equal((await call('/api/login', { password: 'wrong' })).status, 401);
      assert.equal((await call('/api/login', { password: 'shared-pass-1234' })).status, 200);
      assert.equal((await call('/api/online/last')).status, 200);
      // 帳密頁不用再帶密碼
      assert.notEqual((await call('/api/online/credentials', {})).status, 401);
    } finally {
      await srv.close();
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('介面雙語文字檔不含「提示」「說明」「注意」或問號說明段落 (§0 規則 6 & §7.2 & 驗收 13)', () => {
    const zhStrings = collectAllStrings(zhTW);
    const enStrings = collectAllStrings(enUS);
    assert.ok(zhStrings.length > 50);
    assert.equal(zhStrings.length, enStrings.length);

    for (const s of zhStrings) {
      // 「說明資料」是使用者指定的頁面名稱（交接用的網址、帳密、憑證），不是說明文字
      assert.equal(
        /提示|說明|注意/.test(s.replaceAll('說明資料', '')),
        false,
        `中文介面文字不可出現「提示／說明／注意」：${s}`,
      );
      assert.equal(/[?？]/.test(s), false, `中文介面文字不可出現問號提示：${s}`);
    }
  });

  it('NDJSON 串流格式：回傳 application/x-ndjson，逐行 JSON 含 progress 與最終 result／error 事件 (驗收 14)', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'installer-ndjson-'));
    fs.writeFileSync(path.join(tmpDir, 'index.html'), '<!doctype html><html><body>OK</body></html>');
    const goodSdpkg = path.join(tmpDir, 'good.sdpkg');
    const badSdpkg = path.join(tmpDir, 'bad.sdpkg');
    buildSignedTestSdpkg(goodSdpkg);
    fs.copyFileSync(goodSdpkg, badSdpkg);
    // 竄改最後一個檔案內容的一個位元組
    const buf = fs.readFileSync(badSdpkg);
    const marker = Buffer.from('20261008-required-extensions.sql');
    const idx = buf.lastIndexOf(marker);
    assert.ok(idx > 0);
    buf[idx] = buf[idx] ^ 0xff;
    fs.writeFileSync(badSdpkg, buf);

    const srv = await startInstallerUiServer({
      port: 0,
      staticUiDir: tmpDir,
      autoOpenBrowser: false,
      installRoot: tmpDir,
      requireLogin: false,
    });

    try {
      // 1. 正常更新包串流：每行皆為合法 JSON，含多個 progress 事件且最後一行為 type='result'
      const okRes = await fetch(`http://127.0.0.1:${srv.port}/api/bundle/analyze`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Installer-Key': srv.accessKey,
        },
        body: JSON.stringify({ filePath: goodSdpkg }),
      });
      assert.equal(okRes.status, 200);
      assert.match(String(okRes.headers.get('content-type')), /application\/x-ndjson/);

      const rawText = await okRes.text();
      const lines = rawText
        .split('\n')
        .map((l) => l.trim())
        .filter((l) => l.length > 0);
      assert.ok(lines.length >= 3, 'NDJSON 串流應包含多行進度與最終結果');

      const events = lines.map((l) => JSON.parse(l) as Record<string, unknown>);
      const progressEvents = events.filter((e) => e.type === 'progress');
      assert.ok(progressEvents.length >= 2, '應包含多個 progress 階段事件');
      for (const p of progressEvents) {
        assert.equal(typeof p.stage, 'string');
        assert.equal(typeof p.label, 'string');
      }
      const lastEvent = events[events.length - 1];
      assert.equal(lastEvent.type, 'result');
      const resultData = lastEvent.data as {
        manifest: { appVersion: string; migrations: unknown[] };
      };
      assert.equal(resultData.manifest.appVersion, '9.0.0');
      assert.equal(resultData.manifest.migrations.length, 1);

      // 2. 竄改之更新包串流：最後一行為 type='error' 且帶 BUNDLE_HASH_MISMATCH
      const errRes = await fetch(`http://127.0.0.1:${srv.port}/api/bundle/analyze`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Installer-Key': srv.accessKey,
        },
        body: JSON.stringify({ filePath: badSdpkg }),
      });
      assert.equal(errRes.status, 200);
      const errLines = (await errRes.text())
        .split('\n')
        .map((l) => l.trim())
        .filter((l) => l.length > 0)
        .map((l) => JSON.parse(l) as Record<string, unknown>);
      const lastErr = errLines[errLines.length - 1];
      assert.equal(lastErr.type, 'error');
      assert.equal(lastErr.code, 'BUNDLE_HASH_MISMATCH');
      assert.equal(typeof lastErr.message, 'string');
    } finally {
      await srv.close();
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('隨身碟（SYNCDRIVE_MEDIA_DIR）放了 .sdpkg 就直接列出並選好，不用連網也不用選檔案', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'installer-usb-'));
    fs.writeFileSync(path.join(tmpDir, 'index.html'), '<!doctype html><html><body>OK</body></html>');
    const usbDir = path.join(tmpDir, 'usb');
    fs.mkdirSync(usbDir);
    const sdpkgPath = path.join(usbDir, 'syncdrive-t3-v9.0.0.sdpkg');
    buildSignedTestSdpkg(sdpkgPath);
    // macOS 在 exFAT 隨身碟上會多寫這種檔，不能被當成安裝檔
    fs.writeFileSync(path.join(usbDir, '._syncdrive-t3-v9.0.0.sdpkg'), 'AppleDouble');
    process.env.SYNCDRIVE_MEDIA_DIR = usbDir;
    const srv = await startInstallerUiServer({
      port: 0,
      staticUiDir: tmpDir,
      autoOpenBrowser: false,
      installRoot: path.join(tmpDir, 'empty'),
      requireLogin: false,
    });
    try {
      const res = await fetch(`http://127.0.0.1:${srv.port}/api/session`, { headers: { 'X-Installer-Key': srv.accessKey } });
      const { session } = (await res.json()) as {
        session: { selectedVersion: string | null; bundlePath: string | null; bundleSummary: { manifest: { appVersion: string } } | null };
      };
      assert.equal(session.bundleSummary?.manifest.appVersion, '9.0.0');
      assert.equal(session.selectedVersion, '9.0.0');
      assert.equal(session.bundlePath, sdpkgPath);
    } finally {
      delete process.env.SYNCDRIVE_MEDIA_DIR;
      await srv.close();
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('更新檔倉庫元資料 (.sdmeta.json) 免下載完整 .sdpkg 即可驗簽並比對系統差異，且預設遠端主機為 GCP 34.80.212.207', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'installer-repo-'));
    fs.writeFileSync(path.join(tmpDir, 'index.html'), '<!doctype html><html><body>OK</body></html>');
    const sdpkgPath = path.join(tmpDir, 'syncdrive-t3-v9.0.0.sdpkg');
    buildSignedTestSdpkg(sdpkgPath);

    // 1. 提取輕量元資料並驗證簽章
    const meta = extractReleaseMetadataFromBundle(sdpkgPath);
    assert.equal(meta.manifest.appVersion, '9.0.0');
    const summary = verifyAndConvertMetadataToBundleSummary(meta);
    assert.equal(summary.manifest.appVersion, '9.0.0');

    // 竄改元資料內 manifestRaw 任一字元應立即觸發 Ed25519 驗簽失敗
    assert.throws(
      () =>
        verifyAndConvertMetadataToBundleSummary({
          ...meta,
          manifestRaw: meta.manifestRaw.replace('9.0.0', '9.9.9'),
        }),
      /BUNDLE_SIGNATURE_INVALID|簽章/,
    );

    // 2. 建立靜態更新倉庫結構
    const repoDir = path.join(tmpDir, 'releases');
    const repoIndex = buildStaticReleaseRepository({
      sourceBundles: [sdpkgPath],
      repoOutDir: repoDir,
    });
    assert.equal(repoIndex.latestVersion, '9.0.0');
    assert.equal(repoIndex.releases.length, 1);
    assert.equal(repoIndex.releases[0].isLatest, true);

    // 3. 驗證 session 預設遠端主機為 34.80.212.207，且 /api/startup/scan 能自動掃描系統與倉庫並算出 systemDiff
    const srv = await startInstallerUiServer({
      port: 0,
      staticUiDir: tmpDir,
      autoOpenBrowser: false,
      installRoot: tmpDir,
      requireLogin: false,
    });

    try {
      const sessRes = await fetch(`http://127.0.0.1:${srv.port}/api/session`, {
        headers: { 'X-Installer-Key': srv.accessKey },
      });
      const sessBody = (await sessRes.json()) as {
        session: {
          remoteHost: string;
          remotePort: number;
          sourceMode: string;
          selectedVersion: string | null;
          bundleSummary: { manifest: { appVersion: string } } | null;
        };
      };
      assert.equal(sessBody.session.remoteHost, '34.80.212.207');
      assert.equal(sessBody.session.remotePort, 9443);
      assert.equal(sessBody.session.sourceMode, 'repo');
      assert.equal(sessBody.session.selectedVersion, '9.0.0');
      assert.equal(sessBody.session.bundleSummary?.manifest.appVersion, '9.0.0');

      // 即使切換為 remote 模式且未連上 9443，/api/repo/refresh 仍能獨立更新倉庫版次清單
      await fetch(`http://127.0.0.1:${srv.port}/api/target/mode`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Installer-Key': srv.accessKey,
        },
        body: JSON.stringify({ mode: 'remote' }),
      });

      const refreshRes = await fetch(`http://127.0.0.1:${srv.port}/api/repo/refresh`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Installer-Key': srv.accessKey,
        },
        body: JSON.stringify({ repoUrl: 'http://127.0.0.1:1/unreachable-releases' }),
      });
      assert.equal(refreshRes.status, 200);
      const refreshLines = (await refreshRes.text())
        .split('\n')
        .map((l) => l.trim())
        .filter(Boolean)
        .map((l) => JSON.parse(l) as Record<string, unknown>);
      const finalRefresh = refreshLines[refreshLines.length - 1];
      assert.equal(finalRefresh.type, 'result');
      const refreshData = finalRefresh.data as {
        selectedVersion: string;
        repoIndex: { releases: Array<{ appVersion: string }> };
      };
      assert.equal(refreshData.selectedVersion, '9.0.0');
      assert.ok(refreshData.repoIndex.releases.length >= 1);

      const scanRes = await fetch(`http://127.0.0.1:${srv.port}/api/startup/scan`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Installer-Key': srv.accessKey,
        },
        body: JSON.stringify({ mode: 'local' }),
      });
      assert.equal(scanRes.status, 200);
      const scanLines = (await scanRes.text())
        .split('\n')
        .map((l) => l.trim())
        .filter(Boolean)
        .map((l) => JSON.parse(l) as Record<string, unknown>);
      const finalScan = scanLines[scanLines.length - 1];
      assert.equal(finalScan.type, 'result');
      const scanData = finalScan.data as {
        targetState: { installed: boolean };
        selectedVersion: string;
        systemDiff: { nextVersion: string };
      };
      assert.equal(scanData.targetState.installed, false);
      assert.equal(scanData.selectedVersion, '9.0.0');
      assert.equal(scanData.systemDiff.nextVersion, '9.0.0');
    } finally {
      await srv.close();
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
