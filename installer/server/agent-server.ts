import * as crypto from 'node:crypto';
import * as fs from 'node:fs';
import * as http from 'node:http';
import * as https from 'node:https';
import * as net from 'node:net';
import * as os from 'node:os';
import * as path from 'node:path';
import { generateRandomToken, readEnvMap } from '../core/env-file';
import { INSTALLER_AGENT_VERSION, INSTALLER_PROTOCOL_VERSION } from '../core/local-target';
import { discoverLocalReleaseCatalog, latestUpdaterHashes } from '../core/release-repo';
import { parseProbePorts, probePorts, PROBE_MAX_PORTS } from '../core/port-probe';
import { analyzeLocalSystem } from '../core/target-analyzer';
import type { Selection } from '../core/types';
import { ensureAgentTlsCert, type TlsMaterial } from './agent-tls';
import { JobRunner } from './job-runner';
import { startInstallerUiServer } from './ui-server';

export interface StartAgentServerOptions {
  port?: number;
  bindHost?: string;
  installRoot?: string;
  tlsDir?: string;
  token?: string;
  allowCidrs?: string;
  maxAuthFailures?: number;
  lockoutDurationMs?: number;
  heartbeatMs?: number;
  /** 同時提供主系統「系統資料更新」頁用的更新器畫面（/v1/ui/）；只有正式代理服務開 */
  embeddedUi?: boolean;
}

/**
 * 主系統內嵌的更新器只開放系統更新、模擬器（測試）安裝與更新、系統檢查。
 * 刪除系統、清除資料庫、移除模擬器、帳密、檔案瀏覽與遠端主機都不經主系統。
 */
const EMBEDDED_UI_API =
  /^\/api\/(session|host\/info|jobs\/current(\/stream)?|jobs\/cancel|logs\/[^/]+|startup\/scan|repo\/(refresh|select)|target\/analyze|update\/start|schema\/(compare|reapply)|data\/(diff|apply)|simulator\/(status|preflight|install|update)|online\/(check|last))$/;

function proxyToEmbeddedUi(
  req: http.IncomingMessage,
  res: http.ServerResponse,
  target: { port: number; accessKey: string },
  pathWithQuery: string,
): void {
  const headers = { ...req.headers, host: `127.0.0.1:${target.port}`, 'x-installer-key': target.accessKey };
  delete headers.authorization;
  delete headers.cookie;
  const upstream = http.request(
    { host: '127.0.0.1', port: target.port, path: pathWithQuery, method: req.method, headers },
    (up) => {
      res.writeHead(up.statusCode ?? 502, up.headers);
      up.pipe(res);
    },
  );
  upstream.on('error', (err) => {
    if (!res.headersSent) sendJson(res, 502, { code: 'EMBEDDED_UI_DOWN', message: err.message });
    else res.destroy();
  });
  // 瀏覽器斷線只關掉這條轉送；背景工作照常在更新器裡跑
  res.on('close', () => upstream.destroy());
  req.pipe(upstream);
}

function timingSafeEqualStr(a: string, b: string): boolean {
  const ba = Buffer.from(a, 'utf8');
  const bb = Buffer.from(b, 'utf8');
  if (ba.length !== bb.length) return false;
  return crypto.timingSafeEqual(ba, bb);
}

function normalizeClientIp(raw: string | undefined): string {
  if (!raw) return 'unknown';
  return raw.replace(/^::ffff:/i, '');
}

function ipv4ToInt(ip: string): number | null {
  const parts = ip.split('.');
  if (parts.length !== 4) return null;
  let acc = 0;
  for (const p of parts) {
    const n = Number(p);
    if (!Number.isInteger(n) || n < 0 || n > 255) return null;
    acc = ((acc << 8) | n) >>> 0;
  }
  return acc;
}

export function isIpAllowedByCidrList(clientIp: string, allowSpec: string): boolean {
  const entries = allowSpec
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  if (entries.length === 0) return true;

  const ip = normalizeClientIp(clientIp);
  if (ip === '::1') {
    if (entries.includes('127.0.0.1') || entries.includes('::1') || entries.includes('127.0.0.0/8')) {
      return true;
    }
  }

  const clientInt = ipv4ToInt(ip);
  for (const rule of entries) {
    if (rule === ip) return true;
    if (rule.includes('/') && clientInt !== null) {
      const [base, prefixStr] = rule.split('/');
      const baseInt = ipv4ToInt(base);
      const prefix = Number(prefixStr);
      if (baseInt !== null && Number.isInteger(prefix) && prefix >= 0 && prefix <= 32) {
        const mask = prefix === 0 ? 0 : (~0 << (32 - prefix)) >>> 0;
        if ((clientInt & mask) === (baseInt & mask)) {
          return true;
        }
      }
    }
  }
  return false;
}

function sendJson(res: http.ServerResponse, statusCode: number, body: unknown): void {
  const buf = Buffer.from(JSON.stringify(body), 'utf8');
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'Content-Length': buf.length,
  });
  res.end(buf);
}

async function readBufferBody(req: http.IncomingMessage, maxBytes: number): Promise<Buffer> {
  const chunks: Buffer[] = [];
  let total = 0;
  for await (const chunk of req) {
    const b = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    total += b.length;
    if (total > maxBytes) {
      throw new Error(`上傳分段超過上限 (${maxBytes} bytes)`);
    }
    chunks.push(b);
  }
  return Buffer.concat(chunks);
}

async function readJsonBody(req: http.IncomingMessage): Promise<Record<string, unknown>> {
  const buf = await readBufferBody(req, 4 * 1024 * 1024);
  const txt = buf.toString('utf8').trim();
  return txt ? (JSON.parse(txt) as Record<string, unknown>) : {};
}

function isValidBundleId(id: string): boolean {
  return /^[A-Za-z0-9_-]{2,64}$/.test(id);
}

export async function startUpdateAgentServer(opts?: StartAgentServerOptions): Promise<{
  server: https.Server;
  port: number;
  fingerprint256: string;
  token: string;
  tls: TlsMaterial;
  close: () => Promise<void>;
}> {
  const installRoot = opts?.installRoot ?? process.env.SYNCDRIVE_INSTALL_DIR ?? '/opt/syncdrive_t3';
  const envPath = path.join(installRoot, 'deploy', '.env');
  const fallbackTokenPath = path.join(installRoot, 'updater', 'agent-token');

  // 確保至少有一組 token 可供驗證
  const resolveExpectedToken = (): string => {
    if (opts?.token) return opts.token;
    if (process.env.UPDATE_AGENT_TOKEN) return process.env.UPDATE_AGENT_TOKEN;
    const envMap = readEnvMap(envPath);
    const fromEnv = envMap.get('UPDATE_AGENT_TOKEN');
    if (fromEnv) return fromEnv;
    if (fs.existsSync(fallbackTokenPath)) {
      const t = fs.readFileSync(fallbackTokenPath, 'utf8').trim();
      if (t) return t;
    }
    const generated = generateRandomToken(24);
    fs.mkdirSync(path.dirname(fallbackTokenPath), { recursive: true, mode: 0o700 });
    fs.writeFileSync(fallbackTokenPath, `${generated}\n`, { mode: 0o600 });
    try {
      fs.chmodSync(fallbackTokenPath, 0o600);
    } catch {}
    return generated;
  };

  const initialToken = resolveExpectedToken();
  const tlsMat = ensureAgentTlsCert({ installRoot, tlsDir: opts?.tlsDir });

  const maxFailures = opts?.maxAuthFailures ?? 5;
  const lockoutMs = opts?.lockoutDurationMs ?? 10 * 60 * 1000; // 10 分鐘 (§4)
  const authFailuresByIp = new Map<string, { count: number; lockedUntilMs: number }>();
  const lastProbeByIp = new Map<string, number>();

  const runner = new JobRunner({
    heartbeatMs: opts?.heartbeatMs ?? 5000,
  });

  const embeddedUi = opts?.embeddedUi
    ? await startInstallerUiServer({
        installRoot,
        port: 0,
        requireAccessKey: true,
        requireLogin: false,
        autoOpenBrowser: false,
      }).catch((err: unknown) => {
        console.error(`主系統內嵌的更新器畫面沒有啟動：${err instanceof Error ? err.message : String(err)}`);
        return null;
      })
    : null;

  const bundlesRoot = path.join(installRoot, 'updater', 'bundles');
  fs.mkdirSync(bundlesRoot, { recursive: true });

  const resolveBundlePaths = (bundleId: string) => {
    if (!isValidBundleId(bundleId)) {
      throw new Error('不合法的 bundleId');
    }
    const dir = path.join(bundlesRoot, bundleId);
    const filesDir = path.join(dir, 'files');
    const verifiedMarker = path.join(dir, '.verified.json');
    const sdpkgPath = path.join(filesDir, 'bundle.sdpkg');
    return { dir, filesDir, verifiedMarker, sdpkgPath };
  };

  const server = https.createServer(
    {
      key: tlsMat.keyPem,
      cert: tlsMat.certPem,
    },
    async (req, res) => {
      const clientIp = normalizeClientIp(req.socket.remoteAddress);

      try {
        // 1. 來源網段限制 (UPDATE_AGENT_ALLOW)
        const allowSpec =
          opts?.allowCidrs ??
          readEnvMap(envPath).get('UPDATE_AGENT_ALLOW') ??
          process.env.UPDATE_AGENT_ALLOW ??
          '';
        if (allowSpec && !isIpAllowedByCidrList(clientIp, allowSpec)) {
          sendJson(res, 403, { code: 'IP_NOT_ALLOWED', message: '來源位址未獲允許' });
          return;
        }

        // 2. 連續 5 次金鑰錯誤封鎖 10 分鐘 (§4 & 驗收 7)
        const now = Date.now();
        const failRecord = authFailuresByIp.get(clientIp);
        if (failRecord && failRecord.lockedUntilMs > now) {
          sendJson(res, 429, {
            code: 'AUTH_LOCKED',
            message: '金鑰連續錯誤 5 次，已封鎖 10 分鐘',
          });
          return;
        }

        const urlObj = new URL(req.url ?? '/', 'https://127.0.0.1');
        const pathname = urlObj.pathname;

        // ── GET /v1/probe/scan?ports=…（外部埠探測：只掃連進來的那台，不需要金鑰）──
        if (pathname === '/v1/probe/scan' && req.method === 'GET') {
          if (!net.isIPv4(clientIp)) {
            sendJson(res, 400, { code: 'PROBE_IPV4_ONLY', message: '只支援 IPv4 來源' });
            return;
          }
          const ports = parseProbePorts(urlObj.searchParams.get('ports'));
          if (!ports) {
            sendJson(res, 400, { code: 'PROBE_BAD_PORTS', message: `ports 要 1～${PROBE_MAX_PORTS} 個` });
            return;
          }
          if (now - (lastProbeByIp.get(clientIp) ?? 0) < 5000) {
            sendJson(res, 429, { code: 'PROBE_TOO_OFTEN', message: '太頻繁，5 秒後再試' });
            return;
          }
          lastProbeByIp.set(clientIp, now);
          sendJson(res, 200, await probePorts(clientIp, ports));
          return;
        }

        // 3. Bearer Token 驗證
        //    - 預留埠狀態檢查 (GET /v1/hello、POST /v1/analyze) 在未帶金鑰時免驗，供步驟二先檢查系統狀態與差異
        //    - 更新倉庫 (/v1/repo/*) 含完整系統映像與業務資料，一律要金鑰
        //    - 全新未安裝主機（尚無 deploy/.env 且未強制指定 opts.token）在部署整包時免驗舊金鑰
        //    - 已安裝主機執行更新部分、或請求明確帶有金鑰時，嚴格驗證金鑰
        const authHeader = req.headers.authorization ?? '';
        const bearerMatch = authHeader.match(/^Bearer\s+(.+)$/i);
        const providedToken = bearerMatch ? bearerMatch[1].trim() : '';
        const expectedToken = resolveExpectedToken();
        const isReadOnlyStatusCheck =
          (pathname === '/v1/hello' && req.method === 'GET') ||
          (pathname === '/v1/analyze' && req.method === 'POST');
        const isInstalledTarget = Boolean(opts?.token) || fs.existsSync(envPath);
        const isEmbeddedUi = pathname === '/v1/ui' || pathname.startsWith('/v1/ui/');
        const requiresTokenAuth =
          Boolean(providedToken) ||
          isEmbeddedUi ||
          pathname.startsWith('/v1/repo/') ||
          (!isReadOnlyStatusCheck && isInstalledTarget);

        if (requiresTokenAuth) {
          if (!providedToken || !timingSafeEqualStr(providedToken, expectedToken)) {
            const prevCount =
              failRecord && failRecord.lockedUntilMs <= now ? failRecord.count : 0;
            const nextCount = prevCount + 1;
            if (nextCount >= maxFailures) {
              authFailuresByIp.set(clientIp, {
                count: nextCount,
                lockedUntilMs: now + lockoutMs,
              });
              sendJson(res, 429, {
                code: 'AUTH_LOCKED',
                message: '金鑰連續錯誤 5 次，已封鎖 10 分鐘',
              });
            } else {
              authFailuresByIp.set(clientIp, { count: nextCount, lockedUntilMs: 0 });
              sendJson(res, 401, { code: 'AUTH_INVALID', message: '金鑰錯誤' });
            }
            return;
          }

          // 金鑰正確，歸零錯誤計數
          authFailuresByIp.delete(clientIp);
        }

        // ── /v1/ui/*（主系統「系統資料更新」頁，由後端帶金鑰轉進來）─────────
        if (isEmbeddedUi) {
          const sub = pathname.slice('/v1/ui'.length) || '/';
          if (!embeddedUi) {
            sendJson(res, 404, { code: 'EMBEDDED_UI_OFF', message: '這台主機的更新代理沒有提供系統資料更新畫面' });
          } else if (sub.startsWith('/api/') && !EMBEDDED_UI_API.test(sub)) {
            sendJson(res, 403, { code: 'EMBEDDED_UI_FORBIDDEN', message: '這項功能只能用獨立的安裝更新器操作' });
          } else {
            proxyToEmbeddedUi(req, res, embeddedUi, sub + urlObj.search);
          }
          return;
        }

        // ── GET /v1/hello ──────────────────────────────────────
        if (pathname === '/v1/hello' && req.method === 'GET') {
          const envExists = fs.existsSync(envPath);
          let appVersion: string | null = null;
          if (envExists) {
            const tag = readEnvMap(envPath).get('IMAGE_TAG') ?? '';
            if (/^v?\d+\.\d+\.\d+/.test(tag)) {
              appVersion = tag.replace(/^v/i, '');
            }
          }
          sendJson(res, 200, {
            agentVersion: INSTALLER_AGENT_VERSION,
            protocol: INSTALLER_PROTOCOL_VERSION,
            hostname: os.hostname(),
            installed: envExists,
            appVersion,
            busy: runner.getBusyState(),
          });
          return;
        }

        // ── GET /v1/repo/index.json（系統更新倉庫清單）────────────
        if (pathname === '/v1/repo/index.json' && req.method === 'GET') {
          const { entries } = discoverLocalReleaseCatalog(installRoot);
          const releases = entries.map((e) => ({
            ...e,
            source: 'remote-repo' as const,
            metadataUrl: `releases/${encodeURIComponent(e.appVersion)}/metadata.json`,
            bundleUrl: `releases/${encodeURIComponent(e.appVersion)}/bundle.sdpkg`,
          }));
          const latestDir = [path.join(installRoot, 'releases'), '/opt/syncdrive_t3/releases']
            .map((dir) => path.join(dir, 'latest'))
            .find((d) => fs.existsSync(d));
          sendJson(res, 200, {
            format: 1,
            repoUrl: '/v1/repo',
            updatedAt: new Date().toISOString(),
            latestVersion: releases[0]?.appVersion ?? null,
            releases,
            updaters: latestDir ? latestUpdaterHashes(latestDir) : {},
          });
          return;
        }

        const repoMetaMatch = pathname.match(/^\/v1\/repo\/releases\/([^/]+)\/metadata\.json$/);
        if (repoMetaMatch && req.method === 'GET') {
          const ver = decodeURIComponent(repoMetaMatch[1]);
          const { metadataMap } = discoverLocalReleaseCatalog(installRoot);
          const meta = metadataMap.get(ver);
          if (!meta) {
            sendJson(res, 404, { code: 'RELEASE_NOT_FOUND', message: `找不到版次 v${ver}` });
            return;
          }
          sendJson(res, 200, meta);
          return;
        }

        const repoBundleMatch = pathname.match(/^\/v1\/repo\/releases\/([^/]+)\/bundle\.sdpkg$/);
        if (repoBundleMatch && req.method === 'GET') {
          const ver = decodeURIComponent(repoBundleMatch[1]);
          const { entries } = discoverLocalReleaseCatalog(installRoot);
          const found = entries.find((e) => e.appVersion === ver);
          if (!found?.localBundlePath || !fs.existsSync(found.localBundlePath)) {
            sendJson(res, 404, { code: 'BUNDLE_NOT_FOUND', message: `找不到版次 v${ver} 更新包` });
            return;
          }
          const st = fs.statSync(found.localBundlePath);
          const rangeHeader = String(req.headers.range ?? '');
          const rangeMatch = rangeHeader.match(/^bytes=(\d+)-(\d*)$/i);
          if (rangeMatch) {
            const start = Number(rangeMatch[1]);
            const end = rangeMatch[2] ? Math.min(Number(rangeMatch[2]), st.size - 1) : st.size - 1;
            if (start >= 0 && start <= end && end < st.size) {
              res.writeHead(206, {
                'Content-Type': 'application/octet-stream',
                'Content-Range': `bytes ${start}-${end}/${st.size}`,
                'Content-Length': end - start + 1,
                'Accept-Ranges': 'bytes',
              });
              fs.createReadStream(found.localBundlePath, { start, end }).pipe(res);
              return;
            }
          }
          res.writeHead(200, {
            'Content-Type': 'application/octet-stream',
            'Content-Length': st.size,
            'Accept-Ranges': 'bytes',
          });
          fs.createReadStream(found.localBundlePath).pipe(res);
          return;
        }

        // ── GET /v1/repo/simulator/<latest.json｜安裝包>（模擬器另外發行，不跟系統版次綁）──
        const simMatch = pathname.match(/^\/v1\/repo\/simulator\/(latest\.json|syncdrive-t3-simulator-[\w.+-]+\.tar\.gz)$/);
        if (simMatch && req.method === 'GET') {
          const simPath = [path.join(installRoot, 'releases'), '/opt/syncdrive_t3/releases']
            .map((dir) => path.join(dir, 'simulator', simMatch[1]))
            .find((p) => fs.existsSync(p));
          if (!simPath) {
            sendJson(res, 404, { code: 'SIMULATOR_NOT_FOUND', message: '倉庫沒有模擬器安裝包' });
            return;
          }
          res.writeHead(200, {
            'Content-Type': simMatch[1].endsWith('.json') ? 'application/json' : 'application/gzip',
            'Content-Length': fs.statSync(simPath).size,
          });
          fs.createReadStream(simPath).pipe(res);
          return;
        }

        // ── GET /v1/repo/latest/<更新器執行檔>（啟動腳本在沒有更新器的機器上下載用）──
        const latestToolMatch = pathname.match(
          /^\/v1\/repo\/latest\/(syncdrive-installer-(?:linux-x64|macos-arm64))$/,
        );
        if (latestToolMatch && req.method === 'GET') {
          const toolPath = [path.join(installRoot, 'releases'), '/opt/syncdrive_t3/releases']
            .map((dir) => path.join(dir, 'latest', latestToolMatch[1]))
            .find((p) => fs.existsSync(p));
          if (!toolPath) {
            sendJson(res, 404, { code: 'TOOL_NOT_FOUND', message: '倉庫沒有這個平台的更新器' });
            return;
          }
          res.writeHead(200, {
            'Content-Type': 'application/octet-stream',
            'Content-Length': fs.statSync(toolPath).size,
          });
          fs.createReadStream(toolPath).pipe(res);
          return;
        }

        // ── GET /v1/jobs/current ───────────────────────────────
        if (pathname === '/v1/jobs/current' && req.method === 'GET') {
          sendJson(res, 200, runner.getCurrentJobState());
          return;
        }

        // ── GET /v1/logs/:jobId ────────────────────────────────
        if (pathname.startsWith('/v1/logs/') && req.method === 'GET') {
          const jobId = decodeURIComponent(pathname.slice('/v1/logs/'.length));
          const logPath = jobId === 'latest' ? runner.getLogPath() : runner.getLogPath(jobId);
          const text =
            logPath && fs.existsSync(logPath)
              ? fs.readFileSync(logPath, 'utf8')
              : '# 尚無執行紀錄\n';
          res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' });
          res.end(text);
          return;
        }

        // ── GET /v1/bundles/:id ────────────────────────────────
        const bundleGetMatch = pathname.match(/^\/v1\/bundles\/([^/]+)$/);
        if (bundleGetMatch && req.method === 'GET') {
          const { filesDir, verifiedMarker } = resolveBundlePaths(
            decodeURIComponent(bundleGetMatch[1]),
          );
          const received: Array<{ path: string; bytes: number }> = [];
          const walkFiles = (currDir: string, relPrefix: string) => {
            if (!fs.existsSync(currDir)) return;
            for (const ent of fs.readdirSync(currDir, { withFileTypes: true })) {
              const abs = path.join(currDir, ent.name);
              const rel = relPrefix ? `${relPrefix}/${ent.name}` : ent.name;
              if (ent.isDirectory()) walkFiles(abs, rel);
              else if (ent.isFile()) {
                received.push({ path: rel, bytes: fs.statSync(abs).size });
              }
            }
          };
          walkFiles(filesDir, '');
          sendJson(res, 200, {
            received,
            verified: fs.existsSync(verifiedMarker),
          });
          return;
        }

        // ── PUT /v1/bundles/:id/files/* ────────────────────────
        const bundlePutMatch = pathname.match(/^\/v1\/bundles\/([^/]+)\/files\/(.+)$/);
        if (bundlePutMatch && req.method === 'PUT') {
          const bundleId = decodeURIComponent(bundlePutMatch[1]);
          const relFile = decodeURIComponent(bundlePutMatch[2]);
          if (!relFile || relFile.includes('..') || relFile.startsWith('/')) {
            sendJson(res, 400, { code: 'INVALID_PATH', message: '不合法的檔案路徑' });
            return;
          }

          const rangeHeader = String(req.headers['content-range'] ?? '');
          const rangeMatch = rangeHeader.match(/^bytes\s+(\d+)-(\d+)\/(\d+)$/i);
          if (!rangeMatch) {
            sendJson(res, 400, {
              code: 'MISSING_CONTENT_RANGE',
              message: '缺少有效的 Content-Range 標頭',
            });
            return;
          }
          const start = Number(rangeMatch[1]);
          const end = Number(rangeMatch[2]);
          const total = Number(rangeMatch[3]);
          const expectedLen = end - start + 1;
          if (start < 0 || end < start || end >= total || expectedLen > 16 * 1024 * 1024) {
            sendJson(res, 400, { code: 'INVALID_RANGE', message: 'Content-Range 範圍不合法' });
            return;
          }

          const expectedSha = String(req.headers['x-chunk-sha256'] ?? '').trim().toLowerCase();
          if (!/^[0-9a-f]{64}$/.test(expectedSha)) {
            sendJson(res, 400, { code: 'MISSING_CHUNK_HASH', message: '缺少 X-Chunk-Sha256 標頭' });
            return;
          }

          const chunkBuf = await readBufferBody(req, 16 * 1024 * 1024);
          if (chunkBuf.length !== expectedLen) {
            sendJson(res, 400, {
              code: 'CHUNK_SIZE_MISMATCH',
              message: `分段長度不符（預期 ${expectedLen}，實際 ${chunkBuf.length}）`,
            });
            return;
          }

          const actualSha = crypto.createHash('sha256').update(chunkBuf).digest('hex');
          if (actualSha !== expectedSha) {
            sendJson(res, 400, { code: 'CHUNK_HASH_MISMATCH', message: '分段 SHA-256 雜湊不符' });
            return;
          }

          const { filesDir, verifiedMarker } = resolveBundlePaths(bundleId);
          const destFile = path.join(filesDir, relFile);
          fs.mkdirSync(path.dirname(destFile), { recursive: true });

          const curSize = fs.existsSync(destFile) ? fs.statSync(destFile).size : 0;
          if (start > curSize) {
            sendJson(res, 416, {
              code: 'RANGE_GAP',
              message: `不允許跳段上傳（目前 ${curSize}，收到起點 ${start}）`,
              bytes: curSize,
            });
            return;
          }

          // 移除舊的驗證標記（因檔案已更新）
          fs.rmSync(verifiedMarker, { force: true });

          const openFlags = start === 0 ? 'w' : 'r+';
          const fd = fs.openSync(destFile, openFlags, 0o600);
          try {
            fs.writeSync(fd, chunkBuf, 0, chunkBuf.length, start);
            fs.fsyncSync(fd);
          } finally {
            fs.closeSync(fd);
          }

          const updatedSize = fs.statSync(destFile).size;
          sendJson(res, 200, { bytes: updatedSize });
          return;
        }

        // ── 檢查是否已有工作執行中 (§4 第 163 行：同一時間只允許一個工作) ──
        const busy = runner.getBusyState();
        if (busy && busy.active) {
          sendJson(res, 409, {
            code: 'AGENT_BUSY',
            message: `另一個更新正在進行（來源：${busy.source ?? '未知'}，開始時間：${busy.startedAt ?? ''}）`,
            busy,
          });
          return;
        }

        // ── POST /v1/bundles/:id/verify ────────────────────────
        const bundleVerifyMatch = pathname.match(/^\/v1\/bundles\/([^/]+)\/verify$/);
        if (bundleVerifyMatch && req.method === 'POST') {
          const bundleId = decodeURIComponent(bundleVerifyMatch[1]);
          const { sdpkgPath, verifiedMarker } = resolveBundlePaths(bundleId);
          if (!fs.existsSync(sdpkgPath)) {
            sendJson(res, 404, { code: 'BUNDLE_NOT_FOUND', message: '尚未上傳更新包' });
            return;
          }
          const job = runner.startJob({
            input: {
              kind: 'verify-remote-bundle',
              installRoot,
              bundlePath: sdpkgPath,
              verifiedMarkerPath: verifiedMarker,
            },
            cancellable: true,
            initialLabel: '驗證簽章',
            source: clientIp,
          });
          runner.attachNdjsonStream(job, res);
          return;
        }

        // ── POST /v1/analyze ───────────────────────────────────
        if (pathname === '/v1/analyze' && req.method === 'POST') {
          const job = runner.startJob({
            input: { kind: 'analyze-target-only', installRoot },
            cancellable: true,
            initialLabel: '讀取系統版本',
            source: clientIp,
          });
          runner.attachNdjsonStream(job, res);
          return;
        }

        // ── POST /v1/update ────────────────────────────────────
        if (pathname === '/v1/update' && req.method === 'POST') {
          const body = await readJsonBody(req);
          const bundleId = String(body.bundleId ?? '');
          const { sdpkgPath, verifiedMarker } = resolveBundlePaths(bundleId);
          if (!fs.existsSync(sdpkgPath) || !fs.existsSync(verifiedMarker)) {
            sendJson(res, 400, {
              code: 'BUNDLE_UNVERIFIED',
              message: '更新包尚未上傳完成或尚未通過簽章驗證',
            });
            return;
          }

          const liveState = analyzeLocalSystem({ installRoot });
          if (liveState.activeVehicles.length > 0) {
            const confirmText = String(body.confirmText ?? '').trim();
            if (confirmText !== '更新' && confirmText.toUpperCase() !== 'UPDATE') {
              sendJson(res, 400, {
                code: 'ACTIVE_VEHICLES_CONFIRM_REQUIRED',
                message: '請輸入「更新」以確認繼續',
              });
              return;
            }
          }

          const job = runner.startJob({
            input: { kind: 'update', installRoot, bundlePath: sdpkgPath },
            cancellable: false,
            initialLabel: liveState.installed ? '備份' : '安裝容器引擎',
            source: clientIp,
          });
          runner.attachNdjsonStream(job, res);
          return;
        }

        // ── POST /v1/schema/compare ────────────────────────────
        if (pathname === '/v1/schema/compare' && req.method === 'POST') {
          const body = await readJsonBody(req);
          const { sdpkgPath, verifiedMarker } = resolveBundlePaths(String(body.bundleId ?? ''));
          if (!fs.existsSync(sdpkgPath) || !fs.existsSync(verifiedMarker)) {
            sendJson(res, 400, { code: 'BUNDLE_UNVERIFIED', message: '更新包尚未驗證' });
            return;
          }
          const job = runner.startJob({
            input: { kind: 'compare-schema', installRoot, bundlePath: sdpkgPath },
            cancellable: true,
            initialLabel: '讀取目前結構',
            source: clientIp,
          });
          runner.attachNdjsonStream(job, res);
          return;
        }

        // ── POST /v1/schema/reapply ────────────────────────────
        if (pathname === '/v1/schema/reapply' && req.method === 'POST') {
          const body = await readJsonBody(req);
          const { sdpkgPath, verifiedMarker } = resolveBundlePaths(String(body.bundleId ?? ''));
          if (!fs.existsSync(sdpkgPath) || !fs.existsSync(verifiedMarker)) {
            sendJson(res, 400, { code: 'BUNDLE_UNVERIFIED', message: '更新包尚未驗證' });
            return;
          }
          const job = runner.startJob({
            input: { kind: 'reapply-migrations', installRoot, bundlePath: sdpkgPath },
            cancellable: false,
            initialLabel: '重新執行 Migration',
            source: clientIp,
          });
          runner.attachNdjsonStream(job, res);
          return;
        }

        // ── POST /v1/data/diff ─────────────────────────────────
        if (pathname === '/v1/data/diff' && req.method === 'POST') {
          const body = await readJsonBody(req);
          const { sdpkgPath, verifiedMarker } = resolveBundlePaths(String(body.bundleId ?? ''));
          if (!fs.existsSync(sdpkgPath) || !fs.existsSync(verifiedMarker)) {
            sendJson(res, 400, { code: 'BUNDLE_UNVERIFIED', message: '更新包尚未驗證' });
            return;
          }
          const job = runner.startJob({
            input: { kind: 'diff-data', installRoot, bundlePath: sdpkgPath },
            cancellable: true,
            initialLabel: '讀取目標資料',
            source: clientIp,
          });
          runner.attachNdjsonStream(job, res);
          return;
        }

        // ── POST /v1/data/apply ────────────────────────────────
        if (pathname === '/v1/data/apply' && req.method === 'POST') {
          const body = await readJsonBody(req);
          const { sdpkgPath, verifiedMarker } = resolveBundlePaths(String(body.bundleId ?? ''));
          if (!fs.existsSync(sdpkgPath) || !fs.existsSync(verifiedMarker)) {
            sendJson(res, 400, { code: 'BUNDLE_UNVERIFIED', message: '更新包尚未驗證' });
            return;
          }
          const rawSelection = body.selection as { itemIds?: unknown } | undefined;
          const selection: Selection = {
            itemIds: Array.isArray(rawSelection?.itemIds)
              ? rawSelection!.itemIds.map(String)
              : [],
          };
          const job = runner.startJob({
            input: { kind: 'apply-data', installRoot, bundlePath: sdpkgPath, selection },
            cancellable: false,
            initialLabel: selection.itemIds.length > 0 ? '備份' : '完成檢查',
            source: clientIp,
          });
          runner.attachNdjsonStream(job, res);
          return;
        }

        // ── POST /v1/self-update ───────────────────────────────
        if (pathname === '/v1/self-update' && req.method === 'POST') {
          const body = await readJsonBody(req);
          const { filesDir } = resolveBundlePaths(String(body.bundleId ?? ''));
          const uploadedBin = path.join(filesDir, 'syncdrive-installer-linux-x64');
          if (!fs.existsSync(uploadedBin)) {
            sendJson(res, 404, { code: 'BINARY_NOT_FOUND', message: '找不到新代理程式執行檔' });
            return;
          }
          const targetBin = path.join(installRoot, 'updater', 'bin', 'syncdrive-installer-linux-x64');
          fs.mkdirSync(path.dirname(targetBin), { recursive: true });
          fs.copyFileSync(uploadedBin, `${targetBin}.next`);
          fs.chmodSync(`${targetBin}.next`, 0o755);
          fs.renameSync(`${targetBin}.next`, targetBin);
          sendJson(res, 200, { ok: true });
          return;
        }

        sendJson(res, 404, { code: 'NOT_FOUND', message: '找不到端點' });
      } catch (err) {
        sendJson(res, 500, {
          code: 'AGENT_ERROR',
          message: err instanceof Error ? err.message : 'Agent 內部錯誤',
        });
      }
    },
  );

  const envPort = Number(readEnvMap(envPath).get('UPDATE_AGENT_PORT') || 0);
  const requestedPort =
    opts?.port ??
    (process.env.UPDATE_AGENT_PORT ? Number(process.env.UPDATE_AGENT_PORT) : envPort || 9443);
  const bindHost = opts?.bindHost ?? '0.0.0.0';

  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(requestedPort, bindHost, () => resolve());
  });

  const addr = server.address();
  const actualPort = typeof addr === 'object' && addr ? addr.port : requestedPort;

  return {
    server,
    port: actualPort,
    fingerprint256: tlsMat.fingerprint256,
    token: initialToken,
    tls: tlsMat,
    close: async () => {
      await embeddedUi?.close();
      await new Promise<void>((resolve) => {
        server.close(() => resolve());
      });
    },
  };
}
