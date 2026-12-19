import * as crypto from 'node:crypto';
import * as fs from 'node:fs';
import * as https from 'node:https';
import * as os from 'node:os';
import * as path from 'node:path';
import * as tls from 'node:tls';
import { KnownHostsStore } from '../server/agent-tls';
import { BundleReader } from './bundle';
import type {
  ApplyResult,
  DataDiff,
  ProgressEvent,
  SchemaDiff,
  Selection,
  Target,
  TargetHello,
  TargetState,
  UpdateResult,
} from './types';

export const DEFAULT_UPLOAD_CHUNK_BYTES = 8 * 1024 * 1024; // 8 MiB (§4.1)

export class RemoteTlsError extends Error {
  constructor(
    public readonly code: 'TOFU_TRUST_REQUIRED' | 'CERT_FINGERPRINT_MISMATCH',
    message: string,
    public readonly fingerprint256: string,
    public readonly expectedFingerprint256?: string,
  ) {
    super(message);
    this.name = 'RemoteTlsError';
  }
}

export class RemoteHttpError extends Error {
  constructor(
    public readonly statusCode: number,
    public readonly code: string,
    message: string,
    public readonly extra?: Record<string, unknown>,
  ) {
    super(message);
    this.name = 'RemoteHttpError';
  }
}

export interface RemoteTargetOptions {
  host: string;
  port: number;
  token: string;
  knownHosts?: KnownHostsStore;
  chunkBytes?: number;
  maxReconnectWaitMs?: number;
}

export function probeRemoteTlsFingerprint(
  host: string,
  port: number,
  timeoutMs = 8000,
): Promise<{ fingerprint256: string; subjectCn: string }> {
  return new Promise((resolve, reject) => {
    const socket = tls.connect(
      {
        host,
        port,
        rejectUnauthorized: false,
        servername: netIsIp(host) ? undefined : host,
      },
      () => {
        try {
          const cert = socket.getPeerX509Certificate();
          if (!cert) {
            socket.destroy();
            reject(new Error(`無法讀取 ${host}:${port} 的伺服器憑證`));
            return;
          }
          const fp = cert.fingerprint256;
          const cnMatch = cert.subject.match(/CN=([^\n,]+)/);
          const subjectCn = cnMatch ? cnMatch[1].trim() : host;
          socket.end();
          resolve({ fingerprint256: fp, subjectCn });
        } catch (err) {
          socket.destroy();
          reject(err);
        }
      },
    );
    socket.setTimeout(timeoutMs, () => {
      socket.destroy();
      reject(new Error(`連線逾時：連不上 ${host}:${port}`));
    });
    socket.on('error', (err) => {
      reject(new Error(`連不上 ${host}:${port}（${err.message}）`));
    });
  });
}

function netIsIp(host: string): boolean {
  return /^\d+\.\d+\.\d+\.\d+$/.test(host) || host.includes(':');
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export class RemoteTarget implements Target {
  public readonly host: string;
  public readonly port: number;
  private readonly token: string;
  private readonly knownHosts: KnownHostsStore;
  private readonly chunkBytes: number;
  private readonly maxReconnectWaitMs: number;

  constructor(opts: RemoteTargetOptions) {
    this.host = opts.host.trim();
    this.port = opts.port;
    this.token = opts.token.trim();
    this.knownHosts = opts.knownHosts ?? new KnownHostsStore();
    this.chunkBytes = opts.chunkBytes ?? DEFAULT_UPLOAD_CHUNK_BYTES;
    this.maxReconnectWaitMs = opts.maxReconnectWaitMs ?? 120_000;
  }

  private verifyPinnedCertOrThrow(peerCert: crypto.X509Certificate | undefined): void {
    if (!peerCert) {
      throw new Error(`無法取得 ${this.host}:${this.port} 之 TLS 憑證`);
    }
    const actualFp = peerCert.fingerprint256;
    const check = this.knownHosts.check(this.host, this.port, actualFp);
    if (check.status === 'unknown') {
      throw new RemoteTlsError(
        'TOFU_TRUST_REQUIRED',
        '首次連線需確認信任遠端主機憑證指紋',
        actualFp,
      );
    }
    if (check.status === 'mismatch') {
      throw new RemoteTlsError(
        'CERT_FINGERPRINT_MISMATCH',
        '憑證指紋不符，拒絕連線',
        actualFp,
        check.expected,
      );
    }
  }

  private requestRaw(args: {
    method: string;
    path: string;
    headers?: Record<string, string>;
    body?: Buffer | string;
    timeoutMs?: number;
  }): Promise<{ statusCode: number; headers: Record<string, string | string[] | undefined>; body: Buffer }> {
    return new Promise((resolve, reject) => {
      let settled = false;
      const fail = (err: Error) => {
        if (settled) return;
        settled = true;
        reject(err);
      };

      const bodyBuf =
        args.body === undefined
          ? undefined
          : Buffer.isBuffer(args.body)
            ? args.body
            : Buffer.from(args.body, 'utf8');

      const req = https.request(
        {
          host: this.host,
          port: this.port,
          method: args.method,
          path: args.path,
          rejectUnauthorized: false,
          agent: false,
          headers: {
            ...(this.token ? { Authorization: `Bearer ${this.token}` } : {}),
            ...(bodyBuf ? { 'Content-Length': String(bodyBuf.length) } : {}),
            ...args.headers,
          },
        },
        (res) => {
          const chunks: Buffer[] = [];
          res.on('data', (c: Buffer) => chunks.push(c));
          res.on('end', () => {
            if (settled) return;
            settled = true;
            resolve({
              statusCode: res.statusCode ?? 0,
              headers: res.headers,
              body: Buffer.concat(chunks),
            });
          });
          res.on('error', fail);
        },
      );

      req.on('socket', (socket: tls.TLSSocket) => {
        socket.on('secureConnect', () => {
          try {
            this.verifyPinnedCertOrThrow(socket.getPeerX509Certificate());
          } catch (tlsErr) {
            req.destroy(tlsErr as Error);
          }
        });
      });

      req.setTimeout(args.timeoutMs ?? 30_000, () => {
        req.destroy(new Error(`連線 ${this.host}:${this.port} 逾時`));
      });

      req.on('error', (err) => {
        if (err instanceof RemoteTlsError) {
          fail(err);
          return;
        }
        fail(new Error(`連不上 ${this.host}:${this.port}（${err.message}）`));
      });

      if (bodyBuf && bodyBuf.length > 0) {
        req.write(bodyBuf);
      }
      req.end();
    });
  }

  private async requestJson<T>(args: {
    method: string;
    path: string;
    body?: unknown;
    headers?: Record<string, string>;
    timeoutMs?: number;
  }): Promise<T> {
    const payload = args.body !== undefined ? JSON.stringify(args.body) : undefined;
    const res = await this.requestRaw({
      method: args.method,
      path: args.path,
      body: payload,
      timeoutMs: args.timeoutMs,
      headers: {
        ...(payload !== undefined ? { 'Content-Type': 'application/json' } : {}),
        ...args.headers,
      },
    });

    const text = res.body.toString('utf8');
    let parsed: Record<string, unknown> = {};
    try {
      parsed = text ? (JSON.parse(text) as Record<string, unknown>) : {};
    } catch {
      // ignore non-json
    }

    if (res.statusCode < 200 || res.statusCode >= 300) {
      throw new RemoteHttpError(
        res.statusCode,
        String(parsed.code ?? `HTTP_${res.statusCode}`),
        String(parsed.message ?? (`HTTP ${res.statusCode}`)),
        parsed,
      );
    }
    return parsed as T;
  }

  private streamNdjsonOnce<T>(args: {
    method: string;
    path: string;
    body?: unknown;
    onEvent: (e: ProgressEvent) => void;
    onJobId?: (jobId: string) => void;
  }): Promise<T> {
    return new Promise((resolve, reject) => {
      let settled = false;
      const fail = (err: Error) => {
        if (settled) return;
        settled = true;
        reject(err);
      };

      const payload = args.body !== undefined ? Buffer.from(JSON.stringify(args.body), 'utf8') : undefined;

      const req = https.request(
        {
          host: this.host,
          port: this.port,
          method: args.method,
          path: args.path,
          rejectUnauthorized: false,
          agent: false,
          headers: {
            Authorization: `Bearer ${this.token}`,
            ...(payload
              ? { 'Content-Type': 'application/json', 'Content-Length': String(payload.length) }
              : {}),
          },
        },
        (res) => {
          const status = res.statusCode ?? 0;
          const jobIdHeader = res.headers['x-job-id'];
          if (typeof jobIdHeader === 'string' && jobIdHeader) {
            args.onJobId?.(jobIdHeader);
          }

          if (status < 200 || status >= 300) {
            const errChunks: Buffer[] = [];
            res.on('data', (c: Buffer) => errChunks.push(c));
            res.on('end', () => {
              const raw = Buffer.concat(errChunks).toString('utf8');
              let j: Record<string, unknown> = {};
              try {
                j = JSON.parse(raw) as Record<string, unknown>;
              } catch {
                // ignore
              }
              fail(
                new RemoteHttpError(
                  status,
                  String(j.code ?? `HTTP_${status}`),
                  String(j.message ?? `HTTP ${status}`),
                  j,
                ),
              );
            });
            return;
          }

          let buffer = '';
          let gotResult = false;
          let resultVal: T | undefined;

          const processLine = (line: string) => {
            const trimmed = line.trim();
            if (!trimmed) return;
            const msg = JSON.parse(trimmed) as Record<string, unknown>;
            if (msg.type === 'progress') {
              args.onEvent(msg as unknown as ProgressEvent);
            } else if (msg.type === 'result') {
              gotResult = true;
              resultVal = msg.data as T;
            } else if (msg.type === 'error') {
              fail(
                new RemoteHttpError(
                  400,
                  String(msg.code ?? 'REMOTE_JOB_ERROR'),
                  String(msg.message ?? '遠端執行失敗'),
                  (msg.extra as Record<string, unknown> | undefined) ?? msg,
                ),
              );
            }
          };

          res.setEncoding('utf8');
          res.on('data', (chunk: string) => {
            buffer += chunk;
            let nl = buffer.indexOf('\n');
            while (nl >= 0) {
              const line = buffer.slice(0, nl);
              buffer = buffer.slice(nl + 1);
              try {
                processLine(line);
              } catch (e) {
                fail(e as Error);
                return;
              }
              nl = buffer.indexOf('\n');
            }
          });
          res.on('end', () => {
            if (settled) return;
            if (buffer.trim()) {
              try {
                processLine(buffer);
              } catch (e) {
                fail(e as Error);
                return;
              }
            }
            if (settled) return;
            if (gotResult) {
              settled = true;
              resolve(resultVal as T);
            } else {
              fail(new Error('STREAM_DISCONNECTED'));
            }
          });
          res.on('error', () => fail(new Error('STREAM_DISCONNECTED')));
          res.on('close', () => {
            if (!settled && !gotResult) {
              fail(new Error('STREAM_DISCONNECTED'));
            }
          });
        },
      );

      req.on('socket', (socket: tls.TLSSocket) => {
        socket.on('secureConnect', () => {
          try {
            this.verifyPinnedCertOrThrow(socket.getPeerX509Certificate());
          } catch (tlsErr) {
            req.destroy(tlsErr as Error);
          }
        });
      });

      // NDJSON 串流至少每 10 秒一行；若 30 秒完全沒資料視為網路斷線進入重連流程
      req.setTimeout(30_000, () => {
        req.destroy(new Error('STREAM_DISCONNECTED'));
      });

      req.on('error', (err) => {
        if (err instanceof RemoteTlsError || err instanceof RemoteHttpError) {
          fail(err);
          return;
        }
        fail(new Error('STREAM_DISCONNECTED'));
      });

      if (payload) req.write(payload);
      req.end();
    });
  }

  /**
   * 執行遠端長時間串流工作，若中途網路斷線則自動透過 GET /v1/jobs/current 接回進度 (§4.2 & 驗收 6)
   */
  private async streamWithJobReconnect<T>(args: {
    path: string;
    body?: unknown;
    onEvent: (e: ProgressEvent) => void;
    mirrorLogPrefix?: string;
  }): Promise<T> {
    let trackedJobId: string | null = null;
    try {
      const data = await this.streamNdjsonOnce<T>({
        method: 'POST',
        path: args.path,
        body: args.body,
        onEvent: args.onEvent,
        onJobId: (id) => {
          trackedJobId = id;
        },
      });
      if (args.mirrorLogPrefix && trackedJobId) {
        await this.mirrorRemoteLogToOperatorHome(trackedJobId, args.mirrorLogPrefix).catch(() => {});
      }
      return data;
    } catch (err) {
      if (err instanceof RemoteTlsError || err instanceof RemoteHttpError) {
        if (args.mirrorLogPrefix && trackedJobId) {
          await this.mirrorRemoteLogToOperatorHome(trackedJobId, args.mirrorLogPrefix).catch(() => {});
        }
        throw err;
      }

      // 網路斷線：輪詢 GET /v1/jobs/current 接回進度與結果（每次成功連上即重置離線逾時計時）
      let deadline = Date.now() + this.maxReconnectWaitMs;
      let lastSeenEventCount = 0;

      while (Date.now() < deadline) {
        await sleep(1500);
        try {
          const state = await this.requestJson<{
            job: { id: string; status: string } | null;
            lastEvents: Array<Record<string, unknown>>;
          }>({
            method: 'GET',
            path: '/v1/jobs/current',
            timeoutMs: 8000,
          });
          deadline = Date.now() + this.maxReconnectWaitMs;

          if (!state.job) break;
          if (trackedJobId && state.job.id !== trackedJobId) break;
          trackedJobId = state.job.id;

          const events = state.lastEvents ?? [];
          for (let i = lastSeenEventCount; i < events.length; i += 1) {
            const ev = events[i];
            if (ev.type === 'progress') {
              args.onEvent(ev as unknown as ProgressEvent);
            }
          }
          lastSeenEventCount = events.length;

          if (state.job.status === 'completed') {
            const resEv = [...events].reverse().find((e) => e.type === 'result');
            if (args.mirrorLogPrefix && trackedJobId) {
              await this.mirrorRemoteLogToOperatorHome(trackedJobId, args.mirrorLogPrefix).catch(() => {});
            }
            if (resEv) return resEv.data as T;
          } else if (state.job.status === 'failed' || state.job.status === 'cancelled') {
            const errEv = [...events].reverse().find((e) => e.type === 'error');
            if (args.mirrorLogPrefix && trackedJobId) {
              await this.mirrorRemoteLogToOperatorHome(trackedJobId, args.mirrorLogPrefix).catch(() => {});
            }
            throw new RemoteHttpError(
              400,
              String(errEv?.code ?? 'REMOTE_JOB_FAILED'),
              String(errEv?.message ?? '遠端工作失敗'),
              (errEv?.extra as Record<string, unknown> | undefined) ?? errEv,
            );
          }
        } catch (pollErr) {
          if (pollErr instanceof RemoteTlsError || pollErr instanceof RemoteHttpError) {
            throw pollErr;
          }
          // 網路尚未恢復，繼續等待重連
        }
      }
      throw new Error(`與 ${this.host}:${this.port} 連線中斷且逾時未恢復`);
    }
  }

  async mirrorRemoteLogToOperatorHome(jobId: string, prefix = 'remote'): Promise<string | null> {
    const res = await this.requestRaw({
      method: 'GET',
      path: `/v1/logs/${encodeURIComponent(jobId)}`,
      timeoutMs: 15_000,
    });
    if (res.statusCode !== 200) return null;
    const logsDir = path.join(os.homedir(), '.syncdrive', 'logs');
    fs.mkdirSync(logsDir, { recursive: true });
    const outPath = path.join(logsDir, `${prefix}-${this.host.replace(/[^A-Za-z0-9.-]/g, '_')}-${jobId}.log`);
    fs.writeFileSync(outPath, res.body);
    return outPath;
  }

  async fetchRemoteLogText(jobId = 'latest'): Promise<string> {
    const res = await this.requestRaw({
      method: 'GET',
      path: `/v1/logs/${encodeURIComponent(jobId)}`,
      timeoutMs: 15_000,
    });
    return res.statusCode === 200 ? res.body.toString('utf8') : '# 無法讀取遠端紀錄\n';
  }

  async hello(): Promise<TargetHello> {
    return this.requestJson<TargetHello>({
      method: 'GET',
      path: '/v1/hello',
      timeoutMs: 10_000,
    });
  }

  async analyze(onEvent: (e: ProgressEvent) => void): Promise<TargetState> {
    onEvent({
      type: 'progress',
      stage: 'connect',
      label: '連線',
      detail: `${this.host}:${this.port}`,
    });
    const hello = await this.hello();
    if (hello.busy && hello.busy.active) {
      throw new RemoteHttpError(
        409,
        'AGENT_BUSY',
        `另一個更新正在進行（來源：${hello.busy.source ?? '未知'}，開始於：${hello.busy.startedAt ?? ''}）`,
        { busy: hello.busy },
      );
    }
    return this.streamWithJobReconnect<TargetState>({
      path: '/v1/analyze',
      onEvent,
    });
  }

  /**
   * 8 MB 分段上傳 + SHA-256 校驗 + 斷網自動續傳 + 遠端簽章與全檔雜湊驗證 (§4.1 & §5.3 & 驗收 6)
   */
  async uploadBundle(
    bundlePath: string,
    bundleId: string,
    onEvent: (e: ProgressEvent) => void,
    abortSignal?: { aborted: boolean },
  ): Promise<void> {
    const summary = BundleReader.open(bundlePath).verifyAndAnalyze();
    // §4 第 166 行：協定版本檢查，若遠端 agent 比更新包的 minAgentProtocol 舊則先自動更新 agent
    const hello = await this.hello();
    if (hello.protocol < summary.manifest.minAgentProtocol) {
      await this.upgradeRemoteAgentBinary(bundlePath, bundleId, onEvent);
    }

    const st = fs.statSync(bundlePath);
    const totalBytes = st.size;

    const queryReceivedOffset = async (): Promise<{ bytes: number; verified: boolean }> => {
      const status = await this.requestJson<{
        received: Array<{ path: string; bytes: number }>;
        verified?: boolean;
      }>({
        method: 'GET',
        path: `/v1/bundles/${encodeURIComponent(bundleId)}`,
        timeoutMs: 10_000,
      });
      const entry = status.received.find((r) => r.path === 'bundle.sdpkg');
      return { bytes: entry?.bytes ?? 0, verified: Boolean(status.verified) };
    };

    const initial = await queryReceivedOffset();
    if (initial.verified && initial.bytes === totalBytes) {
      onEvent({
        type: 'progress',
        stage: 'upload',
        label: '上傳完成',
        done: totalBytes,
        total: totalBytes,
      });
      return;
    }

    let offset = initial.bytes > totalBytes ? 0 : initial.bytes;
    const fd = fs.openSync(bundlePath, 'r');
    const buf = Buffer.allocUnsafe(this.chunkBytes);

    try {
      while (offset < totalBytes) {
        if (abortSignal?.aborted) {
          throw new Error('UPLOAD_ABORTED');
        }
        const toRead = Math.min(this.chunkBytes, totalBytes - offset);
        const n = fs.readSync(fd, buf, 0, toRead, offset);
        if (n <= 0) throw new Error('讀取本地更新包提前結束');
        const chunk = buf.subarray(0, n);
        const chunkSha = crypto.createHash('sha256').update(chunk).digest('hex');
        const endInclusive = offset + n - 1;

        try {
          const putRes = await this.requestRaw({
            method: 'PUT',
            path: `/v1/bundles/${encodeURIComponent(bundleId)}/files/bundle.sdpkg`,
            headers: {
              'Content-Type': 'application/octet-stream',
              'Content-Range': `bytes ${offset}-${endInclusive}/${totalBytes}`,
              'X-Chunk-Sha256': chunkSha,
            },
            body: chunk,
            timeoutMs: 60_000,
          });

          if (putRes.statusCode < 200 || putRes.statusCode >= 300) {
            let errObj: Record<string, unknown> = {};
            try {
              errObj = JSON.parse(putRes.body.toString('utf8')) as Record<string, unknown>;
            } catch {}
            throw new RemoteHttpError(
              putRes.statusCode,
              String(errObj.code ?? `HTTP_${putRes.statusCode}`),
              String(errObj.message ?? `上傳失敗 HTTP ${putRes.statusCode}`),
            );
          }

          offset += n;
          onEvent({
            type: 'progress',
            stage: 'upload',
            label: '上傳更新包',
            done: offset,
            total: totalBytes,
          });
        } catch (chunkErr) {
          if (chunkErr instanceof RemoteTlsError) throw chunkErr;
          if (chunkErr instanceof RemoteHttpError && chunkErr.statusCode === 401) throw chunkErr;
          if (chunkErr instanceof RemoteHttpError && chunkErr.statusCode === 429) throw chunkErr;

          // 網路中斷：等待恢復並查詢遠端已收到的位元組位置以續傳
          const retryDeadline = Date.now() + this.maxReconnectWaitMs;
          let recovered = false;
          while (Date.now() < retryDeadline) {
            if (abortSignal?.aborted) throw new Error('UPLOAD_ABORTED');
            onEvent({
              type: 'progress',
              stage: 'upload_retry',
              label: '等待連線恢復續傳',
              done: offset,
              total: totalBytes,
            });
            await sleep(1500);
            try {
              const remoteState = await queryReceivedOffset();
              offset = remoteState.bytes > totalBytes ? 0 : remoteState.bytes;
              recovered = true;
              break;
            } catch (probeErr) {
              if (probeErr instanceof RemoteTlsError) throw probeErr;
            }
          }
          if (!recovered) {
            throw chunkErr;
          }
        }
      }
    } finally {
      fs.closeSync(fd);
    }

    // 遠端驗簽章與每個檔案的雜湊 (§4.1 POST /v1/bundles/{id}/verify)
    await this.streamWithJobReconnect<{ ok: boolean }>({
      path: `/v1/bundles/${encodeURIComponent(bundleId)}/verify`,
      onEvent,
    });
  }

  private async upgradeRemoteAgentBinary(
    bundlePath: string,
    bundleId: string,
    onEvent: (e: ProgressEvent) => void,
  ): Promise<void> {
    const reader = BundleReader.open(bundlePath);
    if (!reader.tar.has('bin/syncdrive-installer-linux-x64')) return;
    onEvent({
      type: 'progress',
      stage: 'agent_upgrade',
      label: '升級遠端代理程式',
    });
    const binBuf = reader.tar.readBuffer('bin/syncdrive-installer-linux-x64', 256 * 1024 * 1024);
    const sha = crypto.createHash('sha256').update(binBuf).digest('hex');
    await this.requestRaw({
      method: 'PUT',
      path: `/v1/bundles/${encodeURIComponent(bundleId)}/files/syncdrive-installer-linux-x64`,
      headers: {
        'Content-Type': 'application/octet-stream',
        'Content-Range': `bytes 0-${binBuf.length - 1}/${binBuf.length}`,
        'X-Chunk-Sha256': sha,
      },
      body: binBuf,
      timeoutMs: 60_000,
    });
    await this.requestJson({
      method: 'POST',
      path: '/v1/self-update',
      body: { bundleId },
    });
  }

  async update(
    bundleId: string,
    onEvent: (e: ProgressEvent) => void,
    confirmText?: string,
  ): Promise<UpdateResult> {
    return this.streamWithJobReconnect<UpdateResult>({
      path: '/v1/update',
      body: { bundleId, confirmText },
      onEvent,
      mirrorLogPrefix: 'remote-update',
    });
  }

  async compareSchema(bundleId: string, onEvent: (e: ProgressEvent) => void): Promise<SchemaDiff> {
    return this.streamWithJobReconnect<SchemaDiff>({
      path: '/v1/schema/compare',
      body: { bundleId },
      onEvent,
    });
  }

  async reapplyMigrations(
    bundleId: string,
    onEvent: (e: ProgressEvent) => void,
  ): Promise<SchemaDiff> {
    return this.streamWithJobReconnect<SchemaDiff>({
      path: '/v1/schema/reapply',
      body: { bundleId },
      onEvent,
      mirrorLogPrefix: 'remote-reapply',
    });
  }

  async diffData(bundleId: string, onEvent: (e: ProgressEvent) => void): Promise<DataDiff> {
    return this.streamWithJobReconnect<DataDiff>({
      path: '/v1/data/diff',
      body: { bundleId },
      onEvent,
    });
  }

  async applyData(
    bundleId: string,
    selection: Selection,
    onEvent: (e: ProgressEvent) => void,
  ): Promise<ApplyResult> {
    return this.streamWithJobReconnect<ApplyResult>({
      path: '/v1/data/apply',
      body: { bundleId, selection },
      onEvent,
      mirrorLogPrefix: 'remote-sync',
    });
  }
}
