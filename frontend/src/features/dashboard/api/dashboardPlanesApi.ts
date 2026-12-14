import { getDataSourceById } from '../store/useDataSourceStore';
import { resolveBrowserApiBaseUrl } from '../../../lib/browserApiBase';
import type { DashboardPlane } from '../types';

/**
 * 圖台版面與模組頁面對應的後端存取
 * （TP13C §1.4 介面資源 · dashboard_planes、module_dashboard_pages）。
 *
 * <strong>為什麼要搬離 localStorage。</strong>版面原本只存在瀏覽器
 * <code>syncdrive_dashboard_planes</code>：換一台電腦或清一次快取就沒了，匯入匯出也
 * 只是讀寫本機 JSON，沒有任何伺服器端版本紀錄。營運全景圖台是規範要求的核心功能，
 * 版面屬於系統資產。模組頁面對應更是<strong>系統配置而非個人偏好</strong>——管理者
 * 設定好之後，所有操作人員看到的模組頁面必須一致。
 *
 * <strong>localStorage 沒有拿掉，改當離線快取。</strong>圖台編輯器是重度互動介面
 * （拖曳、縮放每秒數十次），每一次都打後端不切實際；後端連不上時畫面也必須能開。
 * 所以後端是真相，快取只負責讓畫面不空白。
 */

type DashboardPlaneRow = {
  planeId: string;
  name: string;
  width: number;
  height: number;
  viewportMode?: string | null;
  elements?: unknown;
  dataSettings?: { sourceMap?: Record<string, string> } | null;
  isTemplate?: boolean | null;
  version?: number | null;
  createdAt?: number | null;
  updatedAt?: number | null;
};

/** 後端存檔版面後發出的失效標籤（backend dashboard-plane.service.ts DASHBOARD_PLANES_TAG） */
export const DASHBOARD_PLANES_TAG = 'table:dashboard_planes';

export type ModuleDashboardPageRow = {
  /** 送出時放前端的頁面識別碼；後端存進 pageKey，不是 uuid 主鍵 */
  id: string;
  moduleId: string;
  label: string;
  planeId: string;
  sortOrder?: number | null;
  createdAt?: number | null;
};

function backendUrl(): string {
  return resolveBrowserApiBaseUrl(getDataSourceById('default-internal')?.backendUrl);
}

const PLANES = 'syncdrive-api/dashboard/planes';
const PAGES = 'syncdrive-api/dashboard/module-pages';

/**
 * 後端列 → 前端版面。
 *
 * <code>planeId</code> 就是前端原本的 <code>id</code>：模組頁面對應、側欄導覽綁的都是
 * 這個值，換到資料庫之後那些綁定必須繼續有效，所以它是對外身分，uuid 只是內部主鍵。
 */
function toPlane(row: DashboardPlaneRow): DashboardPlane {
  return {
    id: row.planeId,
    name: row.name,
    width: row.width,
    height: row.height,
    viewportMode:
      row.viewportMode === 'fit-width' ? 'fit-width' : 'fixed-scale',
    elements: Array.isArray(row.elements) ? (row.elements as DashboardPlane['elements']) : [],
    ...(row.dataSettings?.sourceMap ? { dataSettings: { sourceMap: { ...row.dataSettings.sourceMap } } } : {}),
    createdAt: row.createdAt ?? Date.now(),
    updatedAt: row.updatedAt ?? Date.now(),
    ...(typeof row.version === 'number' ? { serverVersion: row.version } : {}),
  } as DashboardPlane;
}

function toRow(plane: DashboardPlane): DashboardPlaneRow {
  return {
    planeId: plane.id,
    name: plane.name,
    width: plane.width,
    height: plane.height,
    viewportMode: plane.viewportMode ?? 'fixed-scale',
    elements: plane.elements ?? [],
    // 一律送出（沒有就是空的），讓「清掉選擇」也能存回伺服器
    dataSettings: { sourceMap: { ...(plane.dataSettings?.sourceMap ?? {}) } },
  };
}

/**
 * 上次從伺服器讀到（或存回來）的版面與版本；null＝這個分頁還沒成功讀過伺服器。
 *
 * <strong>沒讀過伺服器就不整批存。</strong>以前後端空的時候會把瀏覽器暫存整批送上去，
 * 換資料庫或刪過的版面會從別台瀏覽器「復活」（BUG-050）。現在整批存只帶讀過的版面
 * 與版本：伺服器上有人改過、或別人剛新增的，後端回 409 不覆蓋；也只會刪掉讀過的版面。
 */
let knownServerVersions: Map<string, number> | null = null;

function rememberServerPlanes(rows: DashboardPlaneRow[]): void {
  knownServerVersions = new Map(rows.map((row) => [row.planeId, row.version ?? 0]));
}

export function hasLoadedServerPlanes(): boolean {
  return knownServerVersions !== null;
}

export async function fetchDashboardPlanes(): Promise<DashboardPlane[]> {
  const res = await fetch(`${backendUrl()}/${PLANES}`);
  if (!res.ok) throw new Error(`圖台版面載入失敗（${res.status}）`);
  const rows = (await res.json()) as DashboardPlaneRow[];
  if (!Array.isArray(rows)) return [];
  rememberServerPlanes(rows);
  return rows.map(toPlane);
}

/**
 * 整批存：送進去的清單是讀過的版面的完整結果；讀過但沒送的會被刪除。
 * 這個分頁還沒讀過伺服器就不送（回傳 false），避免拿暫存蓋掉伺服器。
 */
export async function saveDashboardPlanes(
  planes: DashboardPlane[],
): Promise<boolean> {
  const known = knownServerVersions;
  if (!known) return false;
  const res = await fetch(`${backendUrl()}/${PLANES}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      items: planes.map((plane) => ({
        ...toRow(plane),
        ...(known.has(plane.id) ? { expectedVersion: known.get(plane.id) } : {}),
      })),
      knownIds: [...known.keys()],
    }),
  });
  if (res.status === 409) throw new Error('圖台版面已被其他人修改，請重新整理後再改（你這次的修改沒有存）');
  if (!res.ok) throw new Error(`圖台版面儲存失敗（${res.status}）`);
  const rows = (await res.json().catch(() => null)) as DashboardPlaneRow[] | null;
  if (Array.isArray(rows)) rememberServerPlanes(rows);
  return true;
}

/**
 * 只存一張版面（其他版面不受影響）。帶讀到的版本做樂觀鎖：伺服器上的版本已經不同就回
 * 409，代表讀取之後有人存過，這次不覆蓋。
 */
export async function saveDashboardPlane(plane: DashboardPlane): Promise<DashboardPlane> {
  const res = await fetch(`${backendUrl()}/${PLANES}/${encodeURIComponent(plane.id)}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      ...toRow(plane),
      ...(typeof plane.serverVersion === 'number' ? { expectedVersion: plane.serverVersion } : {}),
    }),
  });
  if (res.status === 409) throw new Error(`版面「${plane.name}」已被其他人更新，請重新載入`);
  if (!res.ok) throw new Error(`版面「${plane.name}」儲存失敗（${res.status}）`);
  const row = (await res.json()) as DashboardPlaneRow;
  knownServerVersions?.set(row.planeId, row.version ?? 0);
  return toPlane(row);
}

export async function fetchModuleDashboardPages(): Promise<ModuleDashboardPageRow[]> {
  const res = await fetch(`${backendUrl()}/${PAGES}`);
  if (!res.ok) throw new Error(`模組頁面對應載入失敗（${res.status}）`);
  const rows = (await res.json()) as (ModuleDashboardPageRow & { pageKey?: string })[];
  if (!Array.isArray(rows)) return [];
  /**
   * 對外身分取 <code>pageKey</code>，不是資料庫 uuid。
   *
   * 側欄導覽的 view 識別是 <code>mdp:{id}</code>，那個值散在畫面狀態與使用者當下的
   * 導覽位置裡；往返一次若被換成 uuid，正在看的頁面就會對不上。
   */
  return rows.map((row) => ({ ...row, id: row.pageKey ?? row.id }));
}

export async function saveModuleDashboardPages(
  items: ModuleDashboardPageRow[],
): Promise<void> {
  const res = await fetch(`${backendUrl()}/${PAGES}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ items }),
  });
  if (!res.ok) throw new Error(`模組頁面對應儲存失敗（${res.status}）`);
}
