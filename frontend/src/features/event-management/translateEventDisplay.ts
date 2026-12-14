import { isEnglishLocale, translateAccessError } from '../access-control/translateAccessDisplay';

const SEVERITY_ZH: Record<string, string> = {
  CRITICAL: '嚴重',
  WARNING: '警告',
  INFO: '一般',
};

const SEVERITY_EN: Record<string, string> = {
  CRITICAL: 'Critical',
  WARNING: 'Warning',
  INFO: 'Normal',
  '嚴重': 'Critical',
  '警告': 'Warning',
  '一般': 'Normal',
  '資訊': 'Info',
};

export function translateSeverityLabel(severity: string, lang?: string | null): string {
  if (isEnglishLocale(lang)) {
    return SEVERITY_EN[severity] ?? severity;
  }
  return SEVERITY_ZH[severity] ?? severity;
}

const SOURCE_ZH: Record<string, string> = {
  VEHICLE: '載具',
  FACILITY: '設施',
  SYSTEM: '系統',
};

const SOURCE_EN: Record<string, string> = {
  VEHICLE: 'Vehicle',
  FACILITY: 'Facility',
  SYSTEM: 'System',
  '載具': 'Vehicle',
  '設施': 'Facility',
  '系統': 'System',
};

export function translateSourceTypeLabel(sourceType: string, lang?: string | null): string {
  if (isEnglishLocale(lang)) {
    return SOURCE_EN[sourceType] ?? sourceType;
  }
  return SOURCE_ZH[sourceType] ?? sourceType;
}

const BUILTIN_SOURCE_NAME_EN: Record<string, string> = {
  '系統基礎設定': 'System Foundation Settings',
  '系統': 'System',
};

export function translateSourceName(name: string | null | undefined, lang?: string | null): string | null | undefined {
  if (!name || !isEnglishLocale(lang)) return name;
  return BUILTIN_SOURCE_NAME_EN[name.trim()] ?? name;
}

const BUILTIN_EVENT_NAME_EN_BY_ZH: Record<string, string> = {
  '非預期開門': 'Unscheduled Door Open',
  '偵測到障礙物': 'Obstacle Detected',
  '路徑受阻': 'Path Blocked',
  '行向偏離': 'Direction Deviation',
  '路口聯鎖請求': 'Intersection Interlock Request',
  '車載系統健康度下降': 'Onboard System Health Degraded',
  '班車延誤': 'Trip Delayed',
  '自動備份失敗': 'Auto Backup Failed',
  '車輛通訊中斷': 'Vehicle Communication Lost',
  '障礙物避讓介入': 'Obstacle Avoidance Intervention',
  '低電量預警 (<15%)': 'Low Battery Warning (<15%)',
};

const BUILTIN_EVENT_NAME_EN_BY_CODE: Record<string, { zh: string; en: string }> = {
  UNSCHEDULED_DOOR_OPEN: { zh: '非預期開門', en: 'Unscheduled Door Open' },
  OBSTACLE_DETECTED: { zh: '偵測到障礙物', en: 'Obstacle Detected' },
  PATH_BLOCKED: { zh: '路徑受阻', en: 'Path Blocked' },
  DIRECTION_VIOLATION: { zh: '行向偏離', en: 'Direction Deviation' },
  INTERLOCK_REQ: { zh: '路口聯鎖請求', en: 'Intersection Interlock Request' },
  SYSTEM_HEALTH_DEGRADED: { zh: '車載系統健康度下降', en: 'Onboard System Health Degraded' },
  TRIP_DELAYED: { zh: '班車延誤', en: 'Trip Delayed' },
  SYSTEM_BACKUP_FAILED: { zh: '自動備份失敗', en: 'Auto Backup Failed' },
  VEHICLE_COMM_LOST: { zh: '車輛通訊中斷', en: 'Vehicle Communication Lost', },
};

export function translateEventTypeName(name: string, code?: string | null, lang?: string | null): string {
  if (!isEnglishLocale(lang) || !name) return name;
  const trimmed = name.trim();
  if (BUILTIN_EVENT_NAME_EN_BY_ZH[trimmed]) return BUILTIN_EVENT_NAME_EN_BY_ZH[trimmed];
  const upper = code?.toUpperCase() ?? '';
  const entry = BUILTIN_EVENT_NAME_EN_BY_CODE[upper];
  if (entry && (trimmed === entry.zh || trimmed.toUpperCase() === upper)) {
    return entry.en;
  }
  return name;
}

const EXACT_SUMMARY_EN: Record<string, string> = {
  '路徑受阻，車輛已執行安全停車': 'Path blocked; vehicle executed a safety stop',
  '緊急停車指令：路徑受阻，車輛已安全停車': 'Emergency stop command: path blocked, vehicle stopped safely',
  '路徑受阻': 'Path blocked',
  '行駛中偵測到車門異常開啟': 'Abnormal door opening detected while moving',
  '非預期開門': 'Unscheduled door open',
  '路徑上偵測到障礙物': 'Obstacle detected on path',
  '偵測到障礙物': 'Obstacle detected',
  '前方障礙': 'Obstacle ahead',
  '行向偏離或逆向行駛': 'Direction deviation or wrong-way travel',
  '行向偏離': 'Direction deviation',
  '請求路口路權鎖定': 'Intersection right-of-way lock requested',
  '解除路口路權鎖定': 'Intersection right-of-way lock released',
  '路口聯鎖請求': 'Intersection interlock request',
  '車載系統健康度下降': 'Onboard system health degraded',
  '班車延誤': 'Trip delayed',
  '自動備份失敗': 'Auto backup failed',
  '車輛通訊中斷': 'Vehicle communication lost',
  '車輛通訊中斷：一段時間沒有收到心跳': 'Vehicle communication lost: no heartbeat received for a period of time',
  '車輛通訊中斷：沒有收到心跳': 'Vehicle communication lost: no heartbeat received',
  // Demo seed event messages
  '防鎖死煞車系統故障': 'Anti-lock braking system fault',
  '攝像頭視野模糊': 'Camera view obstructed / blurry',
  '背景日誌存儲已滿': 'Background log storage full',
  '電池電量低於安全閾值': 'Battery level below safety threshold',
  '通訊模組逾時': 'Communication module timeout',
  '行駛中車門未關閉': 'Door not closed while moving',
  '雷射雷達訊號品質下降': 'LiDAR signal quality degraded',
  '運算模組溫度偏高': 'Compute module temperature elevated',
  '偏離規劃路徑': 'Deviated from planned route',
  '整備週期即將到期': 'Maintenance cycle due soon',
  // Category labels
  '線控': 'Drive-by-Wire',
  '感測': 'Sensing',
  '運算': 'Compute',
  '電力': 'Power',
  '通訊': 'Communication',
  '調度': 'Dispatch',
  '整備': 'Maintenance',
};

export function translateEventSummary(text: string | null | undefined, lang?: string | null): string {
  if (!text) return '';
  if (!isEnglishLocale(lang)) return text;
  const trimmed = text.trim();
  if (EXACT_SUMMARY_EN[trimmed]) return EXACT_SUMMARY_EN[trimmed];
  const commMatch = /^車輛通訊中斷：(\d+)\s*秒沒有收到心跳$/.exec(trimmed);
  if (commMatch) {
    return `Vehicle communication lost: no heartbeat received for ${commMatch[1]}s`;
  }
  const tripDelayMatch = /^班次\s+(\S+)\s+延誤：超過計畫結束\s+(\d+)\s*分鐘仍未完成$/.exec(trimmed);
  if (tripDelayMatch) {
    return `Trip ${tripDelayMatch[1]} delayed: still incomplete ${tripDelayMatch[2]} min past scheduled end`;
  }
  const backupMatch = /^自動備份失敗：([\s\S]+)$/.exec(trimmed);
  if (backupMatch) {
    return `Auto backup failed: ${translateEventError(backupMatch[1].trim(), lang)}`;
  }
  return text;
}

const EXACT_EVENT_ERROR_EN: Record<string, string> = {
  '找不到事件': 'Event not found.',
  '找不到事件（可能已依保存政策移除）': 'Event not found (may have been removed under the data retention policy).',
  '回報內容為必填，且必須是文字': 'Report note is required and must be text.',
  '請填寫回報內容': 'Please enter a report note.',
  '查詢上界不正確': 'Invalid query snapshot bound.',
  '事件類型清單格式不正確': 'Invalid event type list format.',
  '事件類型最多 500 筆': 'At most 500 event types are allowed.',
};

export function translateEventError(message: string, lang?: string | null): string {
  if (!isEnglishLocale(lang) || !message) return message;
  const trimmed = message.trim();
  if (EXACT_EVENT_ERROR_EN[trimmed]) return EXACT_EVENT_ERROR_EN[trimmed];
  const maxNoteMatch = /^回報內容最多\s*(\d+)\s*字$/.exec(trimmed);
  if (maxNoteMatch) return `Report note can be at most ${maxNoteMatch[1]} characters.`;
  const dupCodeMatch = /^事件類型代碼\s+(\S+)\s+重複$/.exec(trimmed);
  if (dupCodeMatch) return `Duplicate event type code: ${dupCodeMatch[1]}.`;
  return translateAccessError(message, lang);
}
