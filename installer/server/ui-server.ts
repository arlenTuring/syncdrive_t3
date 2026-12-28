import { spawn } from 'node:child_process';
import * as crypto from 'node:crypto';
import * as fs from 'node:fs';
import * as http from 'node:http';
import * as os from 'node:os';
import * as path from 'node:path';
import { BundleReader } from '../core/bundle';
import {
  DEFAULT_GCP_HOST,
  DEFAULT_REMOTE_PORT,
  DEFAULT_REPO_URL,
  discoverLocalReleaseCatalog,
  fetchRemoteReleaseCatalog,
  setRepoAccessToken,
  verifyAndConvertMetadataToBundleSummary,
} from '../core/release-repo';
import { resolveDockerBin } from '../core/docker-bin';
import { buildDeliveryPackage,
  CHECK_SECTION_IDS,
  readLastOnlineCheck,
  publicHostOf,
  type CheckSectionId, envOf, readInstalledCredentials, verifySharedPassword } from '../core/online-check';
import { readHostInfo } from '../core/host-info';
import { downloadUpdater, pendingUpdaterUpdate, respawnUpdater } from '../core/self-update';
import { simulatorStatus } from '../core/simulator';
import { probeRemoteTlsFingerprint, RemoteTarget } from '../core/remote-target';
import { computeSystemDiff, type SystemDiffSummary } from '../core/target-analyzer';
import type {
  ApplyResult,
  BundleSummary,
  DataDiff,
  ReleaseCatalogEntry,
  ReleaseMetadata,
  ReleaseRepoIndex,
  SchemaDiff,
  Selection,
  TargetState,
  UpdateResult,
} from '../core/types';
import { KnownHostsStore } from './agent-tls';
import { EMBEDDED_UI_FILES } from './embedded-runtime.generated';
import {
  listDirectorySdpkg,
  listFsRoots,
  locateDroppedSdpkgFile,
} from './fs-browser';
import { JobRunner } from './job-runner';
import type { RemoteConfigInput } from './job-worker';

export interface RemoteUploadStatus {
  status: 'idle' | 'uploading' | 'retrying' | 'verifying' | 'ready' | 'error';
  uploadedBytes: number;
  totalBytes: number;
  message?: string;
}

export interface InstallerSessionState {
  sourceMode: 'repo' | 'offline';
  repoUrl: string;
  repoIndex: ReleaseRepoIndex | null;
  remoteRepoReachable: boolean;
  selectedVersion: string | null;
  releaseMetadata: ReleaseMetadata | null;
  bundlePath: string | null;
  bundleSummary: BundleSummary | null;
  targetMode: 'local' | 'remote';
  remoteHost: string;
  remotePort: number;
  targetState: TargetState | null;
  systemDiff: SystemDiffSummary | null;
  updateResult: UpdateResult | null;
  schemaDiff: SchemaDiff | null;
  dataDiff: DataDiff | null;
  applyResult: ApplyResult | null;
  /** 登入後那一次開機檢查的結果；有了就不再自動檢查（重新整理也一樣） */
  bootCheck: { at: string; repoReachable: boolean; repoAuthRequired: boolean } | null;
  /** 倉庫有不同的更新器時，開機檢查完會自動換新再重新檢查 */
  updaterUpdate: { file: string; sha256: string } | null;
}

export interface StartUiServerOptions {
  port?: number;
  installRoot?: string;
  initialBundlePath?: string;
  staticUiDir?: string;
  autoOpenBrowser?: boolean;
  accessKey?: string;
  requireAccessKey?: boolean;
  heartbeatMs?: number;
  knownHostsPath?: string;
  uploadChunkBytes?: number;
  /** 進入前要先用共用密碼登入（預設要；--no-auth 開發模式與測試關掉） */
  requireLogin?: boolean;
}

const MIME_BY_EXT: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.ttf': 'font/ttf',
};

function timingSafeMatch(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!cookieHeader) return out;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    out[k] = decodeURIComponent(v);
  }
  return out;
}

/**
 * 登入密碼驗證：已安裝的主機比對 .env 的更新代理密碼；
 * 還沒安裝的主機問 GCP 更新倉庫（同一組密碼）。倉庫連不到（離線 USB 安裝）時先放行，
 * 這組密碼之後會成為這台的更新代理密碼。
 */
async function verifyLoginPassword(installRoot: string, password: string): Promise<'host' | 'repo' | 'offline' | null> {
  if (!password) return null;
  if (fs.existsSync(path.join(installRoot, 'deploy', '.env'))) {
    return verifySharedPassword(installRoot, password) ? 'host' : null;
  }
  setRepoAccessToken(password);
  try {
    const index = await fetchRemoteReleaseCatalog(DEFAULT_REPO_URL, 5000);
    if (index === 'auth-required') return null;
    return index ? 'repo' : 'offline';
  } catch {
    return 'offline';
  } finally {
    setRepoAccessToken(undefined);
  }
}

async function readJsonBody(req: http.IncomingMessage): Promise<Record<string, unknown>> {
  const chunks: Buffer[] = [];
  let total = 0;
  for await (const chunk of req) {
    const b = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    total += b.length;
    if (total > 4 * 1024 * 1024) {
      throw new Error('請求內容過大');
    }
    chunks.push(b);
  }
  const raw = Buffer.concat(chunks).toString('utf8').trim();
  if (!raw) return {};
  return JSON.parse(raw) as Record<string, unknown>;
}

function sendJson(res: http.ServerResponse, statusCode: number, body: unknown): void {
  const payload = Buffer.from(JSON.stringify(body), 'utf8');
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'Content-Length': payload.length,
  });
  res.end(payload);
}

function tryOpenBrowser(url: string): void {
  try {
    if (process.platform === 'darwin') {
      const p = spawn('open', [url], { detached: true, stdio: 'ignore' });
      p.unref();
    } else if (process.env.DISPLAY || process.env.WAYLAND_DISPLAY) {
      const sudoUser = process.env.SUDO_USER;
      if (sudoUser && process.getuid && process.getuid() === 0) {
        const p = spawn(
          'sudo',
          [
            '-u',
            sudoUser,
            'env',
            `DISPLAY=${process.env.DISPLAY ?? ':0'}`,
            `WAYLAND_DISPLAY=${process.env.WAYLAND_DISPLAY ?? ''}`,
            `XDG_RUNTIME_DIR=${process.env.XDG_RUNTIME_DIR ?? `/run/user/1000`}`,
            // 以 pkexec 提權時這兩個要帶回使用者工作階段，瀏覽器才開得起來
            `XAUTHORITY=${process.env.XAUTHORITY ?? ''}`,
            `DBUS_SESSION_BUS_ADDRESS=${process.env.DBUS_SESSION_BUS_ADDRESS ?? ''}`,
            // Ubuntu 的 Firefox 是 snap：少了 snapd 這個目錄，xdg-open 找不到瀏覽器，會改用文字編輯器開
            `XDG_DATA_DIRS=${process.env.XDG_DATA_DIRS || '/usr/local/share:/usr/share:/var/lib/snapd/desktop'}`,
            `XDG_CURRENT_DESKTOP=${process.env.XDG_CURRENT_DESKTOP ?? ''}`,
            'xdg-open',
            url,
          ],
          { detached: true, stdio: 'ignore' },
        );
        p.unref();
      } else {
        const p = spawn('xdg-open', [url], { detached: true, stdio: 'ignore' });
        p.unref();
      }
    }
  } catch {
    // 無圖形桌面環境時僅於終端機印出網址 (§2)
  }
}

function resolveDefaultUiStaticDir(): string {
  const candidates = [
    path.join(__dirname, 'ui'),
    path.resolve(__dirname, '..', 'dist', 'ui'),
    path.resolve(__dirname, '..', 'ui', 'dist'),
  ];
  for (const c of candidates) {
    if (fs.existsSync(path.join(c, 'index.html'))) {
      return c;
    }
  }
  return candidates[1];
}

export async function startInstallerUiServer(opts?: StartUiServerOptions): Promise<{
  server: http.Server;
  port: number;
  url: string;
  accessKey: string;
  close: () => Promise<void>;
}> {
  const installRoot = opts?.installRoot ?? process.env.SYNCDRIVE_INSTALL_DIR ?? '/opt/syncdrive_t3';
  const accessKey = opts?.accessKey ?? crypto.randomBytes(24).toString('hex');
  const staticUiDir = opts?.staticUiDir ?? resolveDefaultUiStaticDir();
  const knownHosts = new KnownHostsStore(opts?.knownHostsPath);
  const localSupported = process.env.INSTALLER_ALLOW_LOCAL !== '0';

  const initialBundlePath =
    opts?.initialBundlePath && fs.existsSync(path.resolve(opts.initialBundlePath))
      ? path.resolve(opts.initialBundlePath)
      : null;

  let remoteSecretToken = '';
  // 更新倉庫密碼（倉庫主機的 UPDATE_AGENT_TOKEN），只存在記憶體
  let repoSecretToken = '';
  // 帳密頁的密碼錯誤計數（介面只聽 127.0.0.1，仍然限制猜測）
  let passwordFailures = 0;
  let passwordLockedUntil = 0;
  /** 登入時輸入的共用密碼：之後帳密、模擬器、刪除、更新倉庫、遠端主機都用它，不再問 */
  let sessionPassword = '';
  // 更新器自動換新後重新啟動時，由舊程式帶來登入密碼，使用者不用重新登入
  const resumePassword = process.env.SYNCDRIVE_RESUME_PASSWORD ?? '';
  delete process.env.SYNCDRIVE_RESUME_PASSWORD;
  // 不需登入的模式（自動化測試用）沒有人輸入共用密碼：倉庫與遠端主機改用這台主機的共用密碼，不然開機檢查一律「倉庫連不上」
  if (!(opts?.requireLogin ?? opts?.requireAccessKey ?? true)) {
    const hostPassword = envOf(installRoot).get('UPDATE_AGENT_TOKEN') ?? '';
    repoSecretToken = hostPassword;
    remoteSecretToken = hostPassword;
  }
  if (resumePassword) {
    void verifyLoginPassword(installRoot, resumePassword).then((ok) => {
      if (!ok) return;
      sessionPassword = resumePassword;
      repoSecretToken = resumePassword;
      if (!remoteSecretToken) remoteSecretToken = resumePassword;
    });
  }
  let activeUploadAbort: { aborted: boolean } | null = null;
  let remoteUpload: RemoteUploadStatus = {
    status: 'idle',
    uploadedBytes: 0,
    totalBytes: 0,
  };
  let localSnapshot: { targetState: TargetState; systemDiff: SystemDiffSummary | null } | null =
    null;
  let remoteSnapshot: { targetState: TargetState; systemDiff: SystemDiffSummary | null } | null =
    null;

  const session: InstallerSessionState = {
    sourceMode: initialBundlePath ? 'offline' : 'repo',
    repoUrl: DEFAULT_REPO_URL,
    repoIndex: null,
    remoteRepoReachable: false,
    selectedVersion: null,
    releaseMetadata: null,
    bundlePath: initialBundlePath,
    bundleSummary: null,
    targetMode: localSupported ? 'local' : 'remote',
    remoteHost: DEFAULT_GCP_HOST,
    remotePort: DEFAULT_REMOTE_PORT,
    targetState: null,
    systemDiff: null,
    updateResult: null,
    schemaDiff: null,
    dataDiff: null,
    applyResult: null,
    bootCheck: null,
    updaterUpdate: null,
  };

  if (!initialBundlePath) {
    try {
      const localCatalog = discoverLocalReleaseCatalog(installRoot);
      if (localCatalog.entries.length > 0) {
        const firstEntry = localCatalog.entries[0];
        session.repoIndex = {
          format: 1,
          repoUrl: DEFAULT_REPO_URL,
          updatedAt: new Date().toISOString(),
          latestVersion: firstEntry.appVersion,
          releases: localCatalog.entries,
        };
        session.selectedVersion = firstEntry.appVersion;
        const meta = localCatalog.metadataMap.get(firstEntry.appVersion) ?? null;
        if (meta) {
          session.releaseMetadata = meta;
          session.bundleSummary = verifyAndConvertMetadataToBundleSummary(
            meta,
            firstEntry.localBundlePath ?? firstEntry.fileName,
          );
          session.bundlePath = firstEntry.localBundlePath ?? null;
        }
      }
    } catch {
      // ignore initial catalog preload error
    }
  }

  const getCurrentRepoEntry = (): ReleaseCatalogEntry | undefined => {
    if (session.sourceMode !== 'repo' || !session.repoIndex) return undefined;
    const ver = session.selectedVersion ?? session.repoIndex.latestVersion;
    if (!ver) return session.repoIndex.releases[0];
    return (
      session.repoIndex.releases.find((r) => r.appVersion === ver) ??
      session.repoIndex.releases[0]
    );
  };

  const getRemoteConfig = (): RemoteConfigInput => ({
    host: session.remoteHost,
    port: session.remotePort,
    token: remoteSecretToken,
  });

  const startBackgroundRemoteUpload = () => {
    if (!session.bundlePath || !fs.existsSync(session.bundlePath)) return;
    if (activeUploadAbort) {
      activeUploadAbort.aborted = true;
    }
    const abortHandle = { aborted: false };
    activeUploadAbort = abortHandle;

    const bundlePath = session.bundlePath;
    const bundleSummary =
      session.bundleSummary ?? BundleReader.open(bundlePath).verifyAndAnalyze();
    session.bundleSummary = bundleSummary;
    const totalBytes = bundleSummary.totalBytes;

    remoteUpload = {
      status: 'uploading',
      uploadedBytes: 0,
      totalBytes,
    };

    const remote = new RemoteTarget({
      host: session.remoteHost,
      port: session.remotePort,
      token: remoteSecretToken,
      knownHosts,
      chunkBytes: opts?.uploadChunkBytes,
    });

    void remote
      .uploadBundle(
        bundlePath,
        bundleSummary.bundleId,
        (ev) => {
          if (abortHandle.aborted) return;
          if (ev.stage === 'upload') {
            remoteUpload = {
              status: 'uploading',
              uploadedBytes: ev.done ?? remoteUpload.uploadedBytes,
              totalBytes: ev.total ?? totalBytes,
            };
          } else if (ev.stage === 'upload_retry') {
            remoteUpload = {
              status: 'retrying',
              uploadedBytes: ev.done ?? remoteUpload.uploadedBytes,
              totalBytes: ev.total ?? totalBytes,
              message: ev.label,
            };
          } else {
            remoteUpload = {
              status: 'verifying',
              uploadedBytes: totalBytes,
              totalBytes,
              message: ev.label,
            };
          }
        },
        abortHandle,
      )
      .then(() => {
        if (abortHandle.aborted) return;
        remoteUpload = {
          status: 'ready',
          uploadedBytes: totalBytes,
          totalBytes,
        };
      })
      .catch((err) => {
        if (abortHandle.aborted) return;
        remoteUpload = {
          status: 'error',
          uploadedBytes: remoteUpload.uploadedBytes,
          totalBytes,
          message: err instanceof Error ? err.message : String(err),
        };
      });
  };

  const runner = new JobRunner({
    heartbeatMs: opts?.heartbeatMs ?? 5000,
    extraInput: () => ({ repoToken: repoSecretToken }),
    onJobResult: (kind, data) => {
      if (kind === 'startup-scan') {
        const res = data as {
          targetState: TargetState;
          repoIndex: ReleaseRepoIndex;
          remoteReachable: boolean;
          remoteAuthRequired?: boolean;
          selectedVersion: string | null;
          bundleSummary: BundleSummary | null;
          releaseMetadata: ReleaseMetadata | null;
          localBundlePath: string | null;
          systemDiff: SystemDiffSummary | null;
        };
        session.targetState = res.targetState;
        session.repoIndex = res.repoIndex;
        session.remoteRepoReachable = res.remoteReachable;
        if (session.sourceMode === 'repo') {
          session.selectedVersion = res.selectedVersion;
          session.bundleSummary = res.bundleSummary;
          session.releaseMetadata = res.releaseMetadata;
          session.bundlePath = res.localBundlePath;
        }
        session.systemDiff = res.systemDiff;
        session.bootCheck = {
          at: new Date().toISOString(),
          repoReachable: res.remoteReachable,
          repoAuthRequired: Boolean(res.remoteAuthRequired),
        };
        session.updaterUpdate = pendingUpdaterUpdate(res.repoIndex);
        if (session.targetMode === 'local') {
          localSnapshot = { targetState: res.targetState, systemDiff: res.systemDiff };
        } else {
          remoteSnapshot = { targetState: res.targetState, systemDiff: res.systemDiff };
        }
        session.updateResult = null;
        session.schemaDiff = null;
        session.dataDiff = null;
        session.applyResult = null;
        if (
          session.targetMode === 'remote' &&
          session.bundlePath &&
          (!res.targetState.installed || remoteSecretToken)
        ) {
          startBackgroundRemoteUpload();
        }
      } else if (kind === 'refresh-repo') {
        const res = data as {
          repoIndex: ReleaseRepoIndex;
          remoteReachable: boolean;
          selectedVersion: string | null;
          bundleSummary: BundleSummary | null;
          releaseMetadata: ReleaseMetadata | null;
          localBundlePath: string | null;
          systemDiff: SystemDiffSummary | null;
        };
        session.repoIndex = res.repoIndex;
        session.remoteRepoReachable = res.remoteReachable;
        if (session.sourceMode === 'repo') {
          session.selectedVersion = res.selectedVersion;
          session.bundleSummary = res.bundleSummary;
          session.releaseMetadata = res.releaseMetadata;
          session.bundlePath = res.localBundlePath;
          if (res.bundleSummary && localSnapshot) {
            localSnapshot = {
              targetState: localSnapshot.targetState,
              systemDiff: computeSystemDiff(
                res.bundleSummary,
                localSnapshot.targetState,
                res.releaseMetadata,
              ),
            };
          }
          if (res.bundleSummary && remoteSnapshot) {
            remoteSnapshot = {
              targetState: remoteSnapshot.targetState,
              systemDiff: computeSystemDiff(
                res.bundleSummary,
                remoteSnapshot.targetState,
                res.releaseMetadata,
              ),
            };
          }
          const activeSnap = session.targetMode === 'local' ? localSnapshot : remoteSnapshot;
          if (activeSnap) {
            session.systemDiff = activeSnap.systemDiff;
          } else if (res.systemDiff) {
            session.systemDiff = res.systemDiff;
          }
        }
      } else if (kind === 'select-repo-version') {
        const res = data as {
          selectedVersion: string;
          bundleSummary: BundleSummary;
          releaseMetadata: ReleaseMetadata;
          localBundlePath: string | null;
          targetState: TargetState;
          systemDiff: SystemDiffSummary;
        };
        session.sourceMode = 'repo';
        session.selectedVersion = res.selectedVersion;
        session.bundleSummary = res.bundleSummary;
        session.releaseMetadata = res.releaseMetadata;
        session.bundlePath = res.localBundlePath;
        session.targetState = res.targetState;
        session.systemDiff = res.systemDiff;
        if (localSnapshot) {
          localSnapshot = {
            targetState: localSnapshot.targetState,
            systemDiff: computeSystemDiff(
              res.bundleSummary,
              localSnapshot.targetState,
              res.releaseMetadata,
            ),
          };
        }
        if (remoteSnapshot) {
          remoteSnapshot = {
            targetState: remoteSnapshot.targetState,
            systemDiff: computeSystemDiff(
              res.bundleSummary,
              remoteSnapshot.targetState,
              res.releaseMetadata,
            ),
          };
        }
        session.updateResult = null;
        session.schemaDiff = null;
        session.dataDiff = null;
        session.applyResult = null;
        if (activeUploadAbort) activeUploadAbort.aborted = true;
        remoteUpload = {
          status: 'idle',
          uploadedBytes: 0,
          totalBytes: res.bundleSummary.totalBytes,
        };
        if (
          session.targetMode === 'remote' &&
          session.bundlePath &&
          (!res.targetState.installed || remoteSecretToken)
        ) {
          startBackgroundRemoteUpload();
        }
      } else if (kind === 'analyze-bundle') {
        const sum = data as BundleSummary;
        session.sourceMode = 'offline';
        session.bundlePath = sum.filePath;
        session.bundleSummary = sum;
        session.releaseMetadata = null;
        session.systemDiff = session.targetState
          ? computeSystemDiff(sum, session.targetState, null)
          : null;
        if (localSnapshot) {
          localSnapshot = {
            targetState: localSnapshot.targetState,
            systemDiff: computeSystemDiff(sum, localSnapshot.targetState, null),
          };
        }
        if (remoteSnapshot) {
          remoteSnapshot = {
            targetState: remoteSnapshot.targetState,
            systemDiff: computeSystemDiff(sum, remoteSnapshot.targetState, null),
          };
        }
        session.updateResult = null;
        session.schemaDiff = null;
        session.dataDiff = null;
        session.applyResult = null;
        if (activeUploadAbort) activeUploadAbort.aborted = true;
        remoteUpload = { status: 'idle', uploadedBytes: 0, totalBytes: sum.totalBytes };
        if (
          session.targetMode === 'remote' &&
          session.targetState &&
          (!session.targetState.installed || remoteSecretToken)
        ) {
          startBackgroundRemoteUpload();
        }
      } else if (kind === 'analyze-target' || kind === 'remote-analyze') {
        const pair = data as { targetState: TargetState; systemDiff: SystemDiffSummary | null };
        session.targetState = pair.targetState;
        session.systemDiff = pair.systemDiff;
        if (kind === 'analyze-target') {
          localSnapshot = { targetState: pair.targetState, systemDiff: pair.systemDiff };
        } else {
          remoteSnapshot = { targetState: pair.targetState, systemDiff: pair.systemDiff };
        }
        if (kind === 'remote-analyze') {
          if (session.bundlePath && (!pair.targetState.installed || remoteSecretToken)) {
            startBackgroundRemoteUpload();
          } else {
            remoteUpload = {
              status: 'idle',
              uploadedBytes: 0,
              totalBytes: session.bundleSummary?.totalBytes ?? 0,
            };
          }
        }
      } else if (kind === 'update' || kind === 'remote-update') {
        session.updateResult = data as UpdateResult;
        // 更新完目標就是新版：頁尾、下一次分析不再顯示舊版次
        const updated = (state: TargetState) => ({ ...state, installed: true, appVersion: session.updateResult!.newVersion });
        if (session.targetState) session.targetState = updated(session.targetState);
        const snap = kind === 'update' ? localSnapshot : remoteSnapshot;
        if (snap) snap.targetState = updated(snap.targetState);
        if (kind === 'remote-update') {
          const totalBytes = session.bundleSummary?.totalBytes ?? remoteUpload.totalBytes;
          remoteUpload = {
            status: 'ready',
            uploadedBytes: totalBytes,
            totalBytes,
          };
        }
        session.schemaDiff = null;
        session.dataDiff = null;
        session.applyResult = null;
      } else if (
        kind === 'compare-schema' ||
        kind === 'reapply-migrations' ||
        kind === 'remote-compare-schema' ||
        kind === 'remote-reapply-migrations'
      ) {
        session.schemaDiff = data as SchemaDiff;
      } else if (kind === 'diff-data' || kind === 'remote-diff-data') {
        session.dataDiff = data as DataDiff;
      } else if (kind === 'apply-data' || kind === 'remote-apply-data') {
        session.applyResult = data as ApplyResult;
      }
    },
  });

  const requireAccessKey = opts?.requireAccessKey ?? true;
  const isAuthorized = (req: http.IncomingMessage, urlObj: URL): boolean => {
    if (!requireAccessKey) return true;
    const qKey = urlObj.searchParams.get('k');
    if (qKey && timingSafeMatch(qKey, accessKey)) return true;
    const hKey = req.headers['x-installer-key'];
    if (typeof hKey === 'string' && timingSafeMatch(hKey, accessKey)) return true;
    const cookies = parseCookies(req.headers.cookie);
    if (cookies.sd_installer_k && timingSafeMatch(cookies.sd_installer_k, accessKey)) return true;
    return false;
  };

  const server = http.createServer(async (req, res) => {
    try {
      const urlObj = new URL(req.url ?? '/', 'http://127.0.0.1');
      if (!isAuthorized(req, urlObj)) {
        res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('拒絕存取：缺少或無效的存取碼');
        return;
      }

      const pathname = urlObj.pathname;
      const requireLogin = opts?.requireLogin ?? requireAccessKey;
      const unlocked = !requireLogin || sessionPassword !== '';

      // ── 登入：共用密碼（＝更新倉庫密碼＝更新代理密碼）──────────────
      if (pathname === '/api/login' && req.method === 'POST') {
        const body = await readJsonBody(req);
        const password = String(body.password ?? '');
        const now = Date.now();
        if (passwordLockedUntil > now) {
          sendJson(res, 429, { code: 'AUTH_LOCKED', message: '密碼連續錯誤 5 次，已封鎖 10 分鐘' });
          return;
        }
        const verifiedBy = await verifyLoginPassword(installRoot, password);
        if (!verifiedBy) {
          passwordFailures += 1;
          if (passwordFailures >= 5) {
            passwordFailures = 0;
            passwordLockedUntil = now + 10 * 60 * 1000;
          }
          sendJson(res, 401, { code: 'AUTH_INVALID', message: '密碼錯誤' });
          return;
        }
        passwordFailures = 0;
        sessionPassword = password;
        repoSecretToken = password;
        if (!remoteSecretToken) remoteSecretToken = password;
        sendJson(res, 200, { ok: true, verifiedBy });
        return;
      }

      if (pathname.startsWith('/api/') && pathname !== '/api/session' && !unlocked) {
        sendJson(res, 401, { code: 'LOGIN_REQUIRED', message: '請先登入' });
        return;
      }

      // ── API 路由 ──────────────────────────────────────────────
      if (pathname === '/api/session' && req.method === 'GET') {
        sendJson(res, 200, {
          unlocked,
          requireLogin,
          platform: process.platform,
          localSupported,
          initialBundlePath,
          session,
          localSnapshot,
          remoteSnapshot,
          remoteUpload,
          currentJob: runner.getCurrentJobState(),
        });
        return;
      }

      // ── 更新器自動換新：下載、驗雜湊、換檔，回應後關掉自己並用同埠同存取碼重新啟動 ──
      if (pathname === '/api/updater/self-update' && req.method === 'POST') {
        const update = session.updaterUpdate;
        if (!update) {
          sendJson(res, 200, { updated: false });
          return;
        }
        if (runner.getCurrentJobState().job?.status === 'running') {
          sendJson(res, 409, { code: 'JOB_RUNNING', message: '還有工作在執行，完成後再更新更新器' });
          return;
        }
        try {
          setRepoAccessToken(repoSecretToken);
          await downloadUpdater(update);
        } catch (err) {
          session.updaterUpdate = null;
          sendJson(res, 502, { code: 'SELF_UPDATE_FAILED', message: err instanceof Error ? err.message : String(err) });
          return;
        } finally {
          setRepoAccessToken(undefined);
        }
        sendJson(res, 200, { updated: true });
        const port = (server.address() as { port: number }).port;
        setTimeout(() => {
          server.close(() => {
            respawnUpdater(accessKey, port, sessionPassword);
            process.exit(0);
          });
          server.closeAllConnections();
        }, 300);
        return;
      }

      if (pathname === '/api/target/mode' && req.method === 'POST') {
        const body = await readJsonBody(req).catch(() => ({} as Record<string, unknown>));
        const mode = body.mode === 'remote' ? 'remote' : 'local';
        session.targetMode = mode;
        const snap = mode === 'local' ? localSnapshot : remoteSnapshot;
        session.targetState = snap?.targetState ?? null;
        session.systemDiff = snap?.systemDiff ?? null;
        sendJson(res, 200, {
          ok: true,
          targetMode: session.targetMode,
          targetState: session.targetState,
          systemDiff: session.systemDiff,
        });
        return;
      }

      if (pathname === '/api/remote/upload-status' && req.method === 'GET') {
        sendJson(res, 200, remoteUpload);
        return;
      }

      if (pathname === '/api/remote/upload-retry' && req.method === 'POST') {
        const body = await readJsonBody(req).catch(() => ({} as Record<string, unknown>));
        if (typeof body.token === 'string' && body.token.trim().length > 0) {
          remoteSecretToken = body.token.trim();
        }
        if (session.targetMode === 'remote' && session.bundlePath) {
          startBackgroundRemoteUpload();
        }
        sendJson(res, 200, remoteUpload);
        return;
      }

      if (pathname === '/api/remote/token' && req.method === 'POST') {
        const body = await readJsonBody(req);
        const token = String(body.token ?? '').trim();
        remoteSecretToken = token;
        if (session.targetMode === 'remote' && session.bundlePath && token) {
          startBackgroundRemoteUpload();
        }
        sendJson(res, 200, { ok: true, remoteUpload });
        return;
      }

      if (pathname === '/api/remote/trust' && req.method === 'POST') {
        const body = await readJsonBody(req);
        const host = String(body.host ?? '').trim();
        const port = Number(body.port) || 9443;
        const fingerprint256 = String(body.fingerprint256 ?? '').trim();
        const hostname = String(body.hostname ?? host).trim();
        if (!host || !fingerprint256) {
          sendJson(res, 400, { code: 'INVALID_TRUST_INPUT', message: '缺少主機或指紋資訊' });
          return;
        }
        knownHosts.trust(host, port, fingerprint256, hostname);
        sendJson(res, 200, { ok: true });
        return;
      }

      if (pathname === '/api/fs/roots' && req.method === 'GET') {
        sendJson(res, 200, { roots: listFsRoots() });
        return;
      }

      if (pathname === '/api/fs/list' && req.method === 'GET') {
        const dir = urlObj.searchParams.get('dir') || process.cwd();
        sendJson(res, 200, listDirectorySdpkg(dir));
        return;
      }

      if (pathname === '/api/fs/locate-drop' && req.method === 'POST') {
        const body = await readJsonBody(req);
        const fileName = String(body.fileName ?? '');
        const sizeBytes = typeof body.sizeBytes === 'number' ? body.sizeBytes : undefined;
        const found = locateDroppedSdpkgFile(fileName, sizeBytes);
        if (!found) {
          sendJson(res, 404, { code: 'FILE_NOT_FOUND', message: '找不到該更新包路徑，請使用選擇檔案' });
          return;
        }
        sendJson(res, 200, { filePath: found });
        return;
      }

      if (pathname === '/api/jobs/current' && req.method === 'GET') {
        sendJson(res, 200, runner.getCurrentJobState());
        return;
      }

      if (pathname === '/api/jobs/current/stream' && req.method === 'GET') {
        if (!runner.attachCurrentJobStream(res)) {
          sendJson(res, 404, { code: 'NO_ACTIVE_JOB', message: '目前沒有進行中的工作' });
        }
        return;
      }

      if (pathname === '/api/jobs/cancel' && req.method === 'POST') {
        const cancelled = await runner.cancelCurrentJob();
        sendJson(res, 200, { cancelled });
        return;
      }

      if (pathname.startsWith('/api/logs/') && req.method === 'GET') {
        const jobIdArg = pathname.slice('/api/logs/'.length);
        if (session.targetMode === 'remote' && session.remoteHost && remoteSecretToken) {
          const remote = new RemoteTarget({
            host: session.remoteHost,
            port: session.remotePort,
            token: remoteSecretToken,
            knownHosts,
          });
          const remoteContent = await remote.fetchRemoteLogText(jobIdArg);
          res.writeHead(200, {
            'Content-Type': 'text/plain; charset=utf-8',
            'Content-Disposition': `attachment; filename="syncdrive-remote-${session.remoteHost}.log"`,
          });
          res.end(remoteContent);
          return;
        }

        const logPath =
          jobIdArg === 'latest' ? runner.getLogPath() : runner.getLogPath(jobIdArg);
        const content =
          logPath && fs.existsSync(logPath)
            ? fs.readFileSync(logPath, 'utf8')
            : '# 尚無執行紀錄\n';
        const dlName = logPath ? path.basename(logPath) : 'syncdrive-updater.log';
        res.writeHead(200, {
          'Content-Type': 'text/plain; charset=utf-8',
          'Content-Disposition': `attachment; filename="${dlName}"`,
        });
        res.end(content);
        return;
      }

      if (pathname === '/api/startup/scan' && req.method === 'POST') {
        const body = await readJsonBody(req).catch(() => ({} as Record<string, unknown>));
        if (typeof body.repoToken === 'string') {
          repoSecretToken = body.repoToken.trim();
        }
        const mode =
          body.mode === 'remote'
            ? 'remote'
            : body.mode === 'local'
              ? 'local'
              : session.targetMode;
        if (mode === 'local' && !localSupported) {
          sendJson(res, 400, { code: 'LOCAL_UNSUPPORTED', message: '此作業系統僅支援遠端更新' });
          return;
        }
        if (typeof body.repoUrl === 'string' && body.repoUrl.trim()) {
          session.repoUrl = body.repoUrl.trim();
        }
        if (body.sourceMode === 'repo' || body.sourceMode === 'offline') {
          session.sourceMode = body.sourceMode;
        }

        if (mode === 'remote') {
          const host = String(body.host ?? session.remoteHost ?? DEFAULT_GCP_HOST).trim();
          const port = Number(body.port ?? session.remotePort) || DEFAULT_REMOTE_PORT;
          const token =
            typeof body.token === 'string' && body.token.length > 0
              ? body.token.trim()
              : remoteSecretToken;
          if (!host) {
            sendJson(res, 400, { code: 'MISSING_HOST', message: '請輸入目標 IP' });
            return;
          }
          session.targetMode = 'remote';
          session.remoteHost = host;
          session.remotePort = port;
          remoteSecretToken = token;

          let probed: { fingerprint256: string; subjectCn: string };
          try {
            probed = await probeRemoteTlsFingerprint(host, port);
          } catch (probeErr) {
            sendJson(res, 502, {
              code: 'CONNECT_FAILED',
              message: probeErr instanceof Error ? probeErr.message : `連不上 ${host}:${port}`,
            });
            return;
          }

          const check = knownHosts.check(host, port, probed.fingerprint256);
          if (check.status === 'unknown') {
            sendJson(res, 428, {
              code: 'TOFU_TRUST_REQUIRED',
              host,
              port,
              hostname: probed.subjectCn,
              fingerprint256: probed.fingerprint256,
              message: '首次連線需確認信任憑證指紋',
            });
            return;
          }
          if (check.status === 'mismatch') {
            sendJson(res, 403, {
              code: 'CERT_FINGERPRINT_MISMATCH',
              host,
              port,
              fingerprint256: probed.fingerprint256,
              expectedFingerprint256: check.expected,
              message: '憑證指紋不符，拒絕連線',
            });
            return;
          }

          const job = runner.startJob({
            input: {
              kind: 'startup-scan',
              installRoot,
              targetMode: 'remote',
              repoUrl: session.repoUrl,
              selectedVersion:
                typeof body.selectedVersion === 'string'
                  ? body.selectedVersion
                  : (session.selectedVersion ?? undefined),
              cachedBundleSummary: session.bundleSummary ?? undefined,
              cachedReleaseMetadata: session.releaseMetadata ?? undefined,
              bundlePath: session.bundlePath ?? undefined,
              remote: getRemoteConfig(),
            },
            cancellable: true,
            initialLabel: '連線',
          });
          runner.attachNdjsonStream(job, res);
          return;
        }

        session.targetMode = 'local';
        const job = runner.startJob({
          input: {
            kind: 'startup-scan',
            installRoot,
            targetMode: 'local',
            repoUrl: session.repoUrl,
            selectedVersion:
              typeof body.selectedVersion === 'string'
                ? body.selectedVersion
                : (session.selectedVersion ?? undefined),
            cachedBundleSummary: session.bundleSummary ?? undefined,
            cachedReleaseMetadata: session.releaseMetadata ?? undefined,
            bundlePath: session.bundlePath ?? undefined,
          },
          cancellable: true,
          initialLabel: '讀取系統版本',
        });
        runner.attachNdjsonStream(job, res);
        return;
      }

      if (pathname === '/api/repo/refresh' && req.method === 'POST') {
        const body = await readJsonBody(req).catch(() => ({} as Record<string, unknown>));
        if (typeof body.repoToken === 'string') {
          repoSecretToken = body.repoToken.trim();
        }
        if (typeof body.repoUrl === 'string' && body.repoUrl.trim()) {
          session.repoUrl = body.repoUrl.trim();
        }
        session.sourceMode = 'repo';
        const job = runner.startJob({
          input: {
            kind: 'refresh-repo',
            installRoot,
            repoUrl: session.repoUrl,
            selectedVersion:
              typeof body.selectedVersion === 'string'
                ? body.selectedVersion
                : (session.selectedVersion ?? undefined),
            cachedBundleSummary: session.bundleSummary ?? undefined,
            cachedReleaseMetadata: session.releaseMetadata ?? undefined,
            cachedTargetState: session.targetState ?? undefined,
            bundlePath: session.bundlePath ?? undefined,
          },
          cancellable: true,
          initialLabel: '取得更新倉庫版次清單',
        });
        runner.attachNdjsonStream(job, res);
        return;
      }

      if (pathname === '/api/repo/select' && req.method === 'POST') {
        const body = await readJsonBody(req);
        const version = String(body.version ?? '').trim();
        const entry = session.repoIndex?.releases.find((r) => r.appVersion === version);
        if (!entry) {
          sendJson(res, 404, { code: 'VERSION_NOT_FOUND', message: `找不到版次 v${version}` });
          return;
        }
        const job = runner.startJob({
          input: {
            kind: 'select-repo-version',
            installRoot,
            repoEntry: entry,
            cachedTargetState: session.targetState ?? undefined,
          },
          cancellable: true,
          initialLabel: '讀取版次元資料與驗證簽章',
        });
        runner.attachNdjsonStream(job, res);
        return;
      }

      const localRepoMetaMatch = pathname.match(/^\/api\/repo\/local\/([^/]+)\/metadata\.json$/);
      if (localRepoMetaMatch && req.method === 'GET') {
        const ver = decodeURIComponent(localRepoMetaMatch[1]);
        const { metadataMap } = discoverLocalReleaseCatalog(installRoot);
        const meta = metadataMap.get(ver);
        if (!meta) {
          sendJson(res, 404, { code: 'RELEASE_NOT_FOUND', message: `找不到版次 v${ver}` });
          return;
        }
        sendJson(res, 200, meta);
        return;
      }

      if (pathname === '/api/bundle/analyze' && req.method === 'POST') {
        const body = await readJsonBody(req);
        const filePath = path.resolve(String(body.filePath ?? session.bundlePath ?? ''));
        if (!filePath || !fs.existsSync(filePath)) {
          sendJson(res, 400, { code: 'FILE_NOT_FOUND', message: '找不到指定的更新包檔案' });
          return;
        }
        session.sourceMode = 'offline';
        session.bundlePath = filePath;
        const job = runner.startJob({
          input: { kind: 'analyze-bundle', installRoot, bundlePath: filePath },
          cancellable: true,
          initialLabel: '讀取清單',
        });
        runner.attachNdjsonStream(job, res);
        return;
      }

      if (pathname === '/api/target/analyze' && req.method === 'POST') {
        const body = await readJsonBody(req);
        const mode = body.mode === 'remote' ? 'remote' : 'local';
        if (mode === 'local' && !localSupported) {
          sendJson(res, 400, { code: 'LOCAL_UNSUPPORTED', message: '此作業系統僅支援遠端更新' });
          return;
        }
        if (!session.bundlePath && !session.bundleSummary) {
          sendJson(res, 400, { code: 'NO_BUNDLE', message: '請先選擇更新版次或更新包' });
          return;
        }

        if (mode === 'remote') {
          const host = String(body.host ?? session.remoteHost ?? '').trim();
          const port = Number(body.port ?? session.remotePort) || 9443;
          const token =
            typeof body.token === 'string' && body.token.length > 0
              ? body.token.trim()
              : remoteSecretToken;
          if (!host) {
            sendJson(res, 400, { code: 'MISSING_HOST', message: '請輸入目標 IP' });
            return;
          }
          session.targetMode = 'remote';
          session.remoteHost = host;
          session.remotePort = port;
          remoteSecretToken = token;

          // 先探測遠端 TLS 憑證指紋並核對 ~/.syncdrive/known_hosts.json (§4 & §5.3)
          let probed: { fingerprint256: string; subjectCn: string };
          try {
            probed = await probeRemoteTlsFingerprint(host, port);
          } catch (probeErr) {
            sendJson(res, 502, {
              code: 'CONNECT_FAILED',
              message: probeErr instanceof Error ? probeErr.message : `連不上 ${host}:${port}`,
            });
            return;
          }

          const check = knownHosts.check(host, port, probed.fingerprint256);
          if (check.status === 'unknown') {
            sendJson(res, 428, {
              code: 'TOFU_TRUST_REQUIRED',
              host,
              port,
              hostname: probed.subjectCn,
              fingerprint256: probed.fingerprint256,
              message: '首次連線需確認信任憑證指紋',
            });
            return;
          }
          if (check.status === 'mismatch') {
            sendJson(res, 403, {
              code: 'CERT_FINGERPRINT_MISMATCH',
              host,
              port,
              fingerprint256: probed.fingerprint256,
              expectedFingerprint256: check.expected,
              message: '憑證指紋不符，拒絕連線',
            });
            return;
          }

          const job = runner.startJob({
            input: {
              kind: 'remote-analyze',
              installRoot,
              bundlePath: session.bundlePath ?? undefined,
              bundleId: session.bundleSummary?.bundleId,
              cachedBundleSummary: session.bundleSummary ?? undefined,
              cachedReleaseMetadata: session.releaseMetadata ?? undefined,
              remote: getRemoteConfig(),
            },
            cancellable: true,
            initialLabel: '連線',
          });
          runner.attachNdjsonStream(job, res);
          return;
        }

        session.targetMode = 'local';
        const job = runner.startJob({
          input: {
            kind: 'analyze-target',
            installRoot,
            bundlePath: session.bundlePath ?? undefined,
            cachedBundleSummary: session.bundleSummary ?? undefined,
            cachedReleaseMetadata: session.releaseMetadata ?? undefined,
          },
          cancellable: true,
          initialLabel: '讀取系統版本',
        });
        runner.attachNdjsonStream(job, res);
        return;
      }

      if (pathname === '/api/update/start' && req.method === 'POST') {
        const body = await readJsonBody(req);
        const repoEntry = getCurrentRepoEntry();
        if (!session.bundlePath && !repoEntry) {
          sendJson(res, 400, { code: 'NO_BUNDLE', message: '請先選擇更新版次或更新包' });
          return;
        }
        if (typeof body.token === 'string' && body.token.trim().length > 0) {
          remoteSecretToken = body.token.trim();
        }
        const activeCount = session.targetState?.activeVehicles.length ?? 0;
        const confirmText = String(body.confirmText ?? '').trim();
        if (activeCount > 0) {
          if (confirmText !== '更新' && confirmText.toUpperCase() !== 'UPDATE') {
            sendJson(res, 400, {
              code: 'ACTIVE_VEHICLES_CONFIRM_REQUIRED',
              message: '請輸入「更新」以確認繼續',
            });
            return;
          }
        }

        if (session.targetMode === 'remote') {
          if (session.targetState?.installed && !remoteSecretToken) {
            sendJson(res, 401, {
              code: 'AUTH_INVALID',
              message: '金鑰錯誤',
            });
            return;
          }
          if (activeUploadAbort && remoteUpload.status !== 'ready') {
            activeUploadAbort.aborted = true;
          }
          const job = runner.startJob({
            input: {
              kind: 'remote-update',
              installRoot,
              bundlePath: session.bundlePath ?? undefined,
              repoEntry,
              bundleId: session.bundleSummary?.bundleId,
              confirmText,
              remote: getRemoteConfig(),
            },
            cancellable: false,
            initialLabel: session.targetState?.installed ? '備份' : '安裝容器引擎',
          });
          runner.attachNdjsonStream(job, res);
          return;
        }

        const job = runner.startJob({
          input: {
            kind: 'update',
            installRoot,
            bundlePath: session.bundlePath ?? undefined,
            repoEntry,
          },
          cancellable: false,
          initialLabel: session.targetState?.installed ? '備份' : '安裝容器引擎',
        });
        runner.attachNdjsonStream(job, res);
        return;
      }

      if (pathname === '/api/schema/compare' && req.method === 'POST') {
        const repoEntry = getCurrentRepoEntry();
        if (!session.bundlePath && !session.bundleSummary && !repoEntry) {
          sendJson(res, 400, { code: 'NO_BUNDLE', message: '請先選擇更新版次或更新包' });
          return;
        }
        const job = runner.startJob({
          input:
            session.targetMode === 'remote'
              ? {
                  kind: 'remote-compare-schema',
                  installRoot,
                  bundlePath: session.bundlePath ?? undefined,
                  repoEntry,
                  bundleId: session.bundleSummary?.bundleId,
                  cachedBundleSummary: session.bundleSummary ?? undefined,
                  remote: getRemoteConfig(),
                }
              : {
                  kind: 'compare-schema',
                  installRoot,
                  bundlePath: session.bundlePath ?? undefined,
                  repoEntry,
                  cachedBundleSummary: session.bundleSummary ?? undefined,
                },
          cancellable: true,
          initialLabel: '讀取目前結構',
        });
        runner.attachNdjsonStream(job, res);
        return;
      }

      if (pathname === '/api/schema/reapply' && req.method === 'POST') {
        const repoEntry = getCurrentRepoEntry();
        if (!session.bundlePath && !repoEntry) {
          sendJson(res, 400, { code: 'NO_BUNDLE', message: '請先選擇更新版次或更新包' });
          return;
        }
        const job = runner.startJob({
          input:
            session.targetMode === 'remote'
              ? {
                  kind: 'remote-reapply-migrations',
                  installRoot,
                  bundlePath: session.bundlePath ?? undefined,
                  repoEntry,
                  bundleId: session.bundleSummary?.bundleId,
                  remote: getRemoteConfig(),
                }
              : {
                  kind: 'reapply-migrations',
                  installRoot,
                  bundlePath: session.bundlePath ?? undefined,
                  repoEntry,
                },
          cancellable: false,
          initialLabel: '重新執行 Migration',
        });
        runner.attachNdjsonStream(job, res);
        return;
      }

      if (pathname === '/api/data/diff' && req.method === 'POST') {
        const repoEntry = getCurrentRepoEntry();
        if (!session.bundlePath && !session.releaseMetadata && !repoEntry) {
          sendJson(res, 400, { code: 'NO_BUNDLE', message: '請先選擇更新版次或更新包' });
          return;
        }
        if (session.schemaDiff?.blocking) {
          sendJson(res, 400, { code: 'SCHEMA_BLOCKING', message: '資料庫結構不一致' });
          return;
        }
        const job = runner.startJob({
          input:
            session.targetMode === 'remote'
              ? {
                  kind: 'remote-diff-data',
                  installRoot,
                  bundlePath: session.bundlePath ?? undefined,
                  repoEntry,
                  bundleId: session.bundleSummary?.bundleId,
                  remote: getRemoteConfig(),
                }
              : {
                  kind: 'diff-data',
                  installRoot,
                  bundlePath: session.bundlePath ?? undefined,
                  repoEntry,
                  cachedReleaseMetadata: session.releaseMetadata ?? undefined,
                },
          cancellable: true,
          initialLabel: '讀取目標資料',
        });
        runner.attachNdjsonStream(job, res);
        return;
      }

      if (pathname === '/api/data/apply' && req.method === 'POST') {
        const body = await readJsonBody(req);
        const repoEntry = getCurrentRepoEntry();
        if (!session.bundlePath && !repoEntry) {
          sendJson(res, 400, { code: 'NO_BUNDLE', message: '請先選擇更新版次或更新包' });
          return;
        }
        if (session.schemaDiff?.blocking) {
          sendJson(res, 400, { code: 'SCHEMA_BLOCKING', message: '資料庫結構不一致' });
          return;
        }
        const rawIds = Array.isArray(body.itemIds) ? body.itemIds.map(String) : [];
        const selection: Selection = { itemIds: rawIds };
        const job = runner.startJob({
          input:
            session.targetMode === 'remote'
              ? {
                  kind: 'remote-apply-data',
                  installRoot,
                  bundlePath: session.bundlePath ?? undefined,
                  repoEntry,
                  bundleId: session.bundleSummary?.bundleId,
                  selection,
                  remote: getRemoteConfig(),
                }
              : {
                  kind: 'apply-data',
                  installRoot,
                  bundlePath: session.bundlePath ?? undefined,
                  repoEntry,
                  selection,
                },
          cancellable: false,
          initialLabel: rawIds.length > 0 ? '備份' : '完成檢查',
        });
        runner.attachNdjsonStream(job, res);
        return;
      }

      // ── 上線檢查、帳密、完整清除：只對本機 ──────────────────────
      const isOnlinePath =
        pathname === '/api/online/check' ||
        pathname === '/api/online/credentials' ||
        pathname === '/api/online/delivery' ||
        pathname === '/api/wipe/start' ||
        pathname === '/api/wipe/scan' ||
        pathname === '/api/simulator/preflight' ||
        pathname === '/api/simulator/install' ||
        pathname === '/api/simulator/update' ||
        pathname === '/api/simulator/remove' ||
        pathname === '/api/db/reset';
      if (isOnlinePath && req.method === 'POST' && session.targetMode !== 'local') {
        sendJson(res, 400, { code: 'LOCAL_ONLY', message: '只能在要安裝的這台主機上執行' });
        return;
      }

      // 共用密碼：連續錯 5 次封鎖 10 分鐘；回 false 時已經回應過
      const passwordOk = (res: http.ServerResponse, typed: unknown): boolean => {
        // 開發模式（--no-auth）沒有登入這一關，也就沒有密碼可比
        if (!requireLogin) return true;
        const password = String(typed ?? '') || sessionPassword;
        const now = Date.now();
        if (passwordLockedUntil > now) {
          sendJson(res, 429, { code: 'AUTH_LOCKED', message: '密碼連續錯誤 5 次，已封鎖 10 分鐘' });
          return false;
        }
        // 系統刪掉後 .env 也沒了：改比對登入時已驗過的密碼
        const hostHasPassword = Boolean(envOf(installRoot).get('UPDATE_AGENT_TOKEN'));
        const matches = hostHasPassword
          ? verifySharedPassword(installRoot, password)
          : Boolean(sessionPassword) && password === sessionPassword;
        if (!matches) {
          passwordFailures += 1;
          if (passwordFailures >= 5) {
            passwordFailures = 0;
            passwordLockedUntil = now + 10 * 60 * 1000;
          }
          sendJson(res, 401, { code: 'AUTH_INVALID', message: '密碼錯誤' });
          return false;
        }
        passwordFailures = 0;
        return true;
      };

      if (pathname === '/api/host/info' && req.method === 'GET') {
        sendJson(res, 200, await readHostInfo(installRoot, resolveDockerBin()));
        return;
      }

      if (pathname === '/api/online/last' && req.method === 'GET') {
        sendJson(res, 200, { result: readLastOnlineCheck(installRoot) });
        return;
      }

      if (pathname === '/api/simulator/status' && req.method === 'GET') {
        sendJson(res, 200, {
          ...simulatorStatus(installRoot, resolveDockerBin()),
          publicHost: publicHostOf(installRoot),
          // 主系統在不在：看安裝目錄的設定檔（掃描快照可能是安裝前的舊資料）
          systemInstalled: Boolean(envOf(installRoot).get('IMAGE_TAG')),
        });
        return;
      }

      if (pathname === '/api/simulator/preflight' && req.method === 'POST') {
        const job = runner.startJob({
          input: { kind: 'simulator-preflight', installRoot },
          cancellable: true,
          initialLabel: '安裝前檢查',
        });
        runner.attachNdjsonStream(job, res);
        return;
      }

      if ((pathname === '/api/simulator/install' || pathname === '/api/simulator/update') && req.method === 'POST') {
        const body = await readJsonBody(req);
        if (!passwordOk(res, body.password)) return;
        const password =
          String(body.password ?? '') || sessionPassword || envOf(installRoot).get('UPDATE_AGENT_TOKEN') || '';
        const job = runner.startJob({
          // 共用密碼同時是更新倉庫密碼（下載模擬器）與模擬器入口密碼
          input: {
            kind: pathname === '/api/simulator/update' ? 'simulator-update' : 'simulator-install',
            installRoot,
            sharedPassword: password,
            repoToken: password,
          },
          cancellable: false,
          initialLabel: '取得模擬器安裝包',
        });
        runner.attachNdjsonStream(job, res);
        return;
      }

      if (
        (pathname === '/api/simulator/remove' || pathname === '/api/db/reset') &&
        req.method === 'POST'
      ) {
        const body = await readJsonBody(req);
        const expected = pathname === '/api/db/reset' ? ['清除資料庫', 'RESET'] : ['刪除', 'DELETE'];
        const typed = String(body.confirmText ?? '').trim();
        if (typed !== expected[0] && typed.toUpperCase() !== expected[1]) {
          sendJson(res, 400, { code: 'CONFIRM_REQUIRED', message: `請輸入「${expected[0]}」以確認` });
          return;
        }
        const reset = pathname === '/api/db/reset';
        const dockerBin = resolveDockerBin();
        if (reset && !fs.existsSync(path.join(installRoot, 'deploy', '.env'))) {
          sendJson(res, 409, { code: 'NO_SYSTEM', message: '系統已經不存在（刪除系統時資料庫已一併刪除），沒有資料庫可清除' });
          return;
        }
        if (!reset && !simulatorStatus(installRoot, dockerBin).installed) {
          sendJson(res, 409, { code: 'NO_SIMULATOR', message: '模擬器沒有安裝' });
          return;
        }
        if (!passwordOk(res, body.password)) return;
        const job = runner.startJob({
          input: { kind: reset ? 'db-reset' : 'simulator-remove', installRoot },
          cancellable: false,
          initialLabel: reset ? '備份資料庫' : '停止並移除模擬器容器',
        });
        runner.attachNdjsonStream(job, res);
        return;
      }

      if (pathname === '/api/online/check' && req.method === 'POST') {
        const body = await readJsonBody(req).catch(() => ({}) as Record<string, unknown>);
        const sections = Array.isArray(body.sections)
          ? (body.sections as unknown[]).filter((x): x is CheckSectionId =>
              (CHECK_SECTION_IDS as readonly string[]).includes(String(x)),
            )
          : undefined;
        const job = runner.startJob({
          input: { kind: 'online-check', installRoot, checkSections: sections },
          cancellable: false,
          initialLabel: '登入檢查',
        });
        runner.attachNdjsonStream(job, res);
        return;
      }

      if (
        (pathname === '/api/online/credentials' || pathname === '/api/online/delivery') &&
        req.method === 'POST'
      ) {
        const body = await readJsonBody(req);
        if (!passwordOk(res, body.password)) return;
        if (pathname === '/api/online/credentials') {
          sendJson(res, 200, readInstalledCredentials(installRoot, resolveDockerBin()));
          return;
        }
        try {
          const pkg = await buildDeliveryPackage(installRoot);
          res.writeHead(200, {
            'Content-Type': 'application/gzip',
            'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(pkg.fileName)}`,
            'Cache-Control': 'no-store',
          });
          res.end(pkg.content);
        } catch (err) {
          sendJson(res, 502, { code: 'DELIVERY_FAILED', message: (err as Error).message });
        }
        return;
      }

      if (pathname === '/api/wipe/start' && req.method === 'POST') {
        const body = await readJsonBody(req);
        const confirmText = String(body.confirmText ?? '').trim();
        if (confirmText !== '清除' && confirmText.toUpperCase() !== 'WIPE') {
          sendJson(res, 400, { code: 'CONFIRM_REQUIRED', message: '請輸入「清除」以確認' });
          return;
        }
        // 已安裝的主機要共用密碼；沒有 .env（裝到一半或已清除）只要確認字
        const envExists = fs.existsSync(path.join(installRoot, 'deploy', '.env'));
        if (envExists && !passwordOk(res, body.password)) return;
        localSnapshot = null;
        session.targetState = null;
        session.systemDiff = null;
        session.updateResult = null;
        session.schemaDiff = null;
        session.dataDiff = null;
        session.applyResult = null;
        const job = runner.startJob({
          input: { kind: 'wipe', installRoot },
          cancellable: false,
          initialLabel: '停止更新代理',
        });
        runner.attachNdjsonStream(job, res);
        return;
      }

      if (pathname === '/api/wipe/scan' && req.method === 'POST') {
        const job = runner.startJob({
          input: { kind: 'wipe-scan', installRoot },
          cancellable: false,
          initialLabel: '掃描殘留',
        });
        runner.attachNdjsonStream(job, res);
        return;
      }

      if (
        (pathname === '/api/reset' || pathname === '/api/shutdown') &&
        req.method === 'POST'
      ) {
        if (activeUploadAbort) {
          activeUploadAbort.aborted = true;
        }
        await runner.cancelCurrentJob().catch(() => {});
        session.targetState = null;
        session.systemDiff = null;
        session.updateResult = null;
        session.schemaDiff = null;
        session.dataDiff = null;
        session.applyResult = null;
        remoteUpload = {
          status: 'idle',
          uploadedBytes: 0,
          totalBytes: session.bundleSummary?.totalBytes ?? 0,
        };
        sendJson(res, 200, { ok: true, session });
        return;
      }

      // ── 靜態網頁資源服務（支援磁碟目錄與 SEA 內嵌資產）──────
      let relAsset = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
      if (relAsset.includes('..')) {
        res.writeHead(400);
        res.end('Bad Request');
        return;
      }
      let fullAssetPath = path.join(staticUiDir, relAsset);
      if (fs.existsSync(fullAssetPath) && !fs.statSync(fullAssetPath).isDirectory()) {
        const ext = path.extname(fullAssetPath).toLowerCase();
        const headers: Record<string, string> = {
          'Content-Type': MIME_BY_EXT[ext] ?? 'application/octet-stream',
          'Cache-Control': ext === '.html' ? 'no-store' : 'public, max-age=3600',
        };
        if (urlObj.searchParams.get('k')) {
          headers['Set-Cookie'] = `sd_installer_k=${encodeURIComponent(accessKey)}; Path=/; HttpOnly; SameSite=Strict`;
        }
        res.writeHead(200, headers);
        fs.createReadStream(fullAssetPath).pipe(res);
        return;
      }

      const embeddedHit = EMBEDDED_UI_FILES[relAsset] ?? EMBEDDED_UI_FILES['index.html'];
      if (embeddedHit) {
        const isHtml = !EMBEDDED_UI_FILES[relAsset] || relAsset.endsWith('.html');
        const buf = Buffer.from(embeddedHit.base64, 'base64');
        const headers: Record<string, string | number> = {
          'Content-Type': embeddedHit.mime,
          'Cache-Control': isHtml ? 'no-store' : 'public, max-age=3600',
          'Content-Length': buf.length,
        };
        if (urlObj.searchParams.get('k')) {
          headers['Set-Cookie'] = `sd_installer_k=${encodeURIComponent(accessKey)}; Path=/; HttpOnly; SameSite=Strict`;
        }
        res.writeHead(200, headers);
        res.end(buf);
        return;
      }

      fullAssetPath = path.join(staticUiDir, 'index.html');
      if (!fs.existsSync(fullAssetPath)) {
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('找不到前端介面建置檔 (installer/dist/ui/index.html)');
        return;
      }

      const ext = path.extname(fullAssetPath).toLowerCase();
      const headers: Record<string, string> = {
        'Content-Type': MIME_BY_EXT[ext] ?? 'application/octet-stream',
        'Cache-Control': ext === '.html' ? 'no-store' : 'public, max-age=3600',
      };
      if (urlObj.searchParams.get('k')) {
        headers['Set-Cookie'] = `sd_installer_k=${encodeURIComponent(accessKey)}; Path=/; HttpOnly; SameSite=Strict`;
      }
      res.writeHead(200, headers);
      fs.createReadStream(fullAssetPath).pipe(res);
    } catch (err) {
      sendJson(res, 500, {
        code: 'INTERNAL_ERROR',
        message: err instanceof Error ? err.message : '伺服器內部錯誤',
      });
    }
  });

  const requestedPort =
    opts?.port ?? (process.env.INSTALLER_UI_PORT ? Number(process.env.INSTALLER_UI_PORT) : 0);

  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(requestedPort, '127.0.0.1', () => resolve());
  });

  const addr = server.address();
  const actualPort = typeof addr === 'object' && addr ? addr.port : requestedPort;
  const url = `http://127.0.0.1:${actualPort}/?k=${accessKey}`;

  const runtimeStatePath = path.join(os.homedir(), '.syncdrive', 'ui-server.json');
  if (opts?.autoOpenBrowser !== false) {
    try {
      fs.mkdirSync(path.dirname(runtimeStatePath), { recursive: true, mode: 0o700 });
      fs.writeFileSync(
        runtimeStatePath,
        JSON.stringify(
          {
            pid: process.pid,
            port: actualPort,
            url,
            startedAt: new Date().toISOString(),
          },
          null,
          2,
        ) + '\n',
        { mode: 0o600 },
      );
    } catch {
      // ignore
    }
    // 自動換新後重新啟動的是同一個畫面，瀏覽器已經開著
    if (!resumePassword) tryOpenBrowser(url);
  }

  return {
    server,
    port: actualPort,
    url,
    accessKey,
    close: () =>
      new Promise<void>((resolve) => {
        if (activeUploadAbort) activeUploadAbort.aborted = true;
        try {
          if (fs.existsSync(runtimeStatePath)) {
            const cur = JSON.parse(fs.readFileSync(runtimeStatePath, 'utf8')) as { pid?: number };
            if (cur.pid === process.pid) {
              fs.rmSync(runtimeStatePath, { force: true });
            }
          }
        } catch {
          // ignore
        }
        server.close(() => resolve());
      }),
  };
}
