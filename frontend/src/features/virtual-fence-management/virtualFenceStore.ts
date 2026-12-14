import i18n from '../../i18n';
import type { MapAreaObject } from '../map-editor/types/area';
import { collectTrackSegments, verticesFromCoverageTracks } from './fenceModel';
import {
  VIRTUAL_FENCE_KIND,
  VIRTUAL_FENCE_PURPOSE,
  type FenceDraft,
  type FenceVertex,
  type VirtualFence,
} from './types';

/**
 * 虛擬圍籬存在後端（BUG-002）。
 *
 * 以前只存在瀏覽器 localStorage，換電腦、換帳號就看不到，也沒有稽核紀錄。
 * 舊資料在第一次開頁時上傳一次；上傳成功就把這台電腦的舊資料刪掉。
 */
const API = '/syncdrive-api/virtual-fences';
/** 舊版存在瀏覽器的 key，只用來一次性上傳 */
const LEGACY_STORAGE_PREFIX = 'syncdrive_vtms_virtual_fences:';

function legacyKey(mapId: string): string {
  return `${LEGACY_STORAGE_PREFIX}${mapId}`;
}

async function readJson<T>(response: Response): Promise<T> {
  const body = (await response.json().catch(() => null)) as (T & { message?: string | string[] }) | null;
  if (!response.ok) {
    const message = Array.isArray(body?.message) ? body.message.join(i18n.t('common.listSeparator')) : body?.message;
    const error = new Error(message || `HTTP ${response.status}`) as Error & { status?: number };
    error.status = response.status;
    throw error;
  }
  return body as T;
}

function parseVertices(raw: unknown): FenceVertex[] {
  if (!Array.isArray(raw)) return [];
  const out: FenceVertex[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const x = Number((item as { x?: unknown }).x);
    const y = Number((item as { y?: unknown }).y);
    if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
    out.push({ x, y });
  }
  return out;
}

function isVirtualFence(value: unknown): value is VirtualFence {
  if (!value || typeof value !== 'object') return false;
  const row = value as Partial<VirtualFence>;
  return (
    row.kind === VIRTUAL_FENCE_KIND
    && typeof row.id === 'string'
    && typeof row.name === 'string'
    && Array.isArray(row.coverage)
    && !String(row.id).startsWith('vf-seed-')
  );
}

function normalizeFence(
  f: VirtualFence,
  mapId: string,
  tracks: ReturnType<typeof collectTrackSegments>,
): VirtualFence {
  let vertices = parseVertices(f.vertices);
  if (vertices.length < 3 && f.coverage.length > 0) {
    vertices = verticesFromCoverageTracks(tracks, f.coverage);
  }
  return {
    ...f,
    kind: VIRTUAL_FENCE_KIND,
    purpose: VIRTUAL_FENCE_PURPOSE,
    mapId,
    enterBehaviors: Array.isArray(f.enterBehaviors) ? f.enterBehaviors : [],
    leaveBehaviors: Array.isArray(f.leaveBehaviors) ? f.leaveBehaviors : [],
    coverage: f.coverage.map((c) => ({
      trackId: String(c.trackId),
      label: String(c.label),
    })),
    vertices,
  };
}

function sortFences(fences: VirtualFence[]): VirtualFence[] {
  return [...fences].sort((a, b) => a.name.localeCompare(b.name, 'zh-Hant', { numeric: true }));
}

function newId(): string {
  return `vf-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

async function putFence(mapId: string, fence: VirtualFence, expectedRevision?: string): Promise<VirtualFence> {
  const response = await fetch(`${API}/${encodeURIComponent(fence.id)}`, {
    method: 'PUT',
    credentials: 'include',
    headers: { 'content-type': 'application/json' },
    // expected_revision：當初讀到的版本，期間有別人存過後端回 409，不覆蓋（BUG-075）
    body: JSON.stringify({ map_id: mapId, fence, expected_revision: expectedRevision }),
  });
  return (await readJson<{ fence: VirtualFence }>(response)).fence;
}

/** 讀出這台電腦舊版存的圍籬（已剔除 vf-seed-* 示範資料） */
function readLegacyFences(mapId: string): VirtualFence[] {
  try {
    const raw = localStorage.getItem(legacyKey(mapId));
    if (!raw) return [];
    const parsed = JSON.parse(raw) as { fences?: unknown };
    return (Array.isArray(parsed.fences) ? parsed.fences : []).filter(isVirtualFence);
  } catch {
    return [];
  }
}

function writeLegacyFences(mapId: string, fences: VirtualFence[]): void {
  try {
    if (fences.length === 0) localStorage.removeItem(legacyKey(mapId));
    else localStorage.setItem(legacyKey(mapId), JSON.stringify({ version: 2, mapId, fences }));
  } catch {
    /* ignore */
  }
}

export type LoadFencesResult = {
  fences: VirtualFence[];
  /** 這次上傳成功的舊資料筆數 */
  uploaded: number;
  /** 還留在這台電腦、沒能上傳的筆數（多半是沒有新增權限） */
  pending: number;
};

/**
 * 載入指定地圖的虛擬圍籬。
 * 這台電腦若還有舊版存的圍籬，系統裡沒有的就上傳；已在系統裡的以系統為準。
 */
export async function loadVirtualFences(mapId: string, areas: MapAreaObject[]): Promise<LoadFencesResult> {
  const tracks = collectTrackSegments(areas);
  const query = new URLSearchParams({ map_id: mapId });
  const { items } = await readJson<{ items: VirtualFence[] }>(
    await fetch(`${API}?${query.toString()}`, { credentials: 'include' }),
  );
  const fences = items.filter(isVirtualFence).map((f) => normalizeFence(f, mapId, tracks));

  const known = new Set(fences.map((f) => f.id));
  const legacy = readLegacyFences(mapId);
  const left: VirtualFence[] = [];
  let uploaded = 0;
  for (const fence of legacy) {
    if (known.has(fence.id)) continue;
    try {
      const saved = await putFence(mapId, normalizeFence({ ...fence, mapId }, mapId, tracks));
      fences.push(normalizeFence(saved, mapId, tracks));
      uploaded += 1;
    } catch {
      left.push(fence);
    }
  }
  if (legacy.length > 0) writeLegacyFences(mapId, left);
  return { fences: sortFences(fences), uploaded, pending: left.length };
}

export async function upsertVirtualFence(
  mapId: string,
  fences: VirtualFence[],
  fenceId: string | null,
  draft: FenceDraft,
): Promise<{ fences: VirtualFence[]; fenceId: string }> {
  const existing = fenceId ? fences.find((f) => f.id === fenceId) : undefined;
  const id = existing?.id ?? newId();
  const body: VirtualFence = {
    ...(existing ?? {}),
    kind: VIRTUAL_FENCE_KIND,
    purpose: VIRTUAL_FENCE_PURPOSE,
    id,
    mapId,
    name: draft.name.trim() || existing?.name || i18n.t('mapFenceExt.fence.unnamedFence'),
    enabled: draft.enabled,
    coverage: draft.coverage.map((c) => ({ ...c })),
    vertices: draft.vertices.map((v) => ({ ...v })),
    enterBehaviors: [...draft.enterBehaviors],
    leaveBehaviors: [...draft.leaveBehaviors],
    speedLimitKmh: draft.speedLimitKmh,
    updatedAt: Date.now(),
  };
  const saved = await putFence(mapId, body, existing?.revision);
  const merged: VirtualFence = { ...body, ...saved, vertices: body.vertices };
  const next = existing ? fences.map((f) => (f.id === id ? merged : f)) : [...fences, merged];
  return { fences: sortFences(next), fenceId: id };
}

export async function deleteVirtualFence(fences: VirtualFence[], fenceId: string): Promise<VirtualFence[]> {
  await readJson(
    await fetch(`${API}/${encodeURIComponent(fenceId)}`, { method: 'DELETE', credentials: 'include' }),
  );
  return fences.filter((f) => f.id !== fenceId);
}
