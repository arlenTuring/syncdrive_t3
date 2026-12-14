import i18n from '../../i18n';
import { apiBase, ApiError, getJson } from '../event-log-shared/api';
import { ensureMediaVideoLocales } from '../media-content/api';

ensureMediaVideoLocales();

export function translateVideoBackendText(raw: string | null | undefined): string {
  if (!raw) return '';
  if (raw.startsWith('錄影暫停：')) {
    return i18n.t('video.status.recordingPausedWithReason', { reason: translateVideoBackendText(raw.slice('錄影暫停：'.length)) });
  }
  const dupMatch = /^影像名稱「(.+)」已經有其他來源在用，請換一個名稱$/.exec(raw);
  if (dupMatch) return i18n.t('video.backendReasons.duplicateSourceName', { name: dupMatch[1] });
  const maxMatch = /^影像來源已達上限 (\d+) 個$/.exec(raw);
  if (maxMatch) return i18n.t('video.backendReasons.maxSourcesReached', { max: maxMatch[1] });
  switch (raw) {
    case '空間不足': return i18n.t('video.backendReasons.insufficientSpace');
    case '連不上來源': return i18n.t('video.backendReasons.cannotReachSource');
    case '連不上來源，連上後開始錄影': return i18n.t('video.backendReasons.cannotReachSourceWaitRecord');
    case '影像服務暫時無法連線': return i18n.t('video.backendReasons.mediaServiceUnavailable');
    case '來源已停用': return i18n.t('video.backendReasons.sourceDisabled');
    case '來源尚未設定連線': return i18n.t('video.backendReasons.noConnectionConfigured');
    case '等待檢查': return i18n.t('video.backendReasons.waitingCheck');
    case '此協定只在有人觀看或錄影時檢查連線': return i18n.t('video.backendReasons.onDemandCheckOnly');
    case '沒有錄影（斷線、未要求錄影或空間不足）': return i18n.t('video.backendReasons.gapNoRecording');
    case '快速模式依關鍵幀取範圍，實際起點可能比選擇的時間略早': return i18n.t('video.backendReasons.exportKeyframeNote');
    case '只刪除完整落在區間內的片段；受保護與播放中的片段不刪；事件、軌跡、設定與日誌不受影響': return i18n.t('video.backendReasons.deletePreviewNote');
    case '影像來源已被其他人修改，請重新整理': return i18n.t('video.backendReasons.sourceModifiedConflict');
    case '變更來源的「儲存錄影」需要錄影管理權限': return i18n.t('video.backendReasons.recordingManageDenied');
    case '請選擇開始時間': return i18n.t('video.backendReasons.selectStartTime');
    case '請選擇結束時間': return i18n.t('video.backendReasons.selectEndTime');
    case '結束時間不能早於開始時間': return i18n.t('video.backendReasons.endBeforeStart');
    default: return raw;
  }
}

/** 影像監控與歷史錄影 API（後端 /syncdrive-api/video）。帳密只寫不讀：回應只有 hasPassword 與遮蔽後網址。 */

export type Protocol = 'rtsp' | 'rtsps' | 'rtmp' | 'rtmps' | 'http' | 'https' | 'srt';
export type RecordingProfile = 'original' | 'balanced' | 'saving';

export type ActualStatus = {
  state?: 'online' | 'offline' | 'unknown' | 'connecting' | 'error' | 'disabled' | 'media_unavailable';
  recording?: boolean;
  desiredRecording?: boolean;
  reason?: string | null;
  tracks?: string[];
  readers?: number;
  checkedAt?: number | null;
  /** 狀態太久沒更新：不能當成目前在線 */
  stale?: boolean;
};

export type VideoSourceItem = {
  id: string;
  name: string;
  enabled: boolean;
  /** 來源是否儲存錄影（錄影以來源為準） */
  recordingEnabled: boolean;
  /** 來源分類標籤（與監控標籤頁無關） */
  tags: string[];
  version: number;
  recordingProfile: RecordingProfile;
  revisionId: string | null;
  revisionNo: number | null;
  connection: { protocol: Protocol; host: string; port: number | null; path: string; query: string | null; username: string | null; hasPassword: boolean; maskedUrl: string } | null;
  vehicleCode: string | null;
  cameraId: string | null;
  location: string | null;
  timestampBasis: 'center' | 'source';
  usage: { tiles: number; tabs: number };
  desiredRecording: boolean;
  actualStatus: ActualStatus;
  deleted?: boolean;
  usedBy?: Array<{ tab_id: string; tab_name: string; tile_id: string; position: number; display_name: string | null }>;
  settingAccepted?: boolean;
};

/** 安全來源選項（不含任何連線資訊）：監控格子選單、歷史查詢 */
export type SourceOption = {
  id: string;
  name: string;
  tags: string[];
  vehicleCode: string | null;
  location: string | null;
  enabled: boolean;
  deleted: boolean;
  state: 'online' | 'offline' | 'unknown' | 'connecting' | 'error' | 'disabled' | 'deleted' | 'media_unavailable';
};

export type SourcePage = { page: number; pageSize: number; total: number; items: VideoSourceItem[] };
/** sort：name／status，加 _desc 反向 */
export type SourceSort = 'name' | 'name_desc' | 'status' | 'status_desc';
export type SourceQuery = { page?: number; pageSize?: number; tags?: string[]; ids?: string[]; sort?: SourceSort };

/** 格子：0–10000 正規化座標（與螢幕像素無關） */
export type Tile = { id: string; position: number; sourceId: string | null; displayName: string | null; x: number; y: number; w: number; h: number; version: number };
export type Tab = { id: string; name: string; position: number; tileCount: number; canvasAspectRatio: number; canvas: number; version: number; tiles: Tile[] };
export type LayoutRectInput = { tileId?: string | null; x: number; y: number; w: number; h: number };


export type StoragePolicy = {
  storageType: 'local' | 'gcs';
  retentionDays: number;
  maxBytes: number | null;
  minFreeBytes: number | null;
  localCacheMaxBytes: number | null;
  highWatermarkPct: number;
  lowWatermarkPct: number;
  gcsBucket: string | null;
  gcsPrefix: string | null;
  compression: { enabled: boolean; codec: 'av1' | 'hevc'; replaceOriginal: boolean; minSavingPct: number; minVmaf: number; maxConcurrency: number };
  autoBudgetBytes: number | null;
  version: number;
};

export type StorageStatus = {
  policy: StoragePolicy;
  totalBytes: number;
  freeBytes: number;
  usedBytes: number;
  budgetBytes: number;
  minFreeBytes: number;
  allowedBytes: number;
  usagePct: number;
  recordingSources: number;
  estimatedBytesPerDay: number | null;
  estimatedDays: number | null;
  earliestAvailableAt: number | null;
  paused: { reason: string } | null;
  measuredAt: number;
  /** GCS bucket 的保護政策（只在 GCS 模式） */
  gcs?: { ok: true; softDeleteDays: number; versioning: boolean; storageClass: string | null } | { ok: false; error: string } | null;
  remoteSegments?: number;
  compression?: { pending: number; kept: number; skipped: number; failed: number; savedBytes: number; avgVmaf: number | null } | null;
};

/** 伺服器實際偵測到的能力；畫面只開放偵測到的選項 */
export type Capabilities = {
  ffmpeg: boolean;
  encoders: { h264: string[]; hevc: string[]; av1: string[] };
  vmaf: boolean;
  vmafTool: 'ffmpeg' | 'cli' | null;
  hwaccels: string[];
  storage: { local: true; gcs: boolean };
  checkedAt: number;
};

/** 即時影像監控初始資料：沒有任何連線資訊 */
export type Bootstrap = { tabs: Tab[]; sources: SourceOption[]; storage: { paused: { reason: string } | null; usagePct: number; recordingSources: number } | null };

export type ConnectionInput = {
  mode: 'fields' | 'url';
  url?: string;
  protocol?: Protocol;
  host?: string;
  port?: number | string | null;
  path?: string;
  username?: string;
  password?: string;
  clearPassword?: boolean;
};

export type LiveSession = { sourceId: string; expiresAt: number; hlsUrl: string; whepUrl: string; status: ActualStatus };
export type SourceTest = { id: string | null; status: 'connecting' | 'ready' | 'failed'; error: string | null; tracks: string[]; maskedUrl: string; expiresAt?: number; hlsUrl: string | null; whepUrl: string | null };

export type TimelineItem = { kind: 'available' | 'gap' | 'expired' | 'failed' | 'recording'; from: number; to: number; protected?: boolean; reason?: string | null };
export type RevisionInfo = { revisionId: string; revisionNo: number; vehicleCode: string | null; cameraId: string | null; location: string | null; validFrom: number; validTo: number | null; timestampBasis: string; maskedUrl: string };
export type Availability = { from: number; to: number; sources: Array<{ sourceId: string; name: string; removed: boolean; timeline: TimelineItem[]; revisions: RevisionInfo[] }> };
export type Manifest = { sourceId: string; name: string; from: number; to: number; expiresAt: number; segments: Array<{ id: string; revisionId: string; start: number; end: number; codec: string | null; timestampBasis: string; url: string }>; timeline: TimelineItem[]; revisions: RevisionInfo[] };
export type Job = { id: string; kind: string; status: 'queued' | 'running' | 'succeeded' | 'failed' | 'cancelled' | 'expired'; progress: number; error: string | null; result: Record<string, unknown> | null; expiresAt: number | null; downloadUrl: string | null; note: string | null };

async function send<T>(method: string, path: string, body?: unknown, signal?: AbortSignal): Promise<T> {
  const response = await fetch(`${apiBase()}/video${path}`, {
    method,
    headers: { Accept: 'application/json', ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}) },
    body: body !== undefined ? JSON.stringify(body) : undefined,
    signal,
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const rawMsg = typeof data.message === 'string' ? data.message : Array.isArray(data.message) ? data.message.join(i18n.t('common.listSeparator')) : data.message?.message;
    const translated = rawMsg ? translateVideoBackendText(rawMsg) : '';
    const error = new ApiError(response.status === 403 ? (rawMsg === 'Forbidden resource' || !rawMsg ? i18n.t('video.forbidden') : translated) : translated || `HTTP ${response.status}`, response.status);
    (error as ApiError & { body?: unknown }).body = data;
    throw error;
  }
  return data as T;
}

const v = (path: string, params?: Record<string, string | number | boolean | undefined | null>, signal?: AbortSignal) => getJson<never>(`/video${path}`, params, signal);

export const videoApi = {
  bootstrap: (signal?: AbortSignal) => v('/bootstrap', undefined, signal) as Promise<Bootstrap>,
  tabs: (signal?: AbortSignal) => v('/tabs', undefined, signal) as Promise<Tab[]>,
  createTab: (body: { name: string; tiles: LayoutRectInput[]; canvasAspectRatio: number }) => send<Tab>('POST', '/tabs', body),
  updateTab: (id: string, body: { name: string; expectedVersion: number }) => send<Tab>('PATCH', `/tabs/${id}`, body),
  saveLayout: (id: string, body: { expectedVersion: number; name?: string; canvasAspectRatio?: number; tiles: LayoutRectInput[] }) => send<Tab>('PUT', `/tabs/${id}/layout`, body),
  bindTile: (tabId: string, tileId: string, body: { expectedVersion: number; sourceId: string | null }) => send<Tab>('PATCH', `/tabs/${tabId}/tiles/${tileId}/source`, body),
  deleteTab: (id: string, version: number) => send<{ deleted: boolean }>('DELETE', `/tabs/${id}?expectedVersion=${version}`),
  reorderTabs: (ids: string[]) => send<Tab[]>('POST', '/tabs/reorder', { ids }),
  duplicateTab: (id: string) => send<Tab>('POST', `/tabs/${id}/duplicate`),
  sources: (query: SourceQuery, signal?: AbortSignal) =>
    v('/sources', { page: query.page, pageSize: query.pageSize, tags: query.tags?.length ? query.tags.join(',') : undefined, ids: query.ids?.length ? query.ids.join(',') : undefined, sort: query.sort }, signal) as Promise<SourcePage>,
  sourceTags: (signal?: AbortSignal) => v('/source-tags', undefined, signal) as Promise<Array<{ tag: string; count: number }>>,
  sourceOptions: (includeDeleted = false, signal?: AbortSignal) => v('/source-options', { includeDeleted: includeDeleted || undefined }, signal) as Promise<{ items: SourceOption[]; total: number; timeZone: string }>,
  source: (id: string) => v(`/sources/${id}`) as Promise<VideoSourceItem>,
  createSource: (body: Record<string, unknown>) => send<VideoSourceItem>('POST', '/sources', body),
  updateSource: (id: string, body: Record<string, unknown>) => send<VideoSourceItem>('PATCH', `/sources/${id}`, body),
  setSourceEnabled: (id: string, body: { expectedVersion: number; enabled: boolean }) => send<VideoSourceItem>('PATCH', `/sources/${id}/enabled`, body),
  duplicateSource: (id: string, body: { expectedVersion: number; requestId: string }) => send<VideoSourceItem>('POST', `/sources/${id}/duplicate`, body),
  deleteImpact: (id: string) => v(`/sources/${id}/delete-impact`) as Promise<{ sourceId: string; name: string; tabs: number; tiles: number; stopsRecording: boolean }>,
  deleteSource: (id: string, version: number) => send<{ deleted: boolean }>('DELETE', `/sources/${id}?expectedVersion=${version}`),
  createTest: (body: { connection?: ConnectionInput; sourceId?: string }) => send<SourceTest>('POST', '/source-tests', body),
  getTest: (id: string) => v(`/source-tests/${id}`) as Promise<SourceTest>,
  deleteTest: (id: string) => send<{ deleted: boolean }>('DELETE', `/source-tests/${id}`),
  liveSession: (sourceId: string) => send<LiveSession>('POST', `/sources/${sourceId}/live-sessions`),
  storageStatus: (signal?: AbortSignal) => v('/storage-status', undefined, signal) as Promise<StorageStatus>,
  capabilities: () => v('/capabilities') as Promise<Capabilities>,
  updateStoragePolicy: (body: Record<string, unknown>) => send<StorageStatus>('PUT', '/storage-policy', body),
  availability: (sourceIds: string[], from: number, to: number, signal?: AbortSignal) => v('/recordings/availability', { sourceIds: sourceIds.join(','), from, to }, signal) as Promise<Availability>,
  sourceCandidates: (vehicleCode: string, from: number, to: number, signal?: AbortSignal) => v('/recordings/source-candidates', { vehicleCode, from, to }, signal) as Promise<{ items: Array<{ id: string; name: string }> }>,
  calendar: (sourceIds: string[], from: number, to: number, timeZone: string, signal?: AbortSignal) => v('/recordings/calendar', { sourceIds: sourceIds.join(','), from, to, timeZone }, signal) as Promise<{ days: string[] }>,
  playback: (body: { sourceIds: string[]; from: number; to: number }, signal?: AbortSignal) => send<{ from: number; to: number; expiresAt: number; sessions: Array<{ sourceId: string; name: string; manifestUrl: string }> }>('POST', '/playback-sessions', body, signal),
  manifest: async (url: string, signal?: AbortSignal): Promise<Manifest> => {
    const response = await fetch(url.startsWith('http') ? url : `${apiBase().replace(/\/syncdrive-api$/, '')}${url}`, { signal });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new ApiError(data.message || `HTTP ${response.status}`, response.status);
    return data as Manifest;
  },
  createExport: (body: { sourceId: string; from: number; to: number }) => send<Job>('POST', '/exports', body),
  job: (id: string) => v(`/jobs/${id}`) as Promise<Job>,
  deletePreview: (body: { sourceIds: string[]; from: number; to: number }) => send<{ segments: number; bytes: number; protectedSegments: number; note: string }>('POST', '/recordings/delete-preview', body),
  deleteRecordings: (body: { sourceIds: string[]; from: number; to: number; confirm: true }) => send<Job>('POST', '/recordings/deletions', body),
  protect: (body: { sourceIds: string[]; from: number; to: number; until: number | null }) => send<{ updated: number }>('POST', '/recordings/protect', body),
};

/** 後端回的相對網址（/syncdrive-api/...）轉成瀏覽器可用的完整網址 */
export function mediaUrl(path: string) {
  return path.startsWith('http') ? path : `${apiBase().replace(/\/syncdrive-api$/, '')}${path}`;
}

export function formatBytes(bytes: number | null | undefined) {
  if (bytes === null || bytes === undefined || !Number.isFinite(bytes)) return i18n.t('video.unknown');
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let value = bytes;
  let i = 0;
  while (value >= 1024 && i < units.length - 1) {
    value /= 1024;
    i += 1;
  }
  return `${value >= 100 || i === 0 ? Math.round(value) : value.toFixed(1)} ${units[i]}`;
}
