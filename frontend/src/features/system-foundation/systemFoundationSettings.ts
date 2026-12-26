export type LocaleSettings = {
  uiLocale: 'zh-TW' | 'en-US'
  timeZone: string
}

export type NtpSettings = {
  primaryServer: string
  backupServer: string
  syncInterval: '15m' | '1h' | '6h' | '12h' | '24h'
  maxDriftMs: number
  lastSyncAt: string | null
  currentOffsetMs: number | null
}

export type SslSettings = {
  allowTls11: boolean
  allowTls12: boolean
  allowTls13: boolean
  cipherSuite: 'high' | 'compatible' | 'legacy'
}

export type SecurityTimeoutAction = 'auto_reject' | 'auto_approve' | 'escalate'

export type SecuritySettings = {
  dualConfirmEnabled: boolean
  auditorRoleIds: string[]
  approvalValidityMinutes: 5 | 15 | 30 | 60 | 120
  timeoutAction: SecurityTimeoutAction
}

export type MqttAuthMode = 'mtls' | 'tls_userpass' | 'plain'

export type MqttQos = 0 | 1 | 2

export type MqttSettings = {
  brokerHost: string
  brokerPort: number
  authMode: MqttAuthMode
  qos: MqttQos
  clientIdPrefix: string
  keepaliveSeconds: number
  username: string
  password: string
}

export type AuditorRoleOption = {
  id: string
  name: string
}

export type GlobalParamSettings = {
  /** 車輛最高設計車速（km/h）：降級限速、虛擬圍籬速限、解除後恢復車速的上限（BUG-036） */
  vehicleMaxSpeedKmh: number
  defaultVehicleSpeedLimitKmh: number
  tripDelayToleranceSeconds: number
  tripMajorDelaySeconds: number
  /** 停用控制點：路網拓撲不顯示，訂單不帶 payload.nodes */
  controlPointsDisabled: boolean
}

export type SystemFoundationSettings = {
  locale: LocaleSettings
  ntp: NtpSettings
  ssl: SslSettings
  security: SecuritySettings
  mqtt: MqttSettings
  globalParams: GlobalParamSettings
  /** 後端版本；儲存時原樣帶回，別人先存過就回 409（BUG-075） */
  revision?: string
  /** 後端實際狀態（唯讀）：校時量測結果、實際使用的車輛通訊連線（BUG-008） */
  runtime?: {
    ntp: { server: string | null; lastSyncAt: string | null; offsetMs: number | null; lastAttemptAt: string | null; lastError: string | null }
    mqtt: { host: string; port: number; reachable: boolean; checkedAt: string }
  }
}

export type FoundationSectionId =
  | 'locale'
  | 'ntp'
  | 'dataRetention'
  | 'backup'
  | 'ssl'
  | 'security'
  | 'mqtt'
  | 'globalParams'
  | 'operation'
  | 'version'

export const FOUNDATION_SECTIONS: Array<{
  id: FoundationSectionId
  /** i18n key under systemFoundation.sections.* */
  labelKey: FoundationSectionId
}> = [
  { id: 'locale', labelKey: 'locale' },
  { id: 'ntp', labelKey: 'ntp' },
  { id: 'dataRetention', labelKey: 'dataRetention' },
  { id: 'backup', labelKey: 'backup' },
  { id: 'ssl', labelKey: 'ssl' },
  { id: 'security', labelKey: 'security' },
  { id: 'mqtt', labelKey: 'mqtt' },
  { id: 'globalParams', labelKey: 'globalParams' },
  { id: 'operation', labelKey: 'operation' },
  { id: 'version', labelKey: 'version' },
]

export const UI_LOCALE_OPTIONS = [
  { value: 'zh-TW' as const, label: '繁體中文' },
  { value: 'en-US' as const, label: 'English' },
]

export const TIME_ZONE_OPTIONS = [
  { value: 'Asia/Taipei', label: 'UTC+08:00 (台北、北京、新加坡)' },
  { value: 'Asia/Tokyo', label: 'UTC+09:00 (東京、首爾)' },
  { value: 'UTC', label: 'UTC+00:00 (世界協調時間)' },
  { value: 'America/Los_Angeles', label: 'UTC-08:00 (洛杉磯)' },
  { value: 'America/New_York', label: 'UTC-05:00 (紐約)' },
  { value: 'Europe/London', label: 'UTC+00:00 / +01:00 (倫敦)' },
]

export const INTERVAL_OPTIONS = [
  { value: '15m' as const, label: '每 15 分鐘' },
  { value: '1h' as const, label: '每 1 小時' },
  { value: '6h' as const, label: '每 6 小時' },
  { value: '12h' as const, label: '每 12 小時' },
  { value: '24h' as const, label: '每 24 小時' },
]

export const CIPHER_SUITE_OPTIONS = [
  {
    value: 'high' as const,
    label: 'High Security (ECDHE-ECDSA-AES256-GCM-SHA384, CHACHA20)',
  },
  {
    value: 'compatible' as const,
    label: 'Compatible (ECDHE-RSA-AES128-GCM-SHA256)',
  },
  {
    value: 'legacy' as const,
    label: 'Legacy (AES128-SHA)',
  },
]

/** 權限模組尚未上線前的審核角色選項 */
export const AUDITOR_ROLE_OPTIONS: AuditorRoleOption[] = [
  { id: 'admin', name: 'Admin' },
  { id: 'operator', name: 'Operator' },
  { id: 'supervisor', name: 'Supervisor' },
  { id: 'luna', name: 'Luna' },
]

export const APPROVAL_VALIDITY_OPTIONS = [
  { value: '5', label: '5 分鐘' },
  { value: '15', label: '15 分鐘' },
  { value: '30', label: '30 分鐘' },
  { value: '60', label: '60 分鐘' },
  { value: '120', label: '120 分鐘' },
]

export const TIMEOUT_ACTION_OPTIONS = [
  { value: 'auto_reject' as const, label: '自動駁回請求' },
  { value: 'auto_approve' as const, label: '自動核准請求' },
  { value: 'escalate' as const, label: '升級至更高權限審核' },
]

export const MQTT_AUTH_MODE_OPTIONS = [
  {
    value: 'mtls' as const,
    label: 'mTLS 雙向證書簽章認證 (推薦最高安全階級)',
  },
  {
    value: 'tls_userpass' as const,
    label: 'TLS + 帳密認證',
  },
  {
    value: 'plain' as const,
    label: '明文連線（僅內網測試）',
  },
]

export const MQTT_QOS_OPTIONS = [
  { value: '0', label: 'QoS 0 - 最多交付一次' },
  { value: '1', label: 'QoS 1 - 至少交付一次 (At least once - 推薦)' },
  { value: '2', label: 'QoS 2 - 恰好交付一次' },
]

type TranslateFn = (key: string, opts?: Record<string, unknown>) => string

const TZ_KEY_MAP: Record<string, string> = {
  'Asia/Taipei': 'Asia_Taipei',
  'Asia/Hong_Kong': 'Asia_Hong_Kong',
  'Asia/Tokyo': 'Asia_Tokyo',
  UTC: 'UTC',
  'America/Los_Angeles': 'America_Los_Angeles',
  'America/New_York': 'America_New_York',
  'Europe/London': 'Europe_London',
}

export function getTimeZoneOptions(t: TranslateFn) {
  return TIME_ZONE_OPTIONS.map((opt) => ({
    value: opt.value,
    label: t(`systemFoundationExt.timeZones.${TZ_KEY_MAP[opt.value] ?? opt.value}`, {
      defaultValue: opt.label,
    }),
  }))
}

export function getIntervalOptions(t: TranslateFn) {
  return INTERVAL_OPTIONS.map((opt) => ({
    value: opt.value,
    label: t(`systemFoundationExt.intervals.${opt.value}`, {
      defaultValue: opt.label,
    }),
  }))
}

export function getApprovalValidityOptions(t: TranslateFn) {
  return APPROVAL_VALIDITY_OPTIONS.map((opt) => ({
    value: opt.value,
    label: t(`systemFoundationExt.approvalValidity.${opt.value}`, {
      defaultValue: opt.label,
    }),
  }))
}

export function getTimeoutActionOptions(t: TranslateFn) {
  return TIMEOUT_ACTION_OPTIONS.map((opt) => ({
    value: opt.value,
    label: t(`systemFoundationExt.timeoutActions.${opt.value}`, {
      defaultValue: opt.label,
    }),
  }))
}

export function getMqttAuthModeOptions(t: TranslateFn) {
  return MQTT_AUTH_MODE_OPTIONS.map((opt) => ({
    value: opt.value,
    label: t(`systemFoundationExt.mqttAuthModes.${opt.value}`, {
      defaultValue: opt.label,
    }),
  }))
}

export function getMqttQosOptions(t: TranslateFn) {
  return MQTT_QOS_OPTIONS.map((opt) => ({
    value: opt.value,
    label: t(`systemFoundationExt.mqttQos.${opt.value}`, {
      defaultValue: opt.label,
    }),
  }))
}

const BACKEND_EXACT_EN: Record<string, string> = {
  '營運資料與各項紀錄': 'Operational data and system records',
  '接收車輛回報、下發訂單': 'Receives vehicle telemetry and dispatches orders',
  '操作畫面與外部介接': 'Operator console and external API gateway',
  '車輛最新位置與狀態': 'Latest vehicle positions and status',
  '正常連線': 'Connected',
  '連線失敗': 'Connection failed',
  '一般運行歷史': 'Vehicle Run History',
  '歷史降級回放': 'Degraded Replay History',
  '原始遙測歷史': 'Raw Telemetry History',
  '其他大量紀錄': 'Other High-Volume Logs',
  '事件紀錄': 'Event Records',
  '清除後該期間無法完整回放；系統會留下「已依保留政策清除」缺段。':
    'Full replay for cleared periods will be unavailable; a "cleared by retention policy" gap marker is recorded.',
  '只處理已結束的回放 Session；進行中 Session 與仍被引用的地圖快照會保留。':
    'Only completed replay sessions are cleared; active sessions and referenced map snapshots are kept.',
  '清除後無法查詢該期間原始遙測；最新車輛狀態快照不受影響。':
    'Raw telemetry for cleared periods cannot be queried; latest vehicle snapshots are unaffected.',
  '只清理已完成的指令與已釋放的路口紀錄；事件紀錄、操作及安全稽核不在範圍內。':
    'Only completed commands and released intersection records are cleared; events and audit logs are excluded.',
  '只清除已人工確認的事件；清除後歷史事件與事件報表查不到該期間的已確認事件（含確認紀錄）。待確認事件一律保留在事件管理清單的待確認標籤；操作、權限與登入稽核不受影響。':
    'Only acknowledged events are cleared; unacknowledged events remain in the Pending list, and audit logs are unaffected.',
  '資料表、索引及 TOAST 大型欄位': 'Tables, indexes, and TOAST large columns',
  '包含表、索引與大型欄位': 'Includes tables, indexes, and large columns',
  '後端容器／主機檔案系統容量無法取得；不是瀏覽器磁碟。':
    'Backend container/host filesystem capacity unavailable; not browser disk.',
  '此數值是後端容器／主機檔案系統；除非明確共用掛載點，不代表 PostgreSQL 資料卷。':
    'Reflects backend container/host filesystem; does not represent PostgreSQL volume unless sharing a mount.',
  '不是瀏覽器磁碟': 'Not browser disk space',
  'PostgreSQL 未提供資料卷可用空間；不以後端或瀏覽器磁碟冒充。':
    'PostgreSQL does not expose volume free space; not substituted with backend or browser disk.',
  '不以其他磁碟冒充': 'Not substituted with another disk',
  '概況筆數來自 PostgreSQL 統計估算；預覽才執行條件內精確計數。':
    'Overview row counts use PostgreSQL planner estimates; exact filtered counts run on preview.',
  '錄製中區段本身、最新狀態、主檔與未完成訂單':
    'Active recording segments, latest status, master records, and unfinished orders',
  'recording Session、仍被引用的地圖快照':
    'Active recording sessions and referenced map snapshots',
  '操作、權限與登入稽核': 'Operation, permission, and authentication audit logs',
  '未完成指令、持有中路權、事件紀錄、操作稽核、清理稽核':
    'Pending commands, active intersection locks, event records, operation audits, and cleanup audits',
  '保留單位要是小時或天': 'Retention unit must be hour or day',
  '不支援的資料類別': 'Unsupported data category',
  '清理結束時間無效或晚於目前時間': 'Cleanup end time is invalid or in the future',
  '清理開始時間必須早於結束時間': 'Cleanup start time must be earlier than end time',
  '載具篩選無效': 'Invalid vehicle filter',
  '清理預覽不存在': 'Cleanup preview not found',
  '只能執行自己建立的清理預覽': 'You can only execute cleanup previews you created',
  '清理預覽已過期，請重新預覽': 'Cleanup preview expired; please preview again',
  '重要保護狀態已改變，請重新預覽': 'Protection state changed; please preview again',
  '工作已結束或不存在': 'Job already finished or not found',
  '另一個清理工作正在執行，已退避等待': 'Another cleanup job is running; queued for retry',
  '後端重啟，工作在批次邊界停止；可重新預覽後執行':
    'Backend restarted; job stopped safely at batch boundary and can be re-run after preview',
  '設定內容格式不正確': 'Invalid settings payload format',
  'TLS 1.2 與 1.3 至少要開一個': 'At least one of TLS 1.2 or TLS 1.3 must be enabled',
}

/**
 * Translates backend-originated Chinese strings (health service details, BUG-038 retention
 * policy validation messages, data-admin overview/protected notes) into English when `lang` is `en*`.
 */
export function translateSystemFoundationText(text: string, lang: string): string {
  if (!text || !lang.toLowerCase().startsWith('en')) return text
  const trimmed = text.trim()
  if (!trimmed) return text
  if (BACKEND_EXACT_EN[trimmed]) return BACKEND_EXACT_EN[trimmed]

  let m = /^保留期限要是\s*(\d+)[～~](\d+)\s*的整數$/.exec(trimmed)
  if (m) return `Retention duration must be an integer between ${m[1]} and ${m[2]}`

  m = /^執行間隔要是\s*(\d+)[～~](\d+)\s*分鐘的整數$/.exec(trimmed)
  if (m) return `Execution interval must be an integer between ${m[1]} and ${m[2]} minutes`

  m = /^保留期限或執行間隔無效[：:]\s*(.+)$/.exec(trimmed)
  if (m) {
    const reasons = m[1]
      .split(/[；;]/)
      .map((part) => translateSystemFoundationText(part.trim(), lang))
      .join('; ')
    return `Invalid retention duration or interval: ${reasons}`
  }

  m = /^(\d+)\s*筆缺少可信接收時間的舊資料排除$/.exec(trimmed)
  if (m) return `${m[1]} legacy rows without trusted receive timestamps excluded`

  m = /^(\d+)\s*筆待確認事件保留（確認後才會依政策清除）$/.exec(trimmed)
  if (m) return `${m[1]} unacknowledged events kept (cleared by policy only after acknowledgement)`

  m = /^(\d+)\s*筆缺少接收時間的舊事件排除$/.exec(trimmed)
  if (m) return `${m[1]} legacy events without receive timestamps excluded`

  m = /^系統基礎設定沒有儲存[：:]\s*(.+)$/.exec(trimmed)
  if (m) return `System foundation settings were not saved: ${m[1]}`

  m = /^(健康狀態|歷史趨勢|監測閾值|系統基礎設定|憑證狀態)取得失敗（(\d+)）$/.exec(trimmed)
  if (m) return `Failed to fetch data (HTTP ${m[2]})`

  m = /^(監測閾值|系統基礎設定)儲存失敗（(\d+)）$/.exec(trimmed)
  if (m) return `Failed to save settings (HTTP ${m[2]})`

  m = /^憑證上傳失敗（(\d+)）$/.exec(trimmed)
  if (m) return `Failed to upload certificate (HTTP ${m[1]})`

  m = /^資料管理請求失敗（(\d+)）(.*)$/.exec(trimmed)
  if (m) return `Data admin request failed (HTTP ${m[1]})${m[2]}`

  if (trimmed.includes('；')) {
    return trimmed
      .split('；')
      .map((part) => translateSystemFoundationText(part.trim(), lang))
      .join('; ')
  }

  return text
}

export function createDefaultSystemFoundationSettings(): SystemFoundationSettings {
  return {
    locale: {
      uiLocale: 'zh-TW',
      timeZone: 'Asia/Taipei',
    },
    ntp: {
      primaryServer: 'time.stdtime.gov.tw',
      backupServer: 'pool.ntp.org',
      syncInterval: '1h',
      maxDriftMs: 500,
      lastSyncAt: null,
      currentOffsetMs: null,
    },
    ssl: {
      allowTls11: false,
      allowTls12: true,
      allowTls13: true,
      cipherSuite: 'high',
    },
    security: {
      dualConfirmEnabled: true,
      auditorRoleIds: ['admin'],
      approvalValidityMinutes: 15,
      timeoutAction: 'auto_reject',
    },
    mqtt: {
      brokerHost: 'mqtt.avms-fleet.internal',
      brokerPort: 8883,
      authMode: 'mtls',
      qos: 1,
      clientIdPrefix: 'AVMS_EDGE_HUB_',
      keepaliveSeconds: 60,
      username: 'avms_fleet_service',
      password: '',
    },
    globalParams: {
      vehicleMaxSpeedKmh: 40,
      defaultVehicleSpeedLimitKmh: 40,
      tripDelayToleranceSeconds: 60,
      tripMajorDelaySeconds: 180,
      controlPointsDisabled: false,
    },
  }
}

export function cloneFoundationSettings(
  settings: SystemFoundationSettings,
): SystemFoundationSettings {
  return structuredClone(settings)
}

export function formatNtpSyncTime(
  iso: string | null,
  timeZone: string,
  notSyncedLabel = '尚未同步',
): string {
  if (!iso) return notSyncedLabel
  try {
    const d = new Date(iso)
    const parts = new Intl.DateTimeFormat('sv-SE', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    }).format(d)
    const offset = new Intl.DateTimeFormat('en-US', {
      timeZone,
      timeZoneName: 'shortOffset',
    })
      .formatToParts(d)
      .find((p) => p.type === 'timeZoneName')?.value
    return `${parts.replace('T', ' ')} (${offset ?? timeZone})`
  } catch {
    return iso
  }
}

export function formatSslExpiresAtUtc(iso: string): string {
  try {
    const d = new Date(iso)
    if (Number.isNaN(d.getTime())) return iso
    const y = d.getUTCFullYear()
    const m = String(d.getUTCMonth() + 1).padStart(2, '0')
    const day = String(d.getUTCDate()).padStart(2, '0')
    const h = String(d.getUTCHours()).padStart(2, '0')
    const min = String(d.getUTCMinutes()).padStart(2, '0')
    const s = String(d.getUTCSeconds()).padStart(2, '0')
    return `${y}-${m}-${day} ${h}:${min}:${s} UTC`
  } catch {
    return iso
  }
}

export function daysUntilSslExpiry(iso: string): number | null {
  try {
    const d = new Date(iso)
    if (Number.isNaN(d.getTime())) return null
    const ms = d.getTime() - Date.now()
    return Math.max(0, Math.ceil(ms / (24 * 60 * 60 * 1000)))
  } catch {
    return null
  }
}
