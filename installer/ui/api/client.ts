import type { SystemDiffSummary } from '../../core/target-analyzer';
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
  return `/api/logs/${encodeURIComponent(jobId)}${k ? `?k=${encodeURIComponent(k)}` : ''}`;
}

export interface StreamErrorResult {
  code: string;
  message: string;
  extra?: Record<string, unknown>;
}

async function consumeNdjsonResponse<T>(
  res: Response,
  onProgress: (e: ProgressEvent) => void,
): Promise<{ ok: true; data: T } | { ok: false; error: StreamErrorResult }> {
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
