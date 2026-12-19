import * as assert from 'node:assert/strict';
import * as crypto from 'node:crypto';
import * as fs from 'node:fs';
import * as net from 'node:net';
import * as os from 'node:os';
import * as path from 'node:path';
import { describe, it } from 'node:test';
import { RemoteHttpError, RemoteTarget, RemoteTlsError } from '../core/remote-target';
import { signManifestBytes } from '../core/signing';
import { TarWriter } from '../core/tar-writer';
import type { BundleManifest, SchemaExpected } from '../core/types';
import { fetchRemoteReleaseCatalog, setRepoAccessToken } from '../core/release-repo';
import { isIpAllowedByCidrList, startUpdateAgentServer } from './agent-server';
import { ensureAgentTlsCert, KnownHostsStore } from './agent-tls';

function buildSignedMiniSdpkg(outPath: string, payloadBytes = 120 * 1024): void {
  const signingKeyPath = path.join(os.homedir(), '.syncdrive', 'release-signing.key');
  const privateKeyPem = fs.readFileSync(signingKeyPath, 'utf8');

  const schema: SchemaExpected = {
    tables: {},
    hypertables: {},
    extensions: [],
    migrationLedger: [],
  };
  const schemaBuf = Buffer.from(JSON.stringify(schema), 'utf8');
  const bigBuf = crypto.randomBytes(payloadBytes);

  const files = [
    {
      path: 'schema/expected.json',
      bytes: schemaBuf,
      sha256: crypto.createHash('sha256').update(schemaBuf).digest('hex'),
    },
    {
      path: 'files/media/sample.bin',
      bytes: bigBuf,
      sha256: crypto.createHash('sha256').update(bigBuf).digest('hex'),
    },
  ];

  const manifest: BundleManifest = {
    format: 1,
    appVersion: '2.8.0',
    gitSha: 'testsha',
    builtAt: '2026-12-16T08:00:00+08:00',
    arch: 'linux-x64',
    minAgentProtocol: 1,
    images: [],
    migrations: [],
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

describe('遠端 HTTPS Agent 安全機制與分段續傳 (驗收 6、7)', () => {
  it('金鑰錯誤回 401；連續錯誤 5 次封鎖來源 IP 回 429（即使第 6 次帶正確金鑰亦拒絕），以及 TOFU 憑證指紋變更拒絕連線', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-sec-test-'));
    const khPath = path.join(tmpDir, 'known_hosts.json');
    const knownHosts = new KnownHostsStore(khPath);
    const tlsDir = path.join(tmpDir, 'tls');

    let agent = await startUpdateAgentServer({
      port: 0,
      bindHost: '127.0.0.1',
      installRoot: tmpDir,
      tlsDir,
      token: 'correct-secret-token-123',
      maxAuthFailures: 5,
      lockoutDurationMs: 60_000,
    });

    try {
      // 1. 首次未信任憑證時必須拋出 TOFU_TRUST_REQUIRED
      const clientGood = new RemoteTarget({
        host: '127.0.0.1',
        port: agent.port,
        token: 'correct-secret-token-123',
        knownHosts,
      });

      await assert.rejects(
        () => clientGood.hello(),
        (err: unknown) => err instanceof RemoteTlsError && err.code === 'TOFU_TRUST_REQUIRED',
      );

      // 2. 信任指紋後連線成功
      knownHosts.trust('127.0.0.1', agent.port, agent.fingerprint256, 'test-host');
      const hello = await clientGood.hello();
      assert.equal(hello.protocol, 1);

      // 3. 連續 5 次錯誤金鑰：前 4 次 401，第 5 次起封鎖 429，且封鎖期間正確金鑰亦回 429
      const clientBad = new RemoteTarget({
        host: '127.0.0.1',
        port: agent.port,
        token: 'wrong-token',
        knownHosts,
      });
      for (let i = 1; i <= 4; i += 1) {
        await assert.rejects(
          () => clientBad.hello(),
          (err: unknown) => err instanceof RemoteHttpError && err.statusCode === 401,
        );
      }
      await assert.rejects(
        () => clientBad.hello(),
        (err: unknown) =>
          err instanceof RemoteHttpError && err.statusCode === 429 && err.code === 'AUTH_LOCKED',
      );
      await assert.rejects(
        () => clientGood.hello(),
        (err: unknown) =>
          err instanceof RemoteHttpError && err.statusCode === 429 && err.code === 'AUTH_LOCKED',
      );

      // 4. 更換遠端伺服器 TLS 憑證後重啟於同一埠：舊指紋與新憑證不符，TLS 握手階段即拒絕連線
      const savedPort = agent.port;
      await agent.close();
      ensureAgentTlsCert({ tlsDir, forceRegenerate: true });
      agent = await startUpdateAgentServer({
        port: savedPort,
        bindHost: '127.0.0.1',
        installRoot: tmpDir,
        tlsDir,
        token: 'correct-secret-token-123',
      });

      await assert.rejects(
        () => clientGood.hello(),
        (err: unknown) =>
          err instanceof RemoteTlsError && err.code === 'CERT_FINGERPRINT_MISMATCH',
      );
    } finally {
      await agent.close();
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('分段上傳中途斷網再恢復時，能從遠端已收到的位元組位置自動續傳並完成遠端驗簽', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-resume-test-'));
    const khPath = path.join(tmpDir, 'known_hosts.json');
    const knownHosts = new KnownHostsStore(khPath);
    const sdpkgPath = path.join(tmpDir, 'mini.sdpkg');
    buildSignedMiniSdpkg(sdpkgPath, 160 * 1024);

    const agent = await startUpdateAgentServer({
      port: 0,
      bindHost: '127.0.0.1',
      installRoot: tmpDir,
      token: 'resume-token-xyz',
    });

    // 建立一個可模擬拔網路線一次的 TCP 代理埠
    const activeSockets = new Set<net.Socket>();
    let dropNetwork = false;
    let droppedOnce = false;
    let totalBytesForwarded = 0;
    const proxy = net.createServer((clientSock) => {
      if (dropNetwork) {
        clientSock.destroy();
        return;
      }
      const upstream = net.connect(agent.port, '127.0.0.1');
      activeSockets.add(clientSock);
      activeSockets.add(upstream);
      clientSock.on('data', (chunk) => {
        totalBytesForwarded += chunk.length;
        // 傳送約 64 KB 後拔掉網路 1.8 秒再接回
        if (!droppedOnce && totalBytesForwarded > 70 * 1024) {
          droppedOnce = true;
          dropNetwork = true;
          for (const s of activeSockets) s.destroy();
          setTimeout(() => {
            dropNetwork = false;
          }, 1800);
          return;
        }
        upstream.write(chunk);
      });
      upstream.pipe(clientSock);
      clientSock.on('error', () => upstream.destroy());
      upstream.on('error', () => clientSock.destroy());
      clientSock.on('close', () => activeSockets.delete(clientSock));
      upstream.on('close', () => activeSockets.delete(upstream));
    });

    await new Promise<void>((resolve) => proxy.listen(0, '127.0.0.1', () => resolve()));
    const proxyPort = (proxy.address() as net.AddressInfo).port;

    try {
      knownHosts.trust('127.0.0.1', proxyPort, agent.fingerprint256, 'proxy-host');
      const client = new RemoteTarget({
        host: '127.0.0.1',
        port: proxyPort,
        token: 'resume-token-xyz',
        knownHosts,
        chunkBytes: 32 * 1024, // 32 KB 分段測試多段續傳
        maxReconnectWaitMs: 15_000,
      });

      const seenStages: string[] = [];
      await client.uploadBundle(sdpkgPath, 'testbundle01', (ev) => {
        seenStages.push(ev.stage);
      });

      assert.ok(seenStages.includes('upload_retry'), '應觸發斷網等待續傳事件');
      const verifyMarker = path.join(tmpDir, 'updater', 'bundles', 'testbundle01', '.verified.json');
      assert.equal(fs.existsSync(verifyMarker), true, '續傳完成後遠端應產生驗簽通過標記');
    } finally {
      proxy.close();
      await agent.close();
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('更新倉庫 /v1/repo 沒帶金鑰回 401（標示需要密碼）；帶正確金鑰可讀清單；憑證指紋首次記住、之後要相同', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-repo-test-'));
    const prevKh = process.env.SYNCDRIVE_KNOWN_HOSTS_PATH;
    process.env.SYNCDRIVE_KNOWN_HOSTS_PATH = path.join(tmpDir, 'known_hosts.json');
    const agent = await startUpdateAgentServer({
      port: 0,
      bindHost: '127.0.0.1',
      installRoot: tmpDir,
      tlsDir: path.join(tmpDir, 'tls'),
      token: 'repo-secret-456',
    });
    const repoUrl = `https://127.0.0.1:${agent.port}/v1/repo`;
    try {
      setRepoAccessToken('');
      assert.equal(await fetchRemoteReleaseCatalog(repoUrl), 'auth-required');

      setRepoAccessToken('repo-secret-456');
      const idx = await fetchRemoteReleaseCatalog(repoUrl);
      assert.ok(idx && idx !== 'auth-required');
      assert.equal(idx.format, 1);
      const kh = new KnownHostsStore(process.env.SYNCDRIVE_KNOWN_HOSTS_PATH);
      assert.equal(kh.check('127.0.0.1', agent.port, agent.fingerprint256).status, 'trusted');

      kh.trust('127.0.0.1', agent.port, 'AA:BB', 'other');
      // 指紋不符時拿不到清單（本機 9443 若另有代理在跑，備援網址可能回 401，所以只檢查不是清單）
      const pinned = await fetchRemoteReleaseCatalog(repoUrl);
      assert.ok(pinned === null || pinned === 'auth-required');
    } finally {
      setRepoAccessToken('');
      if (prevKh === undefined) delete process.env.SYNCDRIVE_KNOWN_HOSTS_PATH;
      else process.env.SYNCDRIVE_KNOWN_HOSTS_PATH = prevKh;
      await agent.close();
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('UPDATE_AGENT_ALLOW 網段白名單正確判斷 IPv4 與 CIDR', () => {
    assert.equal(isIpAllowedByCidrList('192.168.10.25', '192.168.10.0/24, 10.0.0.1'), true);
    assert.equal(isIpAllowedByCidrList('192.168.11.25', '192.168.10.0/24, 10.0.0.1'), false);
    assert.equal(isIpAllowedByCidrList('::ffff:10.0.0.1', '192.168.10.0/24, 10.0.0.1'), true);
  });

  it('憑證檔是空的（剛產生就斷電）時重新產生，不會讓代理起不來', () => {
    const tlsDir = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-tls-empty-'));
    fs.writeFileSync(path.join(tlsDir, 'server.key'), '');
    fs.writeFileSync(path.join(tlsDir, 'server.crt'), '');
    const mat = ensureAgentTlsCert({ tlsDir });
    assert.match(mat.certPem, /-----BEGIN CERTIFICATE-----/);
    assert.equal(ensureAgentTlsCert({ tlsDir }).fingerprint256, mat.fingerprint256);
    fs.rmSync(tlsDir, { recursive: true, force: true });
  });
});
