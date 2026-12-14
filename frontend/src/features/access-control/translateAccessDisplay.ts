export function isEnglishLocale(lang?: string | null): boolean {
  return Boolean(lang && lang.toLowerCase().startsWith('en'));
}

const BUILTIN_ROLE_BY_NAME: Record<string, string> = {
  '最高管理員': 'Super Administrator',
  '超級管理員': 'Super Administrator',
  '系統管理員': 'System Administrator',
  '營運管理員': 'Operations Administrator',
  '營運調度人員': 'Operations Dispatcher',
  '營運檢視人員': 'Operations Viewer',
  '維修整備人員': 'Maintenance Technician',
  '整備人員': 'Maintenance Staff',
  '調度員': 'Dispatcher',
  '廠商（唯讀）': 'Vendor (Read-only)',
  '廠商': 'Vendor',
  '檢視人員': 'Viewer',
  '檢視者': 'Viewer',
  '一般員工': 'Staff',
  '主管': 'Supervisor',
};

const BUILTIN_ACCOUNT_DISPLAY_NAME: Record<string, string> = {
  '系統管理員': 'System Administrator',
  '最高管理員': 'Super Administrator',
  '超級管理員': 'Super Administrator',
  '廠商': 'Vendor',
  '廠商（唯讀）': 'Vendor (Read-only)',
};

export function translateRoleName(name: string, _code?: string | null, lang?: string | null): string {
  if (!isEnglishLocale(lang) || !name) return name;
  return BUILTIN_ROLE_BY_NAME[name.trim()] ?? name;
}

export function translateAccountDisplayName(name: string, lang?: string | null): string {
  if (!isEnglishLocale(lang) || !name) return name;
  return BUILTIN_ACCOUNT_DISPLAY_NAME[name.trim()] ?? name;
}

export const PERMISSION_MODULE_EN_BY_KEY: Record<string, string> = {
  dashboard: 'Data Monitoring',
  operations: 'Operations Management',
  schedule: 'Schedule Management',
  vehicle: 'Vehicle Management',
  site: 'Site Management',
  service: 'Service Management',
  media: 'Media Management',
  events: 'Event Management',
  logs: 'Log Management',
  system: 'System Management',
  access: 'Permission Management',
};

export const PERMISSION_MODULE_EN_BY_ZH: Record<string, string> = {
  '數據監控模組': 'Data Monitoring',
  '營運管理模組': 'Operations Management',
  '班表管理模組': 'Schedule Management',
  '載具管理模組': 'Vehicle Management',
  '場域管理模組': 'Site Management',
  '服務管理模組': 'Service Management',
  '媒體管理模組': 'Media Management',
  '事件管理模組': 'Event Management',
  '日誌管理模組': 'Log Management',
  '系統管理模組': 'System Management',
  '系統基礎模組': 'System Foundation',
  '權限管理模組': 'Permission Management',
};

const PERMISSION_PAGE_EN_BY_KEY: Record<string, string> = {
  'dashboard.monitor': 'Data Monitoring Page',
  'dashboard.dashboard': 'Dashboard',
  'operations.shift-deployment': 'Shift Deployment',
  'operations.degraded': 'Degraded Operation',
  'operations.dispatch': 'Dispatch Scheduling',
  'operations.psd-control': 'Door / PSD Control',
  'operations.vehicle-control': 'Vehicle Control',
  'schedule.records': 'Shift Run Records',
  'schedule.time-template': 'Time Templates',
  'schedule.shift-list': 'Shift List',
  'schedule.maintenance': 'Maintenance Tasks',
  'vehicle.realtime': 'Live Vehicle List',
  'vehicle.log': 'Vehicle Run History',
  'vehicle.registry': 'Vehicle Registry',
  'vehicle.trajectory': 'Vehicle Trajectory',
  'site.station': 'Station Information',
  'site.equipment': 'Equipment Information',
  'site.map': 'Map Data Management',
  'site.virtual-fence': 'Virtual Fence',
  'service.route': 'Route Task Planning',
  'service.scheduled-orders': 'Scheduled Orders',
  'service.order-records': 'Order Records',
  'media.content': 'Media Content',
  'media.groups': 'Media Groups',
  'media.schedule': 'Media Schedules',
  'media.order-records': 'Order Record List',
  'events.events': 'Event Management List',
  'events.video': 'Video Monitoring',
  'events.video-history': 'Video History',
  'logs.system': 'System Operation Logs',
  'logs.permissions': 'Permission Changes',
  'logs.operations': 'Operation Logs',
  'logs.authentication': 'Sign-in Logs',
  'system.health': 'System Health Status',
  'system.foundation': 'System Foundation Settings',
  'system.datasource': 'Data Source Settings',
  'system.data-admin': 'Data Administration',
  'access.accounts': 'Account Management',
  'access.roles': 'Role Management',
};

const PERMISSION_PAGE_EN_BY_ZH: Record<string, string> = {
  '數據監控頁面': 'Data Monitoring Page',
  '儀表板': 'Dashboard',
  '班表部署管理': 'Shift Deployment',
  '降級運轉管理': 'Degraded Operation',
  '派遣調度管理': 'Dispatch Scheduling',
  '月台門控制': 'Door / PSD Control',
  '載具控制': 'Vehicle Control',
  '班次運行紀錄': 'Shift Run Records',
  '時間模板管理': 'Time Templates',
  '班表清單管理': 'Shift List',
  '整備任務管理': 'Maintenance Tasks',
  '即時資訊清單': 'Live Vehicle List',
  '運行管理紀錄': 'Vehicle Run History',
  '載具註冊管理': 'Vehicle Registry',
  '載具軌跡圖台': 'Vehicle Trajectory',
  '站點資訊管理': 'Station Information',
  '設備資訊管理': 'Equipment Information',
  '圖資資料管理': 'Map Data Management',
  '虛擬圍籬管理': 'Virtual Fence',
  '路線任務規劃': 'Route Task Planning',
  '排程訂單管理': 'Scheduled Orders',
  '訂單管理記錄': 'Order Records',
  '媒體內容清單': 'Media Content',
  '媒體分組清單': 'Media Groups',
  '媒體排程設定': 'Media Schedules',
  '訂單紀錄清單': 'Order Record List',
  '事件管理清單': 'Event Management List',
  '影像監控管理': 'Video Monitoring',
  '歷史影像查詢': 'Video History',
  '系統操作紀錄': 'System Operation Logs',
  '權限異動查詢': 'Permission Changes',
  '營運操作紀錄': 'Operation Logs',
  '登入登出紀錄': 'Sign-in Logs',
  '系統監測狀態': 'System Health Status',
  '系統基礎設定': 'System Foundation Settings',
  '資料來源設定': 'Data Source Settings',
  '資料管理': 'Data Administration',
  '帳號管理中心': 'Account Management',
  '角色管理設定': 'Role Management',
};

export const PERMISSION_ACTION_EN_BY_CODE: Record<string, string> = {
  'operations.shift-deployment.adjust': 'Request Adjustment',
  'operations.shift-deployment.revoke': 'Revoke Request',
  'operations.shift-deployment.review': 'Review / Reject',
  'operations.shift-deployment.deploy': 'Deploy / Activate',
  'operations.degraded.execute': 'Execute Degraded Mode',
  'operations.degraded.create': 'Create Plan',
  'operations.degraded.edit': 'Edit Plan',
  'operations.degraded.delete': 'Delete Plan',
  'schedule.shift-list.publish': 'Deploy / Deactivate',
  'vehicle.registry.service-scope': 'Configure Service Scope',
  'site.map.edit': 'Edit / Save',
  'events.events.manage': 'Acknowledge / Report',
  'events.events.export': 'Export Report',
  'events.video.configure': 'Configure Sources & Tabs',
  'events.video.recording-manage': 'Manage Recording Policy',
  'events.video-history.export': 'Download Clip',
  'events.video-history.delete': 'Delete Recording',
  'system.data-admin.execute': 'Execute Query / Mutation',
  'system.data-admin.cleanup': 'Preview / Run History Cleanup',
  'system.data-admin.policy': 'Modify Retention Policy',
};

export const PERMISSION_ACTION_EN_BY_ZH: Record<string, string> = {
  '檢視': 'View',
  '編輯': 'Edit',
  '建立': 'Create',
  '刪除': 'Delete',
  '複製': 'Duplicate',
  '匯出': 'Export',
  '匯入': 'Import',
  '下載': 'Download',
  '發布': 'Publish',
  '控制': 'Control',
  '管理': 'Manage',
  '調整申請': 'Request Adjustment',
  '撤銷申請': 'Revoke Request',
  '審核駁回': 'Review / Reject',
  '部署／啟用': 'Deploy / Activate',
  '執行降級': 'Execute Degraded Mode',
  '新增計劃': 'Create Plan',
  '編輯計劃': 'Edit Plan',
  '刪除計劃': 'Delete Plan',
  '部署／停用': 'Deploy / Deactivate',
  '設定服務範圍': 'Configure Service Scope',
  '編輯／儲存': 'Edit / Save',
  '人工確認': 'Acknowledge / Report',
  '匯出報表': 'Export Report',
  '設定來源與標籤': 'Configure Sources & Tabs',
  '管理錄影政策': 'Manage Recording Policy',
  '下載片段': 'Download Clip',
  '刪除錄影': 'Delete Recording',
  '執行查詢／異動': 'Execute Query / Mutation',
  '預覽／執行歷史清理': 'Preview / Run History Cleanup',
  '修改自動保留政策': 'Modify Retention Policy',
};

const ACTION_CODE_FALLBACK: Record<string, string> = {
  view: 'View',
  edit: 'Edit',
  create: 'Create',
  delete: 'Delete',
  duplicate: 'Duplicate',
  export: 'Export',
  import: 'Import',
  download: 'Download',
  publish: 'Publish',
  control: 'Control',
  manage: 'Manage',
};

export function translatePermissionModuleName(moduleKey: string, name: string, lang?: string | null): string {
  if (!isEnglishLocale(lang)) return name;
  return PERMISSION_MODULE_EN_BY_KEY[moduleKey] ?? PERMISSION_MODULE_EN_BY_ZH[name.trim()] ?? name;
}

export function translatePermissionPageName(moduleKey: string, pageKey: string, name: string, lang?: string | null): string {
  if (!isEnglishLocale(lang)) return name;
  return PERMISSION_PAGE_EN_BY_KEY[`${moduleKey}.${pageKey}`] ?? PERMISSION_PAGE_EN_BY_ZH[name.trim()] ?? name;
}

export function translatePermissionActionName(code: string, action: string, name: string, lang?: string | null): string {
  if (!isEnglishLocale(lang)) return name;
  return (
    PERMISSION_ACTION_EN_BY_CODE[code]
    ?? PERMISSION_ACTION_EN_BY_ZH[name.trim()]
    ?? ACTION_CODE_FALLBACK[action]
    ?? name
  );
}

const EXACT_ERROR_EN: Record<string, string> = {
  '帳號或密碼錯誤。連續輸錯 5 次會暫時鎖定 15 分鐘，鎖定期間即使密碼正確也無法登入；可請管理員重設密碼立即解除':
    'Incorrect account or password. 5 consecutive failed attempts temporarily lock the account for 15 minutes (even with the correct password); ask an administrator to reset your password to unlock immediately.',
  '帳號或密碼不正確': 'Incorrect account or password.',
  '帳號或密碼錯誤': 'Incorrect account or password.',
  '密碼錯誤': 'Incorrect password.',
  '帳號不存在、停用或暫時鎖定': 'Account does not exist, is disabled, or is temporarily locked.',
  '帳號已鎖定': 'Account is locked.',
  '帳號已停用': 'Account has been disabled.',
  '請先登入': 'Please sign in first.',
  '權限不足': 'Insufficient permissions.',
  'CSRF 驗證失敗': 'CSRF verification failed.',
  '密碼須至少 8 字元並包含大小寫英文字母及數字':
    'Password must be at least 8 characters and include uppercase, lowercase, and numbers.',
  '角色不可重複': 'Duplicate roles are not allowed.',
  '帳號名稱已存在': 'Account name already exists.',
  '帳號不存在': 'Account not found.',
  '不可刪除目前登入帳號': 'Cannot delete the currently signed-in account.',
  '不可刪除最後一個有效最高管理者': 'Cannot delete the last active super administrator.',
  '這個帳號的角色已被其他人修改，請重新整理後再改（你這次的修改沒有存）':
    'This account’s roles were modified by another user. Please refresh and try again (your changes were not saved).',
  '此修改會讓系統失去有效最高管理者': 'This change would leave the system without an active super administrator.',
  '角色不存在': 'Role not found.',
  '角色名稱已存在': 'Role name already exists.',
  '角色已由其他使用者更新，請重新載入': 'This role was updated by another user. Please reload.',
  '內建最高管理員角色的權限不可修改': 'Built-in Super Administrator permissions cannot be modified.',
  '系統內建角色不可刪除': 'Built-in system roles cannot be deleted.',
  '包含不存在的角色': 'Contains a non-existent role.',
  '不可授予自己沒有的權限': 'You cannot grant permissions that you do not hold.',
  '權限不可重複': 'Duplicate permissions are not allowed.',
  '包含不存在的權限': 'Contains a non-existent permission.',
  '角色至少需要一項檢視權限': 'A role must include at least one View permission.',
};

export function translateAccessError(message: string, lang?: string | null): string {
  if (!isEnglishLocale(lang) || !message) return message;
  const trimmed = message.trim();
  if (EXACT_ERROR_EN[trimmed]) return EXACT_ERROR_EN[trimmed];
  const lockMatch = /^連續輸錯\s*(\d+)\s*次會暫時鎖定\s*(\d+)\s*分鐘/.exec(trimmed);
  if (lockMatch) {
    return `${lockMatch[1]} consecutive failed attempts temporarily lock the account for ${lockMatch[2]} minutes. Please ask an administrator to reset your password to unlock immediately.`;
  }
  if (trimmed.includes('帳號或密碼') && trimmed.includes('鎖定')) {
    return 'Incorrect account or password. Repeated failed attempts temporarily lock the account; ask an administrator to reset your password to unlock immediately.';
  }
  if (trimmed.startsWith('帳號已鎖定')) {
    return 'Account is temporarily locked. Ask an administrator to reset your password to unlock immediately.';
  }
  const boundMatch = /^此角色仍綁定\s*(\d+)\s*個帳號，無法刪除$/.exec(trimmed);
  if (boundMatch) {
    return `Cannot delete: this role is still assigned to ${boundMatch[1]} account(s).`;
  }
  const viewReqMatch = /^(.+)\s*必須同時包含所屬頁面的檢視權限$/.exec(trimmed);
  if (viewReqMatch) {
    const actionEn = PERMISSION_ACTION_EN_BY_ZH[viewReqMatch[1].trim()] ?? viewReqMatch[1].trim();
    return `${actionEn} also requires the View permission of its page.`;
  }
  if (trimmed.includes('、')) {
    return trimmed
      .split('、')
      .map((part) => translateAccessError(part, lang))
      .join('; ');
  }
  return message;
}
