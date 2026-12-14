/**
 * 登出、換帳號登入時清掉瀏覽器裡的業務資料快取（BUG-084）。
 *
 * 儀表板、地圖、載具定義、資料來源等都以後端為準，瀏覽器只是快取；
 * 不清的話，同一台電腦換人登入（例如控制室共用電腦），權限較低的人會看到前一位的資料，
 * 空資料庫時還會被前端回寫到後端（BUG-050）。
 *
 * 只清業務資料；語系、縮放、側欄收合這類純介面偏好保留。
 */

/** 整個 key 清掉 */
const SESSION_DATA_KEYS = [
  'syncdrive_dashboard_planes',
  'syncdrive_dashboard_layout_seed',
  'syncdrive_vtms_module_dashboard_pages',
  'syncdrive_vehicle_definitions',
  'syncdrive_vehicle_definitions_legacy',
  'syncdrive_datasources',
  'syncdrive-map-library-v1',
  'syncdrive-map-revisions-v1',
  'syncdrive_vtms_pending_schedule_adjust',
  'syncdrive_vtms_demo_account',
  'syncdrive_vtms_admin_mode',
  'syncdrive_vtms_module_add_mode',
  'syncdrive_dashboard_plane_scale_lock',
] as const

/** 以這些開頭的 key 都清掉 */
const SESSION_DATA_PREFIXES = [
  'syncdrive-map-draft:',
  'syncdrive-map-official:',
  'syncdrive-vehicles-',
] as const

/** 上一位登入者；換人登入時據此判斷要不要清 */
export const LAST_ACCOUNT_KEY = 'syncdrive_last_account'

export function isSessionDataKey(key: string): boolean {
  return (SESSION_DATA_KEYS as readonly string[]).includes(key)
    || SESSION_DATA_PREFIXES.some((prefix) => key.startsWith(prefix))
}

export function clearSessionDataCache(storage: Storage = window.localStorage): number {
  const keys: string[] = []
  try {
    for (let i = 0; i < storage.length; i++) {
      const key = storage.key(i)
      if (key && isSessionDataKey(key)) keys.push(key)
    }
    for (const key of keys) storage.removeItem(key)
  } catch {
    /* private mode / quota */
  }
  try {
    window.sessionStorage.clear()
  } catch {
    /* ignore */
  }
  return keys.length
}

/**
 * 記下這次登入的帳號；回傳 true 表示跟上一位不同（呼叫端要清快取並重新載入）。
 * 沒有上一位紀錄（第一次登入或舊版留下的快取）也算不同：快取來源不明，一律清。
 */
export function rememberAccount(accountId: string, storage: Storage = window.localStorage): boolean {
  let previous: string | null = null
  try {
    previous = storage.getItem(LAST_ACCOUNT_KEY)
    storage.setItem(LAST_ACCOUNT_KEY, accountId)
  } catch {
    return false
  }
  return previous !== accountId
}
