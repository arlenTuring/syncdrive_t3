import type { Option } from '../event-log-shared/ui';
import {
  isEnglishLocale,
  PERMISSION_ACTION_EN_BY_CODE,
  PERMISSION_ACTION_EN_BY_ZH,
  PERMISSION_MODULE_EN_BY_KEY,
  PERMISSION_MODULE_EN_BY_ZH,
  translateAccessError,
  translateAccountDisplayName,
  translateRoleName,
} from '../access-control/translateAccessDisplay';
import type { LogCategory, LogItem, LogOptions } from './api';

export const AUDIT_ACTION_EN: Record<string, string> = {
  // Existing vehicle / order commands
  COMMAND_DISPATCH: 'Dispatch Control Command',
  ORDER_CREATE: 'Create Operation Order',
  ORDER_UPDATE: 'Update Operation Order Progress',
  ORDER_CANCEL: 'Cancel Operation Order',
  SPEED_LIMIT_SET: 'Set Speed Limit',
  DIRECTION_CHANGE: 'Switch Travel Direction',
  VEHICLE_REGISTER: 'Register Vehicle',
  VEHICLE_UPDATE: 'Update Vehicle',
  VEHICLE_SERVICE_SETTING: 'Configure Vehicle Service Scope',
  VEHICLE_REMOVE: 'Remove Vehicle',

  // Operations: shifts, templates, maintenance, dispatch, degraded, events, partner
  SHIFT_CREATE: 'Create Shift Schedule',
  SHIFT_UPDATE: 'Update Shift Schedule',
  SHIFT_DELETE: 'Delete Shift Schedule',
  SHIFT_DUPLICATE: 'Duplicate Shift Schedule',
  SHIFT_PUBLISH: 'Publish / Unpublish Shift Schedule',
  SHIFT_DEPLOY: 'Deploy Shift Schedule',
  SHIFT_STOP: 'Deactivate Shift Schedule',
  TIME_TEMPLATE_CREATE: 'Create Time Template',
  TIME_TEMPLATE_UPDATE: 'Update Time Template',
  TIME_TEMPLATE_DELETE: 'Delete Time Template',
  TIME_TEMPLATE_DUPLICATE: 'Duplicate Time Template',
  TIME_TEMPLATE_EXPORT: 'Export Time Template',
  MAINTENANCE_TASK_CREATE: 'Create Maintenance Task',
  MAINTENANCE_TASK_UPDATE: 'Update Maintenance Task',
  MAINTENANCE_TASK_DELETE: 'Delete Maintenance Task',
  SCHEDULE_ADJUST_APPLY: 'Request Schedule Adjustment',
  SCHEDULE_ADJUST_REVIEW: 'Review Schedule Adjustment',
  SCHEDULE_ADJUST_RESOLVE: 'Resolve Pending Schedule Adjustment',
  DISPATCH_PLAN_ADOPT: 'Adopt Daily Dispatch Plan',
  DISPATCH_CLOCK_SET: 'Adjust Operating Clock',
  DISPATCH_ENABLE: 'Toggle Live Dispatch',
  ORDER_ACTION_UPDATE: 'Report Station Action Result',
  SCHEDULED_ORDER_CREATE: 'Create Scheduled Order',
  SCHEDULED_ORDER_CANCEL: 'Cancel Scheduled Order',
  DEGRADED_PLAN_CREATE: 'Create Degraded Plan',
  DEGRADED_PLAN_UPDATE: 'Update Degraded Plan',
  DEGRADED_PLAN_DELETE: 'Delete Degraded Plan',
  DEGRADED_EXECUTE: 'Execute Degraded Operation',
  DEGRADED_CANCEL: 'Cancel Degraded Operation',
  DEGRADED_PARAMETERS: 'Adjust Degraded Parameters',
  DEGRADED_CONTENT: 'Update Degraded Content',
  DEGRADED_RESTORE: 'Restore Normal Operation',
  EVENT_ACKNOWLEDGE: 'Report Event',
  PARTNER_TOKEN_ISSUE: 'Issue API Key',

  // System: settings, maps, vehicle models, fences, media, dashboards, data admin, video, rotation, run schedule
  SYSTEM_SETTINGS_UPDATE: 'Update System Foundation Settings',
  SYSTEM_SSL_UPDATE: 'Update TLS Certificate',
  SYSTEM_HEALTH_THRESHOLDS: 'Update System Health Thresholds',
  MAP_SAVE: 'Save Map',
  MAP_DELETE: 'Delete Map',
  MAP_SET_ACTIVE: 'Switch Active Map',
  MAP_ACTIVATE: 'Publish Map',
  VEHICLE_MODEL_SAVE: 'Save Vehicle Model',
  VEHICLE_MODEL_DELETE: 'Delete Vehicle Model',
  VEHICLE_MODEL_MIGRATE: 'Apply Vehicle Model Migration',
  VEHICLE_MODEL_ROLLBACK: 'Roll Back Vehicle Model Migration',
  MAP_VEHICLE_SETTINGS_SAVE: 'Save Map Vehicle Settings',
  MAP_VEHICLE_SETTINGS_DELETE: 'Delete Map Vehicle Settings',
  VIRTUAL_FENCE_CREATE: 'Create Virtual Fence',
  VIRTUAL_FENCE_UPDATE: 'Update Virtual Fence',
  VIRTUAL_FENCE_DELETE: 'Delete Virtual Fence',
  MEDIA_CREATE: 'Create Media',
  MEDIA_UPDATE: 'Update Media',
  MEDIA_DELETE: 'Delete Media',
  MEDIA_GROUP_CREATE: 'Create Media Group',
  MEDIA_GROUP_UPDATE: 'Update Media Group',
  MEDIA_GROUP_MEMBERS: 'Update Media Group Members',
  MEDIA_GROUP_DELETE: 'Delete Media Group',
  MEDIA_SCHEDULE_CREATE: 'Create Media Schedule',
  MEDIA_SCHEDULE_UPDATE: 'Update Media Schedule',
  MEDIA_SCHEDULE_DELETE: 'Delete Media Schedule',
  DASHBOARD_CREATE: 'Create Dashboard Plane',
  DASHBOARD_UPDATE: 'Update Dashboard',
  DASHBOARD_DELETE: 'Delete Dashboard Plane',
  DASHBOARD_PAGES_UPDATE: 'Update Module Dashboard Mapping',
  DATASOURCE_SAVE: 'Save Data Source',
  DATASOURCE_DELETE: 'Delete Data Source',
  DATASOURCE_SEED: 'Rebuild Demo Data',
  DATA_QUERY_EXECUTE: 'Execute Data Query / Mutation',
  DATA_CLEANUP: 'Run Historical Data Cleanup',
  DATA_RETENTION_POLICY: 'Update Data Retention Policy',
  SYSTEM_BACKUP_SETTINGS: 'Update Data Backup Settings',
  SYSTEM_BACKUP_RUN: 'Run Data Backup',
  SYSTEM_BACKUP_DELETE: 'Delete Data Backup',
  DATA_LIVE_RESET: 'Reset Live Data',
  EVENT_EXPORT: 'Export Event Report',
  EVENT_TYPE_UPDATE: 'Update Event Types',
  VIDEO_TAB_CREATE: 'Create Video Tab',
  VIDEO_TAB_UPDATE: 'Update Video Tab',
  VIDEO_TAB_DELETE: 'Delete Video Tab',
  VIDEO_TAB_REORDER: 'Reorder Video Tabs',
  VIDEO_TILES_SAVE: 'Save Video Tile Settings',
  VIDEO_LAYOUT_SAVE: 'Save Video Layout',
  VIDEO_TILE_BIND: 'Bind Video Tile Source',
  VIDEO_SOURCE_DUPLICATE: 'Duplicate Video Source',
  VIDEO_SOURCE_ENABLE: 'Enable / Disable Video Source',
  VIDEO_SOURCE_CREATE: 'Create Video Source',
  VIDEO_SOURCE_UPDATE: 'Update Video Source',
  VIDEO_SOURCE_DELETE: 'Remove Video Source',
  VIDEO_DEFAULTS_UPDATE: 'Update Video Global Defaults',
  VIDEO_DEFAULTS_APPLY: 'Batch Apply Video Defaults',
  VIDEO_SETTINGS_UPDATE: 'Update Video Connection Scope',
  VIDEO_STORAGE_POLICY: 'Update Recording Storage Policy',
  VIDEO_RECORDING_DELETE: 'Delete Video Recording',
  VIDEO_RECORDING_PROTECT: 'Protect Video Clip',
  VIDEO_EXPORT: 'Download Video Clip',
  LOG_EXPORT: 'Export Logs',
  VEHICLE_ROTATION_RULES: 'Deploy Vehicle Rotation Rules',
  VEHICLE_ROTATION_GENERATE: 'Generate Vehicle Rotation Report',
  VEHICLE_ROTATION_CONFIRM: 'Confirm Vehicle Rotation',
  VEHICLE_ROTATION_SKIP: 'Skip Vehicle Rotation',
  VEHICLE_ROTATION_HOLD: 'Set Vehicle Rotation Hold',
  VEHICLE_RUN_SCHEDULE_SETTINGS: 'Update Vehicle Run Schedule Settings',
  VEHICLE_RUN_SCHEDULE_GENERATE: 'Generate Vehicle Run Schedule',
};

const CHANGE_TYPE_EN: Record<string, string> = {
  CREATE: 'Create',
  UPDATE: 'Update',
  DELETE: 'Delete',
  GRANT: 'Grant',
  REVOKE: 'Revoke',
};

const PERM_TARGET_EN: Record<string, string> = {
  ACCOUNT: 'Account',
  ROLE: 'Role',
  PERMISSION: 'Permission',
  ACCOUNT_ROLE: 'Account Role',
  ROLE_PERMISSION: 'Role Permission',
};

const LOGIN_TYPE_EN: Record<string, string> = {
  LOGIN: 'Sign In',
  LOGOUT: 'Sign Out',
  LOGIN_FAILED: 'Sign-in Failed',
};

const RESULT_EN: Record<string, string> = {
  SUCCESS: 'Succeeded',
  FAILED: 'Failed',
  REJECTED: 'Rejected',
};

const TARGET_TYPE_EN: Record<string, string> = {
  ...PERM_TARGET_EN,
  VEHICLE: 'Vehicle',
  ORDER: 'Operation Order',
  ORDER_ACTION: 'Station Action',
  SHIFT: 'Shift Schedule',
  TIME_TEMPLATE: 'Time Template',
  MAINTENANCE_TASK: 'Maintenance Task',
  SCHEDULE_ADJUST: 'Schedule Adjustment',
  DISPATCH_PLAN: 'Daily Dispatch Plan',
  DISPATCH: 'Live Dispatch',
  DEGRADED_PLAN: 'Degraded Plan',
  DEGRADED_EXECUTION: 'Degraded Operation',
  EVENT: 'Event',
  EVENT_TYPE: 'Event Type',
  SYSTEM_SETTINGS: 'System Settings',
  MAP: 'Map',
  VEHICLE_MODEL: 'Vehicle Model',
  VIRTUAL_FENCE: 'Virtual Fence',
  MEDIA: 'Media',
  MEDIA_GROUP: 'Media Group',
  MEDIA_SCHEDULE: 'Media Schedule',
  DASHBOARD: 'Dashboard',
  DATASOURCE: 'Data Source',
  DATABASE: 'Database',
  DATA_RETENTION: 'Data Retention',
  LOG: 'Log',
  VIDEO_TAB: 'Video Tab',
  VIDEO_SOURCE: 'Video Source',
  VIDEO_SETTINGS: 'Video Settings',
  VIDEO_RECORDING: 'Video Recording',
  PARTNER_ACCOUNT: 'Partner Account',
  VEHICLE_ROTATION: 'Vehicle Rotation',
  VEHICLE_RUN_SCHEDULE: 'Vehicle Run Schedule',
};

const TARGET_TYPE_EN_BY_ZH: Record<string, string> = {
  '帳號': 'Account',
  '角色': 'Role',
  '權限': 'Permission',
  '帳號角色': 'Account Role',
  '角色權限': 'Role Permission',
  '載具': 'Vehicle',
  '營運任務': 'Operation Order',
  '站點動作': 'Station Action',
  '班表': 'Shift Schedule',
  '時間模板': 'Time Template',
  '整備任務': 'Maintenance Task',
  '班表調整': 'Schedule Adjustment',
  '派遣日計畫': 'Daily Dispatch Plan',
  '即時派遣': 'Live Dispatch',
  '降級計畫': 'Degraded Plan',
  '降級運轉': 'Degraded Operation',
  '事件': 'Event',
  '事件類型': 'Event Type',
  '系統設定': 'System Settings',
  '圖資': 'Map',
  '載具模型': 'Vehicle Model',
  '虛擬圍籬': 'Virtual Fence',
  '媒體': 'Media',
  '媒體分組': 'Media Group',
  '媒體排程': 'Media Schedule',
  '儀表板': 'Dashboard',
  '資料來源': 'Data Source',
  '資料庫': 'Database',
  '資料保存': 'Data Retention',
  '日誌': 'Log',
  '監控標籤頁': 'Video Tab',
  '影像來源': 'Video Source',
  '影像設定': 'Video Settings',
  '錄影': 'Video Recording',
  '協力廠商帳號': 'Partner Account',
};

const SPECIAL_OPERATOR_EN_BY_ID: Record<string, string> = {
  system: 'System (Automatic)',
  'external-api': 'External Integration (API Key)',
  anonymous: 'Not Signed In',
};

const SPECIAL_OPERATOR_EN_BY_ZH: Record<string, string> = {
  '系統（自動）': 'System (Automatic)',
  '外部整合（API 金鑰）': 'External Integration (API Key)',
  '未登入': 'Not Signed In',
};

export function translateAccountOptionLabel(
  account: LogOptions['accounts'][number],
  lang?: string | null,
): string {
  if (!isEnglishLocale(lang)) {
    return `${account.displayName}（${account.accountName}）${account.deleted ? '［已刪除］' : ''}`;
  }
  const displayName = translateAccountDisplayName(account.displayName, lang);
  return `${displayName} (${account.accountName})${account.deleted ? ' [Deleted]' : ''}`;
}

export function buildOperatorFilterOptions(o: LogOptions, lang?: string | null): Option[] {
  const en = isEnglishLocale(lang);
  return [
    { value: 'system', label: en ? 'System (Automatic)' : '系統（自動）' },
    { value: 'external-api', label: en ? 'External Integration (API Key)' : '外部整合（API 金鑰）' },
    ...o.accounts.map((a) => ({ value: a.id, label: translateAccountOptionLabel(a, lang) })),
  ];
}

export function translateLogOptionsList(
  items: Option[],
  kind: 'action' | 'changeType' | 'permTarget' | 'loginType' | 'result',
  lang?: string | null,
): Option[] {
  if (!isEnglishLocale(lang)) return items;
  const dict =
    kind === 'action' ? AUDIT_ACTION_EN
    : kind === 'changeType' ? CHANGE_TYPE_EN
    : kind === 'permTarget' ? PERM_TARGET_EN
    : kind === 'loginType' ? LOGIN_TYPE_EN
    : RESULT_EN;
  return items.map((opt) => ({
    value: opt.value,
    label: dict[opt.value] ?? opt.label,
  }));
}

export function translateLogTypeLabel(
  category: LogCategory,
  typeCode: string,
  fallbackLabel: string,
  lang?: string | null,
): string {
  if (!isEnglishLocale(lang)) return fallbackLabel;
  if (category === 'permissions') return CHANGE_TYPE_EN[typeCode] ?? fallbackLabel;
  if (category === 'authentication') return LOGIN_TYPE_EN[typeCode] ?? fallbackLabel;
  return AUDIT_ACTION_EN[typeCode] ?? fallbackLabel;
}

export function translateLogResultLabel(
  resultCode: string,
  fallbackLabel: string,
  lang?: string | null,
): string {
  if (!isEnglishLocale(lang)) return fallbackLabel;
  return RESULT_EN[resultCode] ?? fallbackLabel;
}

export function translateLogTargetTypeLabel(
  category: LogCategory,
  targetType: string | null | undefined,
  fallbackLabel: string | null | undefined,
  lang?: string | null,
): string {
  if (!isEnglishLocale(lang)) return fallbackLabel ?? targetType ?? '';
  if (targetType) {
    const dict = category === 'permissions' ? PERM_TARGET_EN : TARGET_TYPE_EN;
    if (dict[targetType]) return dict[targetType];
  }
  if (fallbackLabel && TARGET_TYPE_EN_BY_ZH[fallbackLabel.trim()]) {
    return TARGET_TYPE_EN_BY_ZH[fallbackLabel.trim()];
  }
  return fallbackLabel ?? targetType ?? '';
}

function normalizeSnapshotPersonOrEntity(raw: string, lang?: string | null, isRole = false): string {
  if (!isEnglishLocale(lang) || !raw) return raw;
  const trimmed = raw.trim();
  if (SPECIAL_OPERATOR_EN_BY_ZH[trimmed]) return SPECIAL_OPERATOR_EN_BY_ZH[trimmed];
  if (isRole) return translateRoleName(trimmed, null, lang);
  // Match "${displayName}（${accountName}）［已刪除］" or "${displayName}（${accountName}）"
  const snapMatch = /^(.+?)（([^（）]+)）(［已刪除］)?$/.exec(trimmed);
  if (snapMatch) {
    const nameEn = translateAccountDisplayName(snapMatch[1].trim(), lang);
    const deletedEn = snapMatch[3] ? ' [Deleted]' : '';
    return `${nameEn} (${snapMatch[2].trim()})${deletedEn}`;
  }
  const unknownMatch = /^未知使用者（(.+)）$/.exec(trimmed);
  if (unknownMatch) return `Unknown user (${unknownMatch[1]})`;
  return translateRoleName(translateAccountDisplayName(trimmed, lang), null, lang);
}

export function translateLogOperatorName(
  operator: LogItem['operator'],
  lang?: string | null,
): string | null {
  if (!isEnglishLocale(lang)) return operator.name;
  if (operator.id && SPECIAL_OPERATOR_EN_BY_ID[operator.id]) {
    if (!operator.name || SPECIAL_OPERATOR_EN_BY_ZH[operator.name.trim()]) {
      return SPECIAL_OPERATOR_EN_BY_ID[operator.id];
    }
  }
  if (!operator.name) return null;
  return normalizeSnapshotPersonOrEntity(operator.name, lang, false);
}

export function translateLogTargetName(
  target: LogItem['target'],
  lang?: string | null,
): string | null {
  if (!target) return null;
  if (!isEnglishLocale(lang)) return target.name;
  if (!target.name) return null;
  const isRole = target.type === 'ROLE' || target.type === 'ROLE_PERMISSION';
  return normalizeSnapshotPersonOrEntity(target.name, lang, isRole);
}

const FIELD_PATH_EN: Record<string, string> = {
  account_name: 'account_name (Account Name)',
  display_name: 'display_name (Display Name)',
  role_ids: 'role_ids (Assigned Roles)',
  permission_ids: 'permission_ids (Permissions)',
  role_code: 'role_code (Role Code)',
  description: 'description (Description)',
  password: 'password (Password)',
  password_reset: 'password_reset (Password Reset)',
  sessions_revoked: 'sessions_revoked (Sessions Revoked)',
  fixed_administrator_restored: 'fixed_administrator_restored (Default Admin Restored)',
  vendor_account_synced_from_deploy: 'vendor_account_synced_from_deploy (Vendor Synced from Deploy)',
  '系統名稱': 'System Name',
  '預設語系': 'Default Language',
  '時區': 'Time Zone',
  '登入逾時': 'Session Timeout',
};

export function translateLogFieldPath(field: string, lang?: string | null): string {
  if (!isEnglishLocale(lang) || !field) return field;
  const trimmed = field.trim();
  return FIELD_PATH_EN[trimmed] ?? field;
}

function translateChangedFieldShort(field: string, lang?: string | null): string {
  if (!isEnglishLocale(lang) || !field) return field;
  const trimmed = field.trim();
  const shortMap: Record<string, string> = {
    '系統名稱': 'systemName',
    '預設語系': 'defaultLocale',
    '時區': 'timeZone',
    '登入逾時': 'sessionTimeout',
  };
  return shortMap[trimmed] ?? trimmed;
}

export function translateLogContent(row: LogItem, lang?: string | null): string {
  if (!isEnglishLocale(lang)) return row.content;

  const whoEn =
    translateLogOperatorName(row.operator, lang)
    ?? `Unknown user (${row.operator.id ?? '—'})`;
  const actionEn = translateLogTypeLabel(row.category, row.type, row.typeLabel, lang);

  if (row.category === 'authentication') {
    return `${whoEn} — ${actionEn}`;
  }

  let whatEn = 'System';
  if (row.target) {
    const targetTypeEn = translateLogTargetTypeLabel(
      row.category,
      row.target.type,
      row.target.typeLabel,
      lang,
    );
    const targetNameEn = translateLogTargetName(row.target, lang) ?? row.target.id ?? '—';
    whatEn = targetTypeEn ? `${targetTypeEn} "${targetNameEn}"` : `"${targetNameEn}"`;
  }

  const resultSuffix =
    row.result !== 'SUCCESS'
      ? ` (${translateLogResultLabel(row.result, row.resultLabel, lang)})`
      : '';

  let changedSuffix = '';
  const changedMatch = /：改了\s*(.+?)(?:\s*等\s*(\d+)\s*項)?$/.exec(row.content);
  if (changedMatch) {
    const fields = changedMatch[1]
      .split('、')
      .map((f) => translateChangedFieldShort(f, lang));
    changedSuffix = changedMatch[2]
      ? `; modified ${fields.join(', ')} (${changedMatch[2]} fields total)`
      : `; modified ${fields.join(', ')}`;
  }

  return `${whoEn} performed ${actionEn} on ${whatEn}${resultSuffix}${changedSuffix}`;
}

export function translateLogDiffItemLabel(
  field: string,
  label: string,
  lang?: string | null,
): string {
  if (!isEnglishLocale(lang) || !label) return label;
  const trimmed = label.trim();
  if (trimmed === '（角色已刪除或未知）') return '(Role deleted or unknown)';
  if (trimmed === '（權限未知）') return '(Unknown permission)';
  if (field === 'role_ids') return translateRoleName(trimmed, null, lang);

  // Format from backend: "${p.module}／${p.display_name}（${p.permission_code}）"
  const permMatch = /^(.+?)／(.+?)（([a-z0-9_.-]+)）$/i.exec(trimmed);
  if (permMatch) {
    const [, rawModule, rawAction, code] = permMatch;
    const moduleKey = code.split('.')[0] ?? '';
    const moduleEn =
      PERMISSION_MODULE_EN_BY_KEY[moduleKey]
      ?? PERMISSION_MODULE_EN_BY_ZH[rawModule.trim()]
      ?? rawModule.trim();
    const actionEn =
      PERMISSION_ACTION_EN_BY_CODE[code]
      ?? PERMISSION_ACTION_EN_BY_ZH[rawAction.trim()]
      ?? rawAction.trim();
    return `${moduleEn} / ${actionEn} (${code})`;
  }
  return label;
}

export function translateLogFailureReason(
  reason: string | null | undefined,
  lang?: string | null,
): string | null | undefined {
  if (!reason || !isEnglishLocale(lang)) return reason;
  return translateAccessError(reason, lang);
}

export function translateRedactedValue(value: unknown, lang?: string | null): unknown {
  if (!isEnglishLocale(lang) || value === null || value === undefined) return value;
  if (typeof value === 'string') {
    if (value === '[已遮蔽]') return '[Redacted]';
    if (value === '[略]') return '[Omitted]';
    const charTrunc = /^([\s\S]*)…（共\s*(\d+)\s*字）$/.exec(value);
    if (charTrunc) return `${charTrunc[1]}… (${charTrunc[2]} chars total)`;
    const itemTrunc = /^…（共\s*(\d+)\s*項）$/.exec(value);
    if (itemTrunc) return `… (${itemTrunc[1]} items total)`;
    return value;
  }
  if (Array.isArray(value)) {
    return value.map((item) => translateRedactedValue(item, lang));
  }
  if (typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      out[k] = translateRedactedValue(v, lang);
    }
    return out;
  }
  return value;
}

export function translateLogError(message: string, lang?: string | null): string {
  if (!isEnglishLocale(lang) || !message) return message;
  const trimmed = message.trim();
  if (trimmed === '沒有這一類日誌') return 'Unknown log category.';
  if (trimmed === '找不到日誌') return 'Log record not found.';
  if (trimmed === '找不到日誌（可能不屬於這一類）') return 'Log record not found (may belong to a different category).';
  return translateAccessError(message, lang);
}
