/**
 * Runtime display localization for saved PostgreSQL `dashboard_planes` and live SQL/MQTT output.
 *
 * Saved plane JSON (`SyncDrive 總控大屏-規格對齊`, `SyncDrive 總控大屏 (3840×1080)`, etc.) is NEVER mutated;
 * widget views call `translateDashboardText(text, i18n.language)` at render time (when `!isEditMode` and
 * AFTER `colorRules` / status rule matching has evaluated against raw values).
 */

const EXACT_MAP: Record<string, string> = {
  // Saved plane titles & tabs
  'SyncDrive 總控大屏-規格對齊': 'SyncDrive Master Control (Spec Aligned)',
  'SyncDrive 總控大屏 (3840×1080)': 'SyncDrive Master Control (3840×1080)',
  'SyncDrive 總控大屏 (3840x1080)': 'SyncDrive Master Control (3840×1080)',
  '驗收 A': 'Acceptance A',
  '驗收 B': 'Acceptance B',
  '班表部署管理': 'Schedule Deployment',
  '班表部署總覽': 'Schedule Deployment Overview',

  // Master Control panel & section titles
  '事件中心': 'Event Center',
  '班次中心': 'Trip Center',
  '運能趨勢': 'Capacity Trend',
  '營運分佈': 'Operation Distribution',
  '車輛分佈': 'Vehicle Distribution',
  '整備分佈': 'Maintenance Distribution',
  '即時圖台': 'Live Map',
  '進站動態': 'Arrivals',
  '正線班次': 'Mainline Trips',
  '整備班次': 'Maintenance Trips',
  '整備班表': 'Maintenance',
  '事件輪播': 'Event Feed',
  '車輛狀態': 'Vehicle Status',
  '載具控制': 'Vehicle Control',
  '載具操作': 'Vehicle Control',
  '即時影像': 'Live Video',
  '數據統計': 'Statistics',
  '達成進度': 'Completion',
  '重大事件': 'Major Events',
  '班表清單': 'Schedule List',
  '班表調整申請': 'Schedule Change Requests',

  // Card field labels & KPI headers
  '下一站': 'Next Stop',
  '剩餘到站': 'ETA',
  '整備站點': 'Maintenance Slot',
  '開始': 'Start',
  '結束': 'End',
  '站點': 'Station',
  '發車': 'Dep.',
  '總共班次': 'Total Trips',
  '完成班次': 'Completed',
  '延誤班次': 'Delayed',
  '延誤分鐘': 'Delay (min)',
  '今日總事件': 'Total Events Today',
  '已處理事件': 'Handled',
  '未處理事件': 'Unhandled',
  '已確認事件': 'Handled',
  '未確認事件': 'Unhandled',
  '當前運能': 'Current Capacity',
  '目標走勢': 'Target Trend',
  '目標數值': 'Target',
  '即時數值': 'Live',
  '可用數值': 'Available',
  '下段數值': 'Next Slot',
  '時間': 'Time',
  '數值': 'Value',
  '指標': 'Metric',
  '進度': 'Progress',
  '載具': 'Vehicle',
  '目前班表': 'Current Schedule',
  '執行班表': 'Current Schedule',
  '高運量班表': 'High-Capacity Schedule',
  '高運量班表 (進行中)': 'High-Capacity Schedule (Active)',

  // Table headers & actions
  '班次代號': 'Trip Code',
  '運行方向': 'Direction',
  '執行載具': 'Vehicle',
  '指派載具': 'Vehicle',
  '路線進度': 'Route Progress',
  '班次狀態': 'Status',
  '發車時間(預計/實際)': 'Departure (Sched./Actual)',
  '發車時間（預計/實際）': 'Departure (Sched./Actual)',
  '操作': 'Action',
  '查看詳情': 'Details',
  '詳情': 'Details',
  '查看...': 'Details',
  '整備類型': 'Maint. Type',
  '整備項目': 'Maint. Type',
  '整備進度': 'Progress',
  '進度狀態': 'Progress',
  '整備狀態': 'Status',
  '預計時間': 'Est. Time',
  '預計完成時間': 'Est. Time',
  '任務編號': 'Task ID',
  '審核人': 'Reviewer',
  '目前模式': 'Current Mode',
  '自駕啟動': 'Auto Start',
  '自駕停駛': 'Auto Stop',
  '系統重置': 'System Reset',

  // Empty & loading states
  '尚無事件': 'No events',
  '無更多事件': 'No more events',
  '查詢結果為空': 'No data',
  '尚無資料': 'No data',
  '暫無資料': 'No data',
  '無資料': 'No data',
  '讀取營運狀態…': 'Loading status…',
  '載入中…': 'Loading…',
  '載入資料…': 'Loading data…',
  '等待整備資料…': 'Waiting for maintenance data…',
  '等待格位資料…': 'Waiting for slot data…',
  '資料載入失敗': 'Failed to load data',
  '資料讀取失敗': 'Failed to load data',
  '未部署班表': 'No Schedule Deployed',
  '尚未部署班表': 'No Schedule Deployed',
  '尚未部署每日計畫': 'No Daily Plan Deployed',
  '目前班表未設定整備區塊': 'No maintenance sections in current schedule',
  '地圖上沒有這一類的格位': 'No slots of this type on map',
  '尚未設定（營運狀態來源）': 'Not configured (operation status source)',

  // Operation & fleet statuses
  '正常營運': 'Normal Service',
  '正線營運': 'Mainline',
  '營運中': 'In Service',
  '降級運轉中': 'Degraded Mode',
  '降級運轉': 'Degraded Mode',
  '調度暫停中': 'Dispatch Paused',
  '營運狀態未知': 'Status Unknown',
  '待命中': 'Standby',
  '整備中': 'In Maintenance',
  '停留中': 'Dwelling',
  '充電': 'Charging',
  '洗車': 'Washing',
  '保養': 'Service',
  '定期保養': 'Scheduled Service',
  '日常檢修': 'Daily Inspection',
  '行前檢查': 'Pre-Trip Check',
  '維修': 'Repair',
  '檢修': 'Inspection',
  '臨停': 'Temp Hold',
  '機動': 'Mobile',
  '調車': 'Maneuver',
  '調度': 'Dispatch',
  '過渡': 'Transition',
  '過渡班次卡': 'Transition Card',
  '營運': 'Service',
  '整備': 'Maintenance',
  '待命': 'Standby',
  '暫停': 'Hold',
  '出廠': 'Pull-out',
  '出場': 'Pull-out',
  '入廠': 'Pull-in',
  '進站': 'Arriving',
  '出站': 'Departing',
  '抵達': 'Arr.',
  '出發': 'Dep.',
  '通過': 'Pass',
  '開門': 'Door Open',
  '關門': 'Door Closed',
  '號誌': 'Signal',
  '告警': 'Alert',
  '告警旗標': 'Alert Flag',
  '故障旗標': 'Fault Flag',
  '音樂': 'Audio',
  '感測': 'Sensors',
  '線控': 'Drive-by-Wire',
  '運算': 'Compute',
  '通訊': 'Comms',
  '輛': 'veh',
  '分': 'min',
  '班次': 'trips',
  '剩餘': 'Left',
  '離線': 'Offline',

  // Maintenance prefixed labels
  '整備-保養': 'Maint - Service',
  '整備-充電': 'Maint - Charging',
  '整備-整備格': 'Maint - Bay',
  '整備-洗車': 'Maint - Washing',
  '整備-維修': 'Maint - Repair',
  '整備-臨停': 'Maint - Temp Hold',
  '整備-調度': 'Maint - Dispatch',

  // Trip / Event / Telemetry status literals
  '進行中': 'In Progress',
  '運行中': 'Running',
  '執行中': 'Running',
  '準備中': 'Preparing',
  '待檢': 'Pending Check',
  '待發': 'Pending',
  '待執行': 'Pending',
  '待確認': 'Pending Ack',
  '已結束': 'Completed',
  '已完成': 'Completed',
  '完成': 'Completed',
  '取消': 'Cancelled',
  '已取消': 'Cancelled',
  '已確認': 'Acknowledged',
  '未確認': 'Unacknowledged',
  '未分類': 'Uncategorized',
  '準時': 'On Time',
  '準點': 'On Time',
  '準點運行': 'On Time',
  '即將完成': 'Finishing Soon',
  '延誤': 'Delayed',
  '延遲': 'Delayed',
  '異常': 'Abnormal',
  '故障': 'Fault',
  '故障・待結案': 'Fault · Pending Close',
  '完成預估': 'Est. End',
  '預計開始': 'Sched. Start',
  '資料過期': 'Stale Data',
  '資料中斷': 'Data Interrupted',
  '資料暫停': 'Data Paused',
  '車端資料過期': 'Vehicle Data Stale',
  '時鐘失聯': 'Clock Offline',
  '時鐘查詢失敗': 'Clock Error',
  '通訊中斷，資料過期': 'Comm Lost · Stale Data',
  '逾時，仍在執行': 'Overdue · Still Running',
  '逾時，後續班次等待前班完成': 'Overdue · Holding Next Trip',
  '離線，收不到車輛回報': 'Offline · No telemetry',
  '逾時滯留': 'Overdue Dwell',

  // Station ETA card intents & countdown states
  '載客上行': 'Northbound',
  '載客下行': 'Southbound',
  '上行': 'Northbound',
  '下行': 'Southbound',
  '終點下車': 'Terminating',
  '停靠中 出發倒數': 'At Stop · Departing in',
  '出發倒數': 'Departing in',
  '即將出發': 'Departing Soon',
  '即將通過': 'Passing Soon',
  '通過倒數': 'Passing in',
  '即將到站': 'Arriving Soon',
  '到站倒數': 'Arriving in',
  '未設定站點': 'No Station Set',
  '在右側屬性面板填入停靠點（站點 ID）': 'Enter stop IDs in the right Properties panel',

  // Demo & live alert banners / event summaries
  '嚴重異常：運算模組故障': 'Critical: Compute Module Fault',
  '感測子系統異常': 'Sensor Subsystem Fault',
  '車輛狀態警告 · 請持續監控': 'Vehicle Warning · Keep Monitoring',
  '車輛離線 · 通訊中斷': 'Vehicle Offline · Comm Lost',
  '警示規則預覽（輪播）': 'Alert Rule Preview (Carousel)',
  '解除路口路權鎖定': 'Intersection Interlock Released',
  '路口路權已解除': 'Intersection Interlock Released',
  '路口聯鎖請求': 'Intersection Interlock Request',
  '請求路口路權鎖定': 'Intersection Interlock Request',
  '路徑受阻': 'Path Blocked',
  '偵測到障礙物': 'Obstacle Detected',
  '緊急停車': 'Emergency Stop',
};

const ACTION_CODE_PREFIX: Record<string, string> = {
  '待命': 'Standby',
  '暫停': 'Hold',
  '出廠': 'Pull-out',
  '出場': 'Pull-out',
  '入廠': 'Pull-in',
  '充電': 'Charging',
  '洗車': 'Washing',
  '保養': 'Service',
  '維修': 'Repair',
  '檢修': 'Inspection',
  '臨停': 'Temp Hold',
  '調度': 'Dispatch',
  '整備': 'Maint.',
};

const TIME_BAND_MAP: Record<string, string> = {
  '尖峰時段': 'Peak',
  '離峰時段': 'Off-Peak',
  '凌晨時段': 'Late Night',
};

export function translateDashboardText(text: string, lang: string): string {
  if (!text || !lang || !lang.toLowerCase().startsWith('en')) return text;

  const trimmed = text.trim();
  if (!trimmed) return text;

  const exact = EXACT_MAP[trimmed];
  if (exact !== undefined) return exact;

  // Station arrivals header: "T3 進站動態" -> "T3 Arrivals"
  let m = /^(.+?)\s*進站動態$/.exec(trimmed);
  if (m) return `${translateDashboardText(m[1], lang)} Arrivals`;

  // Mainline active vehicle ratio: "正線營運 4 / 4" -> "Mainline 4 / 4"
  m = /^正線營運\s*(\d+\s*\/\s*\d+)$/.exec(trimmed);
  if (m) return `Mainline ${m[1]}`;

  // Headway: "班距 03:00" -> "Headway 03:00"
  m = /^班距\s*(.+)$/.exec(trimmed);
  if (m) return `Headway ${translateDashboardText(m[1], lang)}`;

  // Departure / Start / End timestamps: "發車 08:00" -> "Dep. 08:00", "結束 08:30" -> "End 08:30"
  m = /^發車\s+(.+)$/.exec(trimmed);
  if (m) return `Dep. ${m[1]}`;

  m = /^開始\s+(.+)$/.exec(trimmed);
  if (m) return `Start ${m[1]}`;

  m = /^結束\s+(.+)$/.exec(trimmed);
  if (m) return `End ${m[1]}`;

  // Remaining trips: "剩餘 12 班次" -> "12 trips left"
  m = /^剩餘\s*(\d+)\s*班次$/.exec(trimmed);
  if (m) return `${m[1]} trips left`;

  // Dispatchable vehicles: "可調度 2 輛" / "可調度2輛" -> "2 dispatchable"
  m = /^可調度\s*(\d+)\s*輛$/.exec(trimmed);
  if (m) return `${m[1]} dispatchable`;

  // VTMS Bus title: "VTMS 巴士 · PMS01" -> "VTMS Bus · PMS01"
  m = /^VTMS\s*巴士\s*[·・]\s*(.+)$/.exec(trimmed);
  if (m) return `VTMS Bus · ${m[1]}`;

  // Minutes: "5 分" / "12分鐘" -> "5 min"
  m = /^([+-]?\d+(?:\.\d+)?)\s*分(?:鐘)?$/.exec(trimmed);
  if (m) return `${m[1]} min`;

  // Delay with minutes: "延誤+5分" / "延誤 3 分鐘" -> "Delayed +5m"
  m = /^延誤\s*\+?(\d+)\s*分(?:鐘)?$/.exec(trimmed);
  if (m) return `Delayed +${m[1]}m`;

  // Prefix + slot/facility code: "待命 D3", "出廠 E3", "充電 E1"
  m = /^(待命|暫停|出廠|出場|入廠|充電|洗車|保養|維修|檢修|臨停|調度|整備)\s+([A-Za-z0-9_-]+)$/.exec(trimmed);
  if (m) return `${ACTION_CODE_PREFIX[m[1]] ?? m[1]} ${m[2]}`;

  // Hold / Standby arrow intent: "暫停→載客上行" -> "Hold → Northbound"
  m = /^(暫停|待命)\s*→\s*(.+)$/.exec(trimmed);
  if (m) return `${ACTION_CODE_PREFIX[m[1]] ?? m[1]} → ${translateDashboardText(m[2], lang)}`;

  // Generic arrow chain: "A→B"
  if (trimmed.includes('→')) {
    const parts = trimmed.split('→').map((p) => translateDashboardText(p.trim(), lang));
    return parts.join(' → ');
  }

  // Capacity trend band caption: "尖峰時段 班距 180 秒 運量 1,200 pphp"
  m = /^(尖峰時段|離峰時段|凌晨時段)\s*班距\s*(\d+)\s*秒\s*運量\s*(.+)$/.exec(trimmed);
  if (m) return `${TIME_BAND_MAP[m[1]] ?? m[1]} · Headway ${m[2]}s · Capacity ${m[3]}`;

  // Current schedule execution header: "當前班表 執行於 00:00"
  m = /^當前班表\s*執行於\s*(.+)$/.exec(trimmed);
  if (m) return `Active Schedule · Since ${m[1]}`;

  // Prefix KPIs: "準點率 98%", "達成了 95%", "完成 12", "總共 20"
  m = /^準點率\s+(.+)$/.exec(trimmed);
  if (m) return `On-Time ${m[1]}`;

  m = /^達成了\s+(.+)$/.exec(trimmed);
  if (m) return `Achieved ${m[1]}`;

  m = /^完成\s+(.+)$/.exec(trimmed);
  if (m) return `Completed ${m[1]}`;

  m = /^總共\s+(.+)$/.exec(trimmed);
  if (m) return `Total ${m[1]}`;

  // Camera live stream header: "CAM-01  |  即時串流"
  m = /^([A-Za-z0-9_-]+)\s*[|｜]\s*即時串流$/.exec(trimmed);
  if (m) return `${m[1]} | Live Stream`;

  // Stale vehicle list: "資料過期：V01、V02"
  m = /^資料過期[：:]\s*(.+)$/.exec(trimmed);
  if (m) return `Stale Data: ${m[1].replace(/、/g, ', ')}`;

  // Last known position: "離線前位置：T3"
  m = /^離線前位置[：:]\s*(.+)$/.exec(trimmed);
  if (m) return `Last known: ${translateDashboardText(m[1], lang)}`;

  // Live event summaries on dashboard event carousel / feed
  m = /^車輛通訊中斷[：:]\s*(\d+)\s*秒沒有收到心跳$/.exec(trimmed);
  if (m) return `Vehicle comm lost: no heartbeat for ${m[1]}s`;

  m = /^(?:解除路口路權鎖定|路口路權(?:鎖定)?已解除)[：:·\s]+(.+)$/.exec(trimmed);
  if (m) return `Intersection Interlock Released: ${m[1]}`;

  m = /^(?:路口聯鎖請求|請求路口路權鎖定)[：:·\s]+(.+)$/.exec(trimmed);
  if (m) return `Intersection Interlock Request: ${m[1]}`;

  m = /^路徑受阻[：:·\s]+(.+)$/.exec(trimmed);
  if (m) return `Path Blocked: ${m[1]}`;

  m = /^偵測到障礙物[：:·\s]+(.+)$/.exec(trimmed);
  if (m) return `Obstacle Detected: ${m[1]}`;

  m = /^緊急停車[：:·\s]+(.+)$/.exec(trimmed);
  if (m) return `Emergency Stop: ${m[1]}`;

  m = /^班車(?:嚴重)?延誤[：:·\s]+(.+)$/.exec(trimmed);
  if (m) return `Trip Delayed: ${m[1]}`;

  // Common route / station direction names: "N2W上行" -> "N2W Northbound", "R1下行" -> "R1 Southbound"
  m = /^([A-Za-z0-9_-]+)\s*上行$/.exec(trimmed);
  if (m) return `${m[1]} Northbound`;

  m = /^([A-Za-z0-9_-]+)\s*下行$/.exec(trimmed);
  if (m) return `${m[1]} Southbound`;

  return text;
}
