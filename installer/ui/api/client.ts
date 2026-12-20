import type { CheckSectionId, InstalledCredentials, OnlineCheckResult } from '../../core/online-check';
import type { DbResetResult } from '../../core/db-reset';
import type { HostInfo } from '../../core/host-info';
import type { SimulatorPreflight, SimulatorResult, SimulatorStatus } from '../../core/simulator';
import type { SystemDiffSummary } from '../../core/target-analyzer';
import type { WipeResult } from '../../core/wipe';
import type {
  ApplyResult,
  BundleSummary,
  DataDiff,
  ProgressEvent,
  ReleaseMetadata,
  ReleaseRepoIndex,
  SchemaDiff,
  TargetState,
  UpdateResult,
} from '../../core/types';
import type { FsEntryItem, FsRootItem } from '../../server/fs-browser';
import type { JobSnapshot, JobStreamMessage } from '../../server/job-runner';
import type { InstallerSessionState, RemoteUploadStatus } from '../../server/ui-server';

/**
 * 單開時畫面在「/」；內嵌在主系統「系統資料更新」頁時在 /syncdrive-api/system-update/ui/ 底下，
 * 所以 /api/... 一律接在畫面所在的路徑後面。內嵌時改送主系統的 CSRF 標頭（主系統後端要它）。
 */
const BASE = new URL('.', document.baseURI).pathname.replace(/\/$/, '');
export const EMBEDDED = new URLSearchParams(window.location.search).get('embed') === '1';

const fetch = (input: string, init: RequestInit = {}): Promise<Response> => {
  const headers = new Headers(init.headers);
  const csrf = document.cookie
    .split('; ')
    .find((part) => part.startsWith('syncdrive_csrf='))
    ?.split('=')
    .slice(1)
    .join('=');
  if (csrf && init.method && init.method !== 'GET') headers.set('x-csrf-token', decodeURIComponent(csrf));
  return window.fetch(input.startsWith('/api/') ? BASE + input : input, { ...init, headers });
};

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function getAccessKey(): string {
  const params = new URLSearchParams(window.location.search);
  return params.get('k') ?? '';
}

function authHeaders(extra?: Record<string, string>): Record<string, string> {
  const k = getAccessKey();
  return {
    ...(k ? { 'X-Installer-Key': k } : {}),
    ...extra,
  };
}

export function buildLogDownloadUrl(jobId = 'latest'): string {
  const k = getAccessKey();
  return `${BASE}/api/logs/${encodeURIComponent(jobId)}${k ? `?k=${encodeURIComponent(k)}` : ''}`;
}

export interface StreamErrorResult {
  code: string;
  message: string;
  extra?: Record<string, unknown>;
}

type StreamOutcome<T> = { ok: true; data: T } | { ok: false; error: StreamErrorResult };

/**
 * 讀工作的進度串流；串流中途斷掉時（內嵌在主系統時，系統更新會重開主系統的網頁與後端），
 * 工作仍在主機上跑：每 3 秒重連同一個工作（X-Job-Id），接回後從頭補送進度，最多等 15 分鐘。
 */
async function consumeNdjsonResponse<T>(
  res: Response,
  onProgress: (e: ProgressEvent) => void,
): Promise<StreamOutcome<T>> {
  const jobId = res.headers.get('X-Job-Id');
  let outcome = await readNdjsonOnce<T>(res, onProgress).catch(() => null);
  for (let attempt = 0; jobId && attempt < 300 && (!outcome || isInterrupted(outcome)); attempt += 1) {
    await sleep(3000);
    try {
      const again = await fetch('/api/jobs/current/stream', { headers: authHeaders() });
      if (!again.ok || again.headers.get('X-Job-Id') !== jobId) continue;
      outcome = await readNdjsonOnce<T>(again, onProgress).catch(() => null);
    } catch {
      // 主機還沒連得上
    }
  }
  return outcome ?? { ok: false, error: { code: 'STREAM_INTERRUPTED', message: '連線中斷' } };
}

function isInterrupted<T>(outcome: StreamOutcome<T>): boolean {
  return !outcome.ok && outcome.error.code === 'STREAM_INTERRUPTED';
}

async function readNdjsonOnce<T>(
  res: Response,
  onProgress: (e: ProgressEvent) => void,
): Promise<StreamOutcome<T>> {
  if (!res.ok) {
    let errBody: StreamErrorResult = {
      code: `HTTP_${res.status}`,
      message: `HTTP ${res.status}`,
    };
    try {
      const j = (await res.json()) as Record<string, unknown>;
      errBody = {
        code: String(j.code ?? errBody.code),
        message: String(j.message ?? errBody.message),
        extra: j,
      };
    } catch {
      // ignore
    }
    return { ok: false, error: errBody };
  }

  if (!res.body) {
    return { ok: false, error: { code: 'EMPTY_STREAM', message: '伺服器未回傳串流' } };
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let finalResult: { ok: true; data: T } | { ok: false; error: StreamErrorResult } | null = null;

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    let nl = buffer.indexOf('\n');
    while (nl >= 0) {
      const line = buffer.slice(0, nl).trim();
      buffer = buffer.slice(nl + 1);
      if (line) {
        const msg = JSON.parse(line) as JobStreamMessage;
        if (msg.type === 'progress') {
          onProgress(msg);
        } else if (msg.type === 'result') {
          finalResult = { ok: true, data: msg.data as T };
        } else if (msg.type === 'error') {
          finalResult = {
            ok: false,
            error: {
              code: msg.code,
              message: msg.message,
              extra: 'extra' in msg ? msg.extra : undefined,
            },
          };
        }
      }
      nl = buffer.indexOf('\n');
    }
  }

  if (buffer.trim()) {
    const msg = JSON.parse(buffer.trim()) as JobStreamMessage;
    if (msg.type === 'result') {
      finalResult = { ok: true, data: msg.data as T };
    } else if (msg.type === 'error') {
      finalResult = {
        ok: false,
        error: {
          code: msg.code,
          message: msg.message,
          extra: 'extra' in msg ? msg.extra : undefined,
        },
      };
    }
  }

  return (
    finalResult ?? {
      ok: false,
      error: { code: 'STREAM_INTERRUPTED', message: '連線中斷' },
    }
  );
}

export async function fetchSessionState(): Promise<{
  unlocked: boolean;
  requireLogin: boolean;
  platform: string;
  localSupported: boolean;
  initialBundlePath: string | null;
  session: InstallerSessionState;
  localSnapshot?: { targetState: TargetState; systemDiff: SystemDiffSummary | null } | null;
  remoteSnapshot?: { targetState: TargetState; systemDiff: SystemDiffSummary | null } | null;
  remoteUpload: RemoteUploadStatus;
  currentJob: { job: JobSnapshot | null; lastEvents: JobStreamMessage[] };
}> {
  const res = await fetch('/api/session', { headers: authHeaders() });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

/** 倉庫有新版更新器時換新；回傳 true 代表更新器正在重新啟動 */
export async function selfUpdateUpdater(): Promise<{ ok: true; updated: boolean } | { ok: false; message: string }> {
  const res = await fetch('/api/updater/self-update', { method: 'POST', headers: authHeaders() });
  const body = (await res.json().catch(() => ({}))) as { updated?: boolean; message?: string };
  return res.ok ? { ok: true, updated: Boolean(body.updated) } : { ok: false, message: body.message ?? `HTTP ${res.status}` };
}

/** 等重新啟動的更新器回應（舊程式先關掉，新程式接手同一個埠） */
export async function waitForUpdaterRestart(timeoutMs = 60000): Promise<boolean> {
  const end = Date.now() + timeoutMs;
  await new Promise((r) => setTimeout(r, 1500));
  while (Date.now() < end) {
    try {
      const res = await fetch('/api/session', { headers: authHeaders() });
      if (res.ok) return true;
    } catch {
      // 還沒起來
    }
    await new Promise((r) => setTimeout(r, 1000));
  }
  return false;
}

export async function switchTargetMode(mode: 'local' | 'remote'): Promise<void> {
  await fetch('/api/target/mode', {
    method: 'POST',
    headers: authHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ mode }),
  });
}

export async function fetchFsRoots(): Promise<FsRootItem[]> {
  const res = await fetch('/api/fs/roots', { headers: authHeaders() });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const data = (await res.json()) as { roots: FsRootItem[] };
  return data.roots;
}

export async function fetchFsDirectory(dir: string): Promise<{
  currentDir: string;
  parentDir: string | null;
  entries: FsEntryItem[];
}> {
  const res = await fetch(`/api/fs/list?dir=${encodeURIComponent(dir)}`, {
    headers: authHeaders(),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

export async function locateDroppedBundle(
  fileName: string,
  sizeBytes: number,
): Promise<string | null> {
  const res = await fetch('/api/fs/locate-drop', {
    method: 'POST',
    headers: authHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ fileName, sizeBytes }),
  });
  if (!res.ok) return null;
  const data = (await res.json()) as { filePath: string };
  return data.filePath ?? null;
}

export async function streamStartupScan(
  params: {
    mode?: 'local' | 'remote';
    host?: string;
    port?: number;
    token?: string;
    repoUrl?: string;
    repoToken?: string;
    selectedVersion?: string;
    sourceMode?: 'repo' | 'offline';
  },
  onProgress: (e: ProgressEvent) => void,
) {
  const res = await fetch('/api/startup/scan', {
    method: 'POST',
    headers: authHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(params),
  });
  return consumeNdjsonResponse<{
    targetState: TargetState;
    repoIndex: ReleaseRepoIndex;
    remoteReachable: boolean;
    remoteAuthRequired?: boolean;
    selectedVersion: string | null;
    bundleSummary: BundleSummary | null;
    releaseMetadata: ReleaseMetadata | null;
    localBundlePath: string | null;
    systemDiff: SystemDiffSummary | null;
  }>(res, onProgress);
}

export async function streamRefreshRepo(
  params: {
    repoUrl?: string;
    repoToken?: string;
    selectedVersion?: string;
  },
  onProgress: (e: ProgressEvent) => void,
) {
  const res = await fetch('/api/repo/refresh', {
    method: 'POST',
    headers: authHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(params),
  });
  return consumeNdjsonResponse<{
    repoIndex: ReleaseRepoIndex;
    remoteReachable: boolean;
    remoteAuthRequired?: boolean;
    selectedVersion: string | null;
    bundleSummary: BundleSummary | null;
    releaseMetadata: ReleaseMetadata | null;
    localBundlePath: string | null;
    systemDiff: SystemDiffSummary | null;
  }>(res, onProgress);
}

export async function streamSelectRepoVersion(
  version: string,
  onProgress: (e: ProgressEvent) => void,
) {
  const res = await fetch('/api/repo/select', {
    method: 'POST',
    headers: authHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ version }),
  });
  return consumeNdjsonResponse<{
    selectedVersion: string;
    bundleSummary: BundleSummary;
    releaseMetadata: ReleaseMetadata;
    localBundlePath: string | null;
    targetState: TargetState;
    systemDiff: SystemDiffSummary;
  }>(res, onProgress);
}

export async function streamAnalyzeBundle(
  filePath: string,
  onProgress: (e: ProgressEvent) => void,
) {
  const res = await fetch('/api/bundle/analyze', {
    method: 'POST',
    headers: authHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ filePath }),
  });
  return consumeNdjsonResponse<BundleSummary>(res, onProgress);
}

export async function streamAnalyzeTarget(
  params: { mode: 'local' | 'remote'; host?: string; port?: number; token?: string },
  onProgress: (e: ProgressEvent) => void,
) {
  const res = await fetch('/api/target/analyze', {
    method: 'POST',
    headers: authHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(params),
  });
  return consumeNdjsonResponse<{ targetState: TargetState; systemDiff: SystemDiffSummary }>(
    res,
    onProgress,
  );
}

export async function streamStartUpdate(
  confirmText: string | undefined,
  onProgress: (e: ProgressEvent) => void,
  token?: string,
) {
  const res = await fetch('/api/update/start', {
    method: 'POST',
    headers: authHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ confirmText, token }),
  });
  return consumeNdjsonResponse<UpdateResult>(res, onProgress);
}

export async function submitRemoteToken(token: string): Promise<void> {
  await fetch('/api/remote/token', {
    method: 'POST',
    headers: authHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ token }),
  });
}

export async function streamCompareSchema(onProgress: (e: ProgressEvent) => void) {
  const res = await fetch('/api/schema/compare', {
    method: 'POST',
    headers: authHeaders(),
  });
  return consumeNdjsonResponse<SchemaDiff>(res, onProgress);
}

export async function streamReapplyMigrations(onProgress: (e: ProgressEvent) => void) {
  const res = await fetch('/api/schema/reapply', {
    method: 'POST',
    headers: authHeaders(),
  });
  return consumeNdjsonResponse<SchemaDiff>(res, onProgress);
}

export async function streamDiffData(onProgress: (e: ProgressEvent) => void) {
  const res = await fetch('/api/data/diff', {
    method: 'POST',
    headers: authHeaders(),
  });
  return consumeNdjsonResponse<DataDiff>(res, onProgress);
}

export async function streamApplyData(
  itemIds: string[],
  onProgress: (e: ProgressEvent) => void,
) {
  const res = await fetch('/api/data/apply', {
    method: 'POST',
    headers: authHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ itemIds }),
  });
  return consumeNdjsonResponse<ApplyResult>(res, onProgress);
}

export async function streamReconnectCurrentJob<T>(onProgress: (e: ProgressEvent) => void) {
  const res = await fetch('/api/jobs/current/stream', {
    headers: authHeaders(),
  });
  return consumeNdjsonResponse<T>(res, onProgress);
}

export async function cancelActiveJob(): Promise<void> {
  await fetch('/api/jobs/cancel', {
    method: 'POST',
    headers: authHeaders(),
  });
}

export async function requestInstallerShutdown(): Promise<void> {
  await fetch('/api/shutdown', {
    method: 'POST',
    headers: authHeaders(),
  });
}

export async function trustRemoteHostFingerprint(params: {
  host: string;
  port: number;
  fingerprint256: string;
  hostname: string;
}): Promise<void> {
  const res = await fetch('/api/remote/trust', {
    method: 'POST',
    headers: authHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(params),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
}

export async function fetchRemoteUploadStatus(): Promise<RemoteUploadStatus> {
  const res = await fetch('/api/remote/upload-status', {
    headers: authHeaders(),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

export async function retryRemoteUpload(): Promise<RemoteUploadStatus> {
  const res = await fetch('/api/remote/upload-retry', {
    method: 'POST',
    headers: authHeaders(),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

export async function streamOnlineCheck(onProgress: (e: ProgressEvent) => void, sections?: CheckSectionId[]) {
  const res = await fetch('/api/online/check', {
    method: 'POST',
    headers: authHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(sections ? { sections } : {}),
  });
  return consumeNdjsonResponse<OnlineCheckResult>(res, onProgress);
}

async function getJson<T>(url: string): Promise<T> {
  const res = await fetch(url, { headers: authHeaders() });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return (await res.json()) as T;
}

export async function login(password: string): Promise<{ ok: true } | { ok: false; message: string }> {
  const res = await fetch('/api/login', {
    method: 'POST',
    headers: authHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ password }),
  });
  if (res.ok) return { ok: true };
  const body = (await res.json().catch(() => ({}))) as { message?: string };
  return { ok: false, message: body.message ?? `HTTP ${res.status}` };
}

export const fetchLastOnlineCheck = () =>
  getJson<{ result: OnlineCheckResult | null }>('/api/online/last').then((b) => b.result);
export const fetchHostInfo = () => getJson<HostInfo>('/api/host/info');
export const fetchSimulatorStatus = () => getJson<SimulatorStatus & { publicHost: string; systemInstalled: boolean }>('/api/simulator/status');

function postStream<T>(url: string, body: Record<string, unknown>, onProgress: (e: ProgressEvent) => void) {
  return fetch(url, {
    method: 'POST',
    headers: authHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(body),
  }).then((res) => consumeNdjsonResponse<T>(res, onProgress));
}

export const streamSimulatorPreflight = (onProgress: (e: ProgressEvent) => void) =>
  postStream<SimulatorPreflight>('/api/simulator/preflight', {}, onProgress);
export const streamSimulatorInstall = (password: string, onProgress: (e: ProgressEvent) => void) =>
  postStream<SimulatorResult>('/api/simulator/install', { password }, onProgress);
export const streamSimulatorUpdate = (onProgress: (e: ProgressEvent) => void) =>
  postStream<SimulatorResult>('/api/simulator/update', {}, onProgress);
export const streamSimulatorRemove = (confirmText: string, password: string, onProgress: (e: ProgressEvent) => void) =>
  postStream<SimulatorResult>('/api/simulator/remove', { confirmText, password }, onProgress);
export const streamDbReset = (confirmText: string, password: string, onProgress: (e: ProgressEvent) => void) =>
  postStream<DbResetResult>('/api/db/reset', { confirmText, password }, onProgress);

export async function fetchInstalledCredentials(
  password: string,
): Promise<{ ok: true; data: InstalledCredentials } | { ok: false; error: StreamErrorResult }> {
  const res = await fetch('/api/online/credentials', {
    method: 'POST',
    headers: authHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ password }),
  });
  const body = (await res.json()) as Record<string, unknown>;
  if (!res.ok) return { ok: false, error: { code: String(body.code), message: String(body.message) } };
  return { ok: true, data: body as unknown as InstalledCredentials };
}

export async function streamWipe(
  confirmText: string,
  password: string,
  onProgress: (e: ProgressEvent) => void,
) {
  const res = await fetch('/api/wipe/start', {
    method: 'POST',
    headers: authHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ confirmText, password }),
  });
  return consumeNdjsonResponse<WipeResult>(res, onProgress);
}

export async function streamWipeScan(onProgress: (e: ProgressEvent) => void) {
  const res = await fetch('/api/wipe/scan', { method: 'POST', headers: authHeaders() });
  return consumeNdjsonResponse<WipeResult>(res, onProgress);
}

/** 下載連線資料包（tar.gz）：瀏覽器存檔 */
export async function downloadDeliveryPackage(password: string): Promise<{ ok: boolean; message?: string }> {
  const res = await fetch('/api/online/delivery', {
    method: 'POST',
    headers: authHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ password }),
  });
  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as { message?: string };
    return { ok: false, message: body.message ?? `HTTP ${res.status}` };
  }
  const name = decodeURIComponent(
    (res.headers.get('Content-Disposition') ?? '').match(/filename\*=UTF-8''([^;]+)/)?.[1] ?? 'syncdrive-t3-delivery.tar.gz',
  );
  const url = URL.createObjectURL(await res.blob());
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
  return { ok: true };
}
