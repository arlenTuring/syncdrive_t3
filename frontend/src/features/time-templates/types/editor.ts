import i18n from '../../../i18n';
import { enFleetMap } from '../../../i18n/locales/sections/fleetMap.en';
import { zhFleetMap } from '../../../i18n/locales/sections/fleetMap.zh';
import { recommendFleetRowCount } from '../utils/recommendFleetRowCount';

function activeTtExt() {
  return i18n.language?.startsWith('en')
    ? enFleetMap.wizardsExt.timeTemplates
    : zhFleetMap.wizardsExt.timeTemplates;
}

function ttFormat(template: string, params?: Record<string, string | number>): string {
  let out = template;
  if (params) {
    for (const [k, v] of Object.entries(params)) {
      out = out.replaceAll(`{{${k}}}`, String(v));
    }
  }
  return out;
}

function ttExtText(
  key: Exclude<
    keyof typeof zhFleetMap.wizardsExt.timeTemplates,
    'desc' | 'incomplete' | 'hover' | 'fleetTips'
  >,
  params?: Record<string, string | number>,
): string {
  const full = `wizardsExt.timeTemplates.${key}`;
  if (i18n.exists(full)) return i18n.t(full, params);
  return ttFormat(activeTtExt()[key], params);
}

function ttTaskTypeLabel(key: TaskTypeKey): string {
  if (key === 'maneuver') return ttExtText('maneuver');
  return i18n.t(`timeTemplates.taskTypes.${key}`);
}

export const VEHICLE_CAPACITY_MIN = 1;
export const VEHICLE_CAPACITY_MAX = 200;
export const VEHICLE_CAPACITY_DEFAULT = 50;
export const VEHICLE_CAPACITY_MARKS = [50, 100, 150, 200] as const;

export function computeCapacityPphpd(
  vehicleCapacity: number,
  headwaySeconds: number | null,
): number {
  if (headwaySeconds == null || headwaySeconds <= 0) return 0;
  return Math.round((vehicleCapacity * 3600) / headwaySeconds);
}

/** pphpd 反推等效班距（秒）；與 computeCapacityPphpd 互為近似反運算 */
export function computeHeadwaySecondsFromPphpd(
  vehicleCapacity: number,
  pphpd: number | null,
): number | null {
  if (pphpd == null || pphpd <= 0 || vehicleCapacity <= 0) return null;
  return Math.round((vehicleCapacity * 3600) / pphpd);
}

export type TimeSlotAttribute = {
  id: string;
  name: string;
  color: string;
  headwaySeconds: number | null;
  capacityPphpd: number;
  isDraft: boolean;
};

export const ATTRIBUTE_COLOR_PALETTE = [
  '#90A1B9',
  '#9AE600',
  '#05DF72',
  '#00D492',
  '#00D5BE',
  '#00D3F2',
  '#00BCFF',
  '#51A2FF',
  '#7C86FF',
  '#A684FF',
  '#C27AFF',
  '#ED6BFF',
  '#FB64B6',
  '#FF637E',
  '#FF6467',
  '#FF8904',
  '#FFBA00',
  '#FFDF20',
] as const;

export function defaultAttributeColor(index: number): string {
  return ATTRIBUTE_COLOR_PALETTE[index % ATTRIBUTE_COLOR_PALETTE.length];
}

export function createDraftAttribute(index: number): TimeSlotAttribute {
  return {
    id: `attr-${Date.now()}`,
    name: '',
    color: defaultAttributeColor(index),
    headwaySeconds: null,
    capacityPphpd: 0,
    isDraft: true,
  };
}

export function formatHeadwayLabel(seconds: number | null): string {
  if (seconds == null || seconds <= 0) return '—';
  return ttExtText('headwaySecSpaced', { seconds });
}

export function formatCapacityLabel(pphpd: number): string {
  return `${pphpd.toLocaleString('en-US')} pphpd`;
}

export type TimeSlotInterval = {
  id: string;
  attributeId: string;
  name: string;
  startTime: string; // HH:mm
  endTime: string; // HH:mm
  isDraft: boolean;
};

export function createDraftInterval(attributeId = ''): TimeSlotInterval {
  return {
    id: `slot-${Date.now()}`,
    attributeId,
    name: '',
    startTime: '',
    endTime: '',
    isDraft: true,
  };
}

export function intervalDurationTableLabel(startTime: string, endTime: string): string {
  const mins = resolveIntervalDurationMinutes(startTime, endTime);
  if (mins == null || mins <= 0) return ttExtText('zeroHours');
  const hh = Math.floor(mins / 60);
  const mm = mins % 60;
  if (hh === 0 && mm === 0) return ttExtText('zeroHours');
  if (mm === 0) return ttExtText('hoursCompact', { h: hh });
  if (hh === 0) return ttExtText('minutesCompact', { m: mm });
  return ttExtText('hmCompact', { h: hh, m: mm });
}

/**
 * 整備任務固定五類（充電／洗車／保養／行檢／待命），各自在場域設定 step 2
 * 有對應設施分類，加上正線共六種。
 *
 * 洗車（`washing`）與保養（`servicing`）是<strong>各自獨立</strong>的類型：
 * 模板上排洗車就是洗車、排保養就是保養，不再是「休息窗口內由系統決定」。
 * 兩者的整備設施不同（洗車 W 系、保養 M 系），出場站因此也不同。
 */
export type TaskTypeKey =
  | 'passenger'
  | 'charging'
  | 'inspection'
  | 'standby'
  | 'maneuver'
  | 'servicing'
  | 'washing';

/** 排班引擎產物：過渡空檔沿用 idle；調度＝整備後開往首班起點站 */
export type ScheduleEngineTaskType = TaskTypeKey | 'idle' | 'dispatch';

const TASK_TYPE_KEYS: readonly TaskTypeKey[] = [
  'passenger',
  'charging',
  'inspection',
  'standby',
  'maneuver',
  'servicing',
  'washing',
];

export const TASK_TYPE_OPTIONS: Array<{
  key: TaskTypeKey;
  readonly label: string;
}> = TASK_TYPE_KEYS.map((key) => ({
  key,
  get label() {
    return ttTaskTypeLabel(key);
  },
}));

function ttDescBullet(key: keyof typeof zhFleetMap.wizardsExt.timeTemplates.desc): string {
  const full = `wizardsExt.timeTemplates.desc.${key}`;
  if (i18n.exists(full)) return i18n.t(full);
  return activeTtExt().desc[key];
}

/** 時間模板任務類型說明（側欄 chip 提示用） */
export const TASK_TYPE_DESCRIPTIONS: Record<
  TaskTypeKey,
  { readonly title: string; readonly bullets: string[] }
> = {
  passenger: {
    get title() { return ttTaskTypeLabel('passenger'); },
    get bullets() {
      return [ttDescBullet('passenger1'), ttDescBullet('passenger2'), ttDescBullet('passenger3')];
    },
  },
  charging: {
    get title() { return ttTaskTypeLabel('charging'); },
    get bullets() {
      return [ttDescBullet('charging1'), ttDescBullet('charging2'), ttDescBullet('charging3')];
    },
  },
  inspection: {
    get title() { return ttTaskTypeLabel('inspection'); },
    get bullets() {
      return [ttDescBullet('inspection1'), ttDescBullet('inspection2'), ttDescBullet('inspection3')];
    },
  },
  standby: {
    get title() { return ttTaskTypeLabel('standby'); },
    get bullets() {
      return [ttDescBullet('standby1'), ttDescBullet('standby2'), ttDescBullet('standby3')];
    },
  },
  maneuver: {
    get title() { return ttTaskTypeLabel('maneuver'); },
    get bullets() {
      return [ttDescBullet('maneuver1'), ttDescBullet('maneuver2'), ttDescBullet('maneuver3')];
    },
  },
  servicing: {
    get title() { return ttTaskTypeLabel('servicing'); },
    get bullets() {
      return [ttDescBullet('servicing1'), ttDescBullet('servicing2'), ttDescBullet('servicing3')];
    },
  },
  washing: {
    get title() { return ttTaskTypeLabel('washing'); },
    get bullets() {
      return [ttDescBullet('washing1'), ttDescBullet('washing2'), ttDescBullet('washing3')];
    },
  },
};

/**
 * 舊資料的任務類型代碼。`wash` 早年就是洗車，現在洗車有了自己的
 * `washing` 類型，直譯回去比併進保養忠實（併進保養會讓車被算成從
 * M 系設施出場，實際上它在 W 系）。`idle`／`maintenance` 沒有更貼切的
 * 對應，仍歸保養。
 */
const LEGACY_SCHEDULE_TASK_TYPE_MAP: Record<string, TaskTypeKey> = {
  idle: 'servicing',
  maintenance: 'servicing',
  wash: 'washing',
};

export function migrateLegacyScheduleTaskType(raw: unknown): TaskTypeKey | null {
  if (typeof raw !== 'string') return null;
  const mapped = LEGACY_SCHEDULE_TASK_TYPE_MAP[raw];
  if (mapped) return mapped;
  return parseTaskTypeKey(raw);
}

export function parseTaskTypeKey(raw: unknown): TaskTypeKey | null {
  if (typeof raw !== 'string') return null;
  return TASK_TYPE_OPTIONS.some((item) => item.key === raw) ? (raw as TaskTypeKey) : null;
}

export function resolveTaskTypeLabel(key: TaskTypeKey | null | undefined): string {
  if (!key) return ttExtText('unset');
  return TASK_TYPE_OPTIONS.find((item) => item.key === key)?.label ?? key;
}

export function isMainlineTaskType(key: TaskTypeKey | null | undefined): boolean {
  return key === 'passenger';
}

/**
 * 待命與機動：車停著候用、沒有實際作業。排班引擎對兩者用同一套規則，
 * 差別只在停車格（整備任務各自的設施）、卡片代號與顯示名稱。
 */
export function isStandbyLikeTaskType(key: string | null | undefined): boolean {
  return key === 'standby' || key === 'maneuver';
}

export function isServicingWindowTaskType(key: TaskTypeKey | null | undefined): boolean {
  return key === 'servicing' || key === 'washing';
}

export const PERIOD_LEGEND_FALLBACK: Array<{ readonly label: string; chipClass: string }> = [
  {
    get label() { return i18n.t('timeTemplates.periodFallback.lateNight'); },
    chipClass: 'border-violet-500/40 bg-violet-500/20 text-violet-200',
  },
  {
    get label() { return i18n.t('timeTemplates.periodFallback.offPeak'); },
    chipClass: 'border-status-success-light bg-status-success-light text-status-success',
  },
  {
    get label() { return i18n.t('timeTemplates.periodFallback.peak'); },
    chipClass: 'border-status-warning-light bg-status-warning-light text-status-warning',
  },
];

export const PERIOD_CHIP_CLASSES = [
  'border-violet-500/40 bg-violet-500/20 text-violet-200',
  'border-status-success-light bg-status-success-light text-status-success',
  'border-status-warning-light bg-status-warning-light text-status-warning',
  'border-border-theme-light bg-surface-theme text-text-theme',
  'border-status-warning-light bg-status-warning-light text-status-warning',
];

export const ATTRIBUTES_PANEL_HEIGHT_PX = 132;
/**
 * 步驟列與「時段屬性」面板頂部之間的距離（px）。
 * 調小 → 整塊時段屬性面板往上移動（不會蓋住步驟列）。
 */
export const ATTRIBUTES_PANEL_TOP_GAP_PX = 2;
/** 面板頂部內距；調小 → 標題＋卡片在面板內部往上 */
export const ATTRIBUTES_PANEL_PADDING_TOP_PX = 3;
/** 標題列（時段屬性／滑桿／新增）上方額外內距 */
export const ATTRIBUTES_PANEL_HEADER_PADDING_TOP_PX = 4;
/** Step1「時段屬性」與「時段區間」兩塊之間的間距 */
export const STEP_OPERATING_SLOTS_GAP_PX = 8;
/** 步驟列（營運時段／任務排班／整體預覽）與下方內容區的間距 */
export const CREATE_TEMPLATE_STEPPER_CONTENT_GAP_PX = 12;
export const ATTRIBUTE_CARD_WIDTH_PX = 180;
export const ATTRIBUTE_CARD_HEIGHT_PX = 80;
export const ATTRIBUTE_CARD_HEADER_ROW_PX = 28;
export const ATTRIBUTE_CARD_FIELD_HEIGHT_PX = 22;

/** Step 1「時段設定」時間軸區塊（原 100px 外框 × 0.85） */
export const INTERVAL_TIMELINE_HEIGHT_PX = 68;
export const INTERVAL_TIMELINE_INNER_HEIGHT_PX = 77; // 90px × 0.85
export const INTERVAL_TIMELINE_AXIS_HEIGHT_PX = 23; // 38px × 0.85
export const INTERVAL_TIMELINE_ROW_HEIGHT_PX = 43; // 51px × 0.85
export const INTERVAL_TIMELINE_BAR_HEIGHT_PX = 43; // 50px × 0.85

export const INTERVAL_TABLE_HEADER_HEIGHT_PX = 30;
/** 清單每一列：下拉／時間輸入框高度 */
export const INTERVAL_TABLE_FIELD_HEIGHT_PX = 26;
/** 清單每一列：儲存格上下內距 */
export const INTERVAL_TABLE_ROW_PADDING_Y_PX = 6;
/** 清單每一列：確認／編輯／刪除按鈕尺寸 */
export const INTERVAL_TABLE_ACTION_SIZE_PX = 32;
/** 「時段區間」面板最小高度；有剩餘空間時會自動撐滿到底部 */
export const INTERVALS_PANEL_HEIGHT_PX = 368;
/** Modal 內容區底部內距（調小可讓時段區間更靠近 footer） */
export const CREATE_TEMPLATE_MODAL_CONTENT_PADDING_BOTTOM_PX = 0;

export const SCHEDULE_ROW_COUNT_INITIAL = 1;
export const SCHEDULE_ROW_COUNT_MAX = 99;
export const SCHEDULE_SLOT_MINUTES = 30;
export const SCHEDULE_VISIBLE_SLOTS = 48; // 24h × 30min
export const SCHEDULE_DAY_MINUTES = 24 * 60;
export const SCHEDULE_SLOT_WIDTH_DEFAULT = 144; // 120px × 1.2
/** 時軸縮放滑桿最左：預設寬度的 1/3.5；最右：預設寬度。 */
export const SCHEDULE_SLOT_WIDTH_ZOOM_FACTOR = 3.5;
export const SCHEDULE_SLOT_WIDTH_MIN = SCHEDULE_SLOT_WIDTH_DEFAULT / SCHEDULE_SLOT_WIDTH_ZOOM_FACTOR;

/**
 * 班表格線的時間刻度縮放（調整步驟工具列的 −／＋）。
 *
 * 乘在<strong>自動格寬之上</strong>，不是取代它——自動格寬是依當次產出的最短
 * 班次算出「時間字串塞得下」的寬度，那個判斷仍然成立，縮放只是在它上面
 * 整體放大縮小。
 */
export const GRID_ZOOM_MIN = 0.4;
export const GRID_ZOOM_MAX = 3;
export const GRID_ZOOM_STEP = 0.2;
export function clampGridZoom(zoom: number): number {
  if (!Number.isFinite(zoom)) return 1;
  // 先吸附到步進格，避免浮點累加飄出 1.0000000000000002 這種值
  const snapped = Math.round(zoom / GRID_ZOOM_STEP) * GRID_ZOOM_STEP;
  return Math.min(GRID_ZOOM_MAX, Math.max(GRID_ZOOM_MIN, Number(snapped.toFixed(2))));
}

/** 班表時軸刻度文字色（00:00、00:30…） */
export const SCHEDULE_TIME_AXIS_TEXT_CLASS = 'text-text-primary';
/** 無營運時段上的時軸刻度 */
export const SCHEDULE_TIME_AXIS_TEXT_INACTIVE_CLASS = 'text-text-tertiary';

export function hexToRgba(hex: string, alpha: number): string {
  const normalized = hex.replace('#', '');
  if (normalized.length !== 6) return `rgba(124, 134, 255, ${alpha})`;
  const r = Number.parseInt(normalized.slice(0, 2), 16);
  const g = Number.parseInt(normalized.slice(2, 4), 16);
  const b = Number.parseInt(normalized.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

/** Opaque mix of accent on base — covers inactive stripe layer underneath. */
export function blendHexOnBase(
  hex: string,
  amount: number,
  baseHex = '#141417',
): string {
  const parse = (color: string): [number, number, number] => {
    const n = color.replace('#', '');
    if (n.length !== 6) return [20, 20, 23];
    return [
      Number.parseInt(n.slice(0, 2), 16),
      Number.parseInt(n.slice(2, 4), 16),
      Number.parseInt(n.slice(4, 6), 16),
    ];
  };
  const [br, bg, bb] = parse(baseHex);
  const [fr, fg, fb] = parse(hex);
  const t = Math.min(1, Math.max(0, amount));
  return `rgb(${Math.round(br * (1 - t) + fr * t)}, ${Math.round(bg * (1 - t) + fg * t)}, ${Math.round(bb * (1 - t) + fb * t)})`;
}

/** Figma TaskBar: base + 16% tint → opaque fill (no bleed over grid). */
export function taskTypeBarBackground(
  baseHex: string,
  tintRgb: [number, number, number],
  tintAlpha = 0.16,
): string {
  const tintHex = `#${tintRgb.map((c) => c.toString(16).padStart(2, '0')).join('')}`;
  return blendHexOnBase(tintHex, tintAlpha, baseHex);
}

export type MinuteRange = { start: number; end: number };

/**
 * 一個時段在鐘面上覆蓋到的區段。<strong>跨午夜就是兩段。</strong>
 *
 * 這是整份時間模板處理「時段」的<strong>唯一入口</strong>——營運底色、
 * 任務可排區間、時段缺口偵測、班距查詢全都吃它回傳的區段陣列，
 * 所以只要這裡切得對，跨午夜就會一路成立，不必每個消費端各自判斷一次。
 * （回傳陣列這件事本來就在，先前只是遇到「結束 ≤ 開始」直接回 null。）
 *
 * <code>23:00–01:00</code> ＝ <code>[23:00, 24:00]</code> ＋ <code>[00:00, 01:00]</code>；
 * 開始與結束相同視為<strong>整整一天</strong>（零長度的時段沒有意義）。
 */
export function resolveIntervalMinuteRanges(
  startTime: string,
  endTime: string,
): MinuteRange[] {
  const start = parseIntervalStartMinutes(startTime);
  const end = parseIntervalEndMinutes(endTime);
  if (start == null || end == null) return [];
  if (end > start) return [{ start, end }];
  if (end === start) return [{ start: 0, end: SCHEDULE_DAY_MINUTES }];
  const ranges: MinuteRange[] = [];
  if (start < SCHEDULE_DAY_MINUTES) ranges.push({ start, end: SCHEDULE_DAY_MINUTES });
  if (end > 0) ranges.push({ start: 0, end });
  return ranges;
}

/** 一個時段實際有多長（分鐘）；跨午夜也算得出來。無法解析回 null */
export function resolveIntervalDurationMinutes(
  startTime: string,
  endTime: string,
): number | null {
  const ranges = resolveIntervalMinuteRanges(startTime, endTime);
  if (ranges.length === 0) return null;
  return ranges.reduce((sum, range) => sum + (range.end - range.start), 0);
}

export function parseIntervalMinuteRanges(intervals: TimeSlotInterval[]): MinuteRange[] {
  return intervals
    .flatMap((slot) => resolveIntervalMinuteRanges(slot.startTime, slot.endTime))
    .sort((a, b) => a.start - b.start);
}

function mergeMinuteRanges(ranges: MinuteRange[]): MinuteRange[] {
  if (ranges.length === 0) return [];
  const merged: MinuteRange[] = [{ ...ranges[0] }];
  for (let i = 1; i < ranges.length; i += 1) {
    const prev = merged[merged.length - 1];
    const cur = ranges[i];
    if (cur.start <= prev.end) {
      prev.end = Math.max(prev.end, cur.end);
    } else {
      merged.push({ ...cur });
    }
  }
  return merged;
}

/** Portions of [barStart, barEnd) that fall outside all active operating intervals. */
export function getInactiveRangesWithinBar(
  barStart: number,
  barEnd: number,
  activeRanges: MinuteRange[],
): MinuteRange[] {
  if (barEnd <= barStart) return [];
  const merged = mergeMinuteRanges(activeRanges);
  if (merged.length === 0) {
    return [{ start: barStart, end: barEnd }];
  }

  const inactive: MinuteRange[] = [];
  let cursor = barStart;

  for (const active of merged) {
    if (active.end <= barStart) continue;
    if (active.start >= barEnd) break;

    const gapEnd = Math.min(active.start, barEnd);
    if (gapEnd > cursor) {
      inactive.push({ start: cursor, end: gapEnd });
    }
    cursor = Math.max(cursor, active.end);
    if (cursor >= barEnd) return inactive;
  }

  if (cursor < barEnd) {
    inactive.push({ start: cursor, end: barEnd });
  }
  return inactive;
}

/** True when [start, end) lies entirely inside active operating intervals. */
export function isRangeWithinActiveIntervals(
  start: number,
  end: number,
  activeRanges: MinuteRange[],
): boolean {
  if (end <= start) return false;
  if (activeRanges.length === 0) return false;
  return getInactiveRangesWithinBar(start, end, activeRanges).length === 0;
}

export function isScheduleSlotActive(
  col: number,
  durationMinutes: number,
  activeRanges: MinuteRange[],
): boolean {
  const start = col * SCHEDULE_SLOT_MINUTES;
  return isRangeWithinActiveIntervals(start, start + durationMinutes, activeRanges);
}

export const SCHEDULE_TASK_MIN_DURATION_MINUTES = 1;

/** 時刻刻度（秒）：與排班引擎 S3 整點對齊一致，允許 x分00／10／20／30／40／50 秒 */
export const SCHEDULE_TIME_ALIGN_SECONDS = 10;

export function snapSecondsToScheduleAlign(seconds: number): number {
  if (SCHEDULE_TIME_ALIGN_SECONDS <= 0) return Math.round(seconds);
  return Math.round(seconds / SCHEDULE_TIME_ALIGN_SECONDS) * SCHEDULE_TIME_ALIGN_SECONDS;
}

/**
 * 只對齊到 10 秒格，<strong>不夾在 [0, 一天]</strong>。
 *
 * 班表格線是無限捲動的（左右各接一份同樣的一天），拖曳時游標會落在相鄰的
 * 日拷貝上，此時「相對於本份拷貝的分鐘數」本來就會是負的或超過 1440，
 * 夾住就永遠拖不過午夜。要夾的地方自己夾，這裡只負責對格。
 */
export function snapScheduleMinuteUnbounded(minute: number): number {
  if (!Number.isFinite(minute)) return 0;
  return snapSecondsToScheduleAlign(Math.round(minute * 60)) / 60;
}

/** 將分鐘值對齊到 10 秒格（例如 2分05秒 → 2分10秒，不會變成 3分） */
export function clampScheduleMinute(minute: number): number {
  const clamped = Math.min(SCHEDULE_DAY_MINUTES, Math.max(0, minute));
  const snappedSeconds = snapSecondsToScheduleAlign(Math.round(clamped * 60));
  return Math.min(SCHEDULE_DAY_MINUTES, Math.max(0, snappedSeconds / 60));
}

/**
 * 拉伸右緣時把結束時刻收回到營運時段內。
 *
 * <strong>不夾在 24:00。</strong>任務條可以跨午夜（結束時刻存成 &gt; 1440），
 * 資料模型、正規化、重疊判定早就都改好了，只有這裡還留著舊的
 * <code>clampScheduleMinute</code>，於是右緣拖到 24:00 就再也拉不動——
 * 使用者拉得出跨午夜的<strong>區間</strong>卻拉不出跨午夜的<strong>任務</strong>
 * （2026-08-12 補上；同一批跨午夜改動裡漏掉的最後一處）。
 * 上限改成「一整天」——一根任務條最長就是一個日循環，再長就會蓋到自己。
 *
 * 落在營運時段內的判定改用日循環版：跨午夜的兩段都要落在裡面。
 */
export function clampRangeEndToActiveIntervals(
  start: number,
  proposedEnd: number,
  activeRanges: MinuteRange[],
): number {
  let end = Math.min(
    start + SCHEDULE_DAY_MINUTES,
    Math.max(start + SCHEDULE_TASK_MIN_DURATION_MINUTES, proposedEnd),
  );
  while (
    end > start + SCHEDULE_TASK_MIN_DURATION_MINUTES
    && !isTaskWithinActiveIntervalsOnDayCycle(
      { startMinute: start, durationMinutes: end - start },
      activeRanges,
    )
  ) {
    end -= 1;
  }
  return end;
}

export function clampRangeStartToActiveIntervals(
  proposedStart: number,
  end: number,
  activeRanges: MinuteRange[],
): number {
  let start = clampScheduleMinute(
    Math.min(end - SCHEDULE_TASK_MIN_DURATION_MINUTES, proposedStart),
  );
  while (
    start < end - SCHEDULE_TASK_MIN_DURATION_MINUTES
    && !isRangeWithinActiveIntervals(start, end, activeRanges)
  ) {
    start += 1;
  }
  return start;
}

export function snapMinuteToScheduleSlot(minute: number): number {
  return Math.round(minute / SCHEDULE_SLOT_MINUTES) * SCHEDULE_SLOT_MINUTES;
}

export function normalizeScheduleTask(task: ScheduleTask): ScheduleTask {
  const start = clampScheduleMinute(
    Math.min(task.startMinute, SCHEDULE_DAY_MINUTES - SCHEDULE_TASK_MIN_DURATION_MINUTES),
  );
  const minDurationSeconds = SCHEDULE_TASK_MIN_DURATION_MINUTES * 60;
  let durationSeconds = snapSecondsToScheduleAlign(Math.round(task.durationMinutes * 60));
  durationSeconds = Math.max(minDurationSeconds, durationSeconds);
  /**
   * 上限是<strong>一整天</strong>，不是「從開始到午夜」。
   *
   * 原本是 <code>SCHEDULE_DAY_MINUTES − start</code>——那等於規定任務條不准
   * 越過 24:00。於是拖曳那邊算得再對（21:30 起、跨到隔天 01:00），
   * 一進到這裡時長就被砍成 150 分、結束硬切在午夜，畫面上看起來就是
   * 「拖到 00:00 就卡住」（2026-08-10 使用者一直跨不過去，原因在這裡不在拖曳）。
   */
  durationSeconds = Math.min(durationSeconds, SCHEDULE_DAY_MINUTES * 60);
  durationSeconds = snapSecondsToScheduleAlign(durationSeconds);
  const duration = durationSeconds / 60;
  const option = TASK_TYPE_OPTIONS.find((t) => t.key === task.taskType);
  return {
    ...task,
    startMinute: start,
    durationMinutes: duration,
    label: option?.label ?? task.label,
  };
}

export function updateScheduleTask(
  tasks: ScheduleTask[],
  taskId: string,
  patch: Partial<ScheduleTask>,
): ScheduleTask[] {
  return tasks.map((task) =>
    task.id === taskId ? normalizeScheduleTask({ ...task, ...patch }) : task,
  );
}

/** True when [start, end) overlaps another task on the same row (excluding taskId). */
export function findScheduleTaskOverlap(
  taskId: string,
  rowIndex: number,
  startMinute: number,
  endMinute: number,
  tasks: ScheduleTask[],
): boolean {
  if (endMinute <= startMinute) return false;
  return tasks.some((other) => {
    if (other.id === taskId) return false;
    if (other.rowIndex !== rowIndex) return false;
    const otherStart = other.startMinute;
    const otherEnd = other.startMinute + other.durationMinutes;
    return startMinute < otherEnd && otherStart < endMinute;
  });
}

/**
 * 同列其他任務在日循環上的三份拷貝（前一天、當天、後一天）。
 *
 * 條子可以跨午夜（結束記成 1440 以上），別的任務也可能跨午夜；把對方攤成三份拷貝，
 * 下面兩支夾制就能用單純的線性比較，同時看得到「繞回去蓋住清晨那幾根」的情況。
 */
function otherTaskCopiesOnDayCycle(
  taskId: string,
  rowIndex: number,
  tasks: ScheduleTask[],
): Array<{ start: number; end: number }> {
  const copies: Array<{ start: number; end: number }> = [];
  for (const other of tasks) {
    if (other.id === taskId || other.rowIndex !== rowIndex) continue;
    for (const shift of [-SCHEDULE_DAY_MINUTES, 0, SCHEDULE_DAY_MINUTES]) {
      copies.push({
        start: other.startMinute + shift,
        end: other.startMinute + other.durationMinutes + shift,
      });
    }
  }
  return copies;
}

/**
 * 拉伸右緣時，不可延伸到同列其他任務的開始時間之前。
 *
 * 只處理<strong>縮右緣解得掉</strong>的重疊：對方從這根條子的開始之後才開始。
 * 對方蓋住這根條子開頭的那種重疊，縮右緣解不掉，不在這裡處理——硬縮只會把條子壓到
 * 最短，拖移時還會把原本要停靠的位置弄丟（2026-11-15 修正：往右拖撞到鄰居時沒有停在
 * 鄰居前面）。
 */
export function clampRangeEndAwayFromOverlappingTasks(
  taskId: string,
  rowIndex: number,
  start: number,
  proposedEnd: number,
  tasks: ScheduleTask[],
): number {
  let end = proposedEnd;
  for (const other of otherTaskCopiesOnDayCycle(taskId, rowIndex, tasks)) {
    if (other.start > start && end > other.start) {
      end = other.start;
    }
  }
  return Math.max(start + SCHEDULE_TASK_MIN_DURATION_MINUTES, end);
}

/**
 * 拉伸左緣時，不可延伸到同列其他任務的結束時間之後。
 *
 * 與 {@link clampRangeEndAwayFromOverlappingTasks} 對稱：只處理對方在這根條子結束之前
 * 就結束的重疊（縮左緣解得掉）。
 */
export function clampRangeStartAwayFromOverlappingTasks(
  taskId: string,
  rowIndex: number,
  proposedStart: number,
  end: number,
  tasks: ScheduleTask[],
): number {
  let start = proposedStart;
  for (const other of otherTaskCopiesOnDayCycle(taskId, rowIndex, tasks)) {
    if (other.end < end && start < other.end) {
      start = other.end;
    }
  }
  return Math.min(end - SCHEDULE_TASK_MIN_DURATION_MINUTES, start);
}

/** 水平拖移任務時，在維持時長不變的前提下取得合法開始分鐘。 */
export function clampTaskMoveStart(
  taskId: string,
  rowIndex: number,
  duration: number,
  proposedStart: number,
  activeRanges: MinuteRange[],
  tasks: ScheduleTask[],
): number {
  /**
   * 拖過午夜：整段繞回鐘面（開始 23:5x、結束落在 1440 之後）。
   *
   * 只有在<strong>繞過去之後真的可行</strong>時才採用——同列不撞別的任務、
   * 整段都落在營運時段內。不可行就退回原本的線性夾制，行為跟以前一模一樣，
   * 所以這是一條純粹的新分支，不會動到既有情形。
   */
  const wrappedStart = ((proposedStart % SCHEDULE_DAY_MINUTES) + SCHEDULE_DAY_MINUTES)
    % SCHEDULE_DAY_MINUTES;
  const wrapsMidnight = wrappedStart + duration > SCHEDULE_DAY_MINUTES + 1e-9;
  if (wrapsMidnight && duration < SCHEDULE_DAY_MINUTES) {
    const candidate = {
      startMinute: clampScheduleMinute(wrappedStart),
      durationMinutes: duration,
    };
    const clashes = tasks.some(
      (other) =>
        other.id !== taskId
        && other.rowIndex === rowIndex
        && tasksOverlapOnDayCycle(candidate, other),
    );
    if (!clashes && isTaskWithinActiveIntervalsOnDayCycle(candidate, activeRanges)) {
      return candidate.startMinute;
    }
  }

  let start = clampScheduleMinute(
    Math.max(0, Math.min(SCHEDULE_DAY_MINUTES - duration, proposedStart)),
  );
  let end = start + duration;

  start = clampRangeStartAwayFromOverlappingTasks(taskId, rowIndex, start, end, tasks);
  end = start + duration;
  end = clampRangeEndAwayFromOverlappingTasks(taskId, rowIndex, start, end, tasks);
  start = end - duration;

  start = clampRangeStartToActiveIntervals(start, end, activeRanges);
  end = start + duration;
  if (!isRangeWithinActiveIntervals(start, end, activeRanges)) {
    end = clampRangeEndToActiveIntervals(start, end, activeRanges);
    start = end - duration;
    start = clampRangeStartToActiveIntervals(start, end, activeRanges);
  }

  return Math.max(0, Math.min(SCHEDULE_DAY_MINUTES - duration, start));
}

/* ── Schedule Task (Step 2) ── */

export type ScheduleTask = {
  id: string;
  rowIndex: number;        // 1-based row (vehicle number)
  taskType: TaskTypeKey;
  startMinute: number;     // minutes from 00:00
  durationMinutes: number; // default 30
  label: string;           // task display name
  /**
   * 模板原始開始（分鐘）。引擎讓渡／進場溢出可能把 `startMinute` 往後推；
   * 保留此值讓後續讓渡可在幽靈正線被推走後縮回模板開頭。
   */
  templateStartMinute?: number;
  /**
   * 這個整備最多可以被正線佔掉開頭幾秒（含進場移動）。來源是整備任務設定的
   * 「正線優先讓渡餘裕」，超過一小時的整備取「一整輪」與設定值較大者。排班引擎填入。
   */
  yieldAllowanceSeconds?: number;
  /**
   * 掛車階段規劃這一趟時所用的路線 instance。
   *
   * <strong>為什麼要記下來：時刻是依「某一條特定路線的佔用秒數」算出來的。</strong>
   * 掛車階段（<code>assignDirectionalDepartures</code>）先決定整輪跑哪幾條、各佔多久，
   * 據此排出發車錨點；路線指派階段（<code>assignRoutes</code>）之後又<strong>各自
   * 重新推導</strong>一次該跑哪一條。兩邊只要有任何一點不同步，時刻就會對應到
   * 另一條路線的佔用秒數。
   *
   * 2026-08-16 實測：兩階段相位差一格，掛車依
   * <code>S2W上行&gt;T3上行</code>（佔用 180 秒）把下一個錨點放在 180 秒後，
   * 指派卻在同一格放 <code>T3上行&gt;N2W上行</code>（最快 210 秒），
   * 直接產生 34 則 ANCHOR_CONFLICT。
   *
   * 記下規劃當下的決定、讓指派照著走，這一整類「兩邊各自推導」的錯位就結構性消失。
   * 非掛車產生的任務沒有這個欄位，指派階段維持原本的推導邏輯。
   */
  plannedRouteInstanceId?: string;
  /**
   * 這一趟屬於哪一個交路（同一台車依 Step 4 successor chain 連續展開的一整輪）；
   * 同一交路的每一腿都是同一個值。掛車階段展開時寫入，非掛車產生的任務沒有這個
   * 欄位。只用來識別／分類，不影響排班決策。
   */
  cycleChainId?: string;
  /** 這一趟所屬交路的起班脈衝時刻（秒，自 00:00 起，可能 ≥ 86400 表示延續到隔天） */
  cycleOriginSecond?: number;
  /** 這一趟所屬交路起班脈衝當下落在哪個時段（TimeSlotInterval.id） */
  cycleOriginIntervalId?: string;
  /**
   * 這一趟所屬交路起班脈衝當下的班距目標（秒）——掛車階段展開整條交路時，
   * 每一腿的同方向班距檢查（{@link cycleViolatesSameRouteHeadway}）用的都是這個值，
   * 不是各腿自己當下時刻所在時段重新查一次。
   *
   * <strong>為什麼要記下來，不之後用時刻重新查。</strong>已在尖峰起班的交路，後續
   * 站位讓渡／班距修復可能把某一腿的時刻挪到跨過時段邊界之後；那時候用「當下時刻」
   * 重新查時段，會把整條交路在尖峰時就已經合法的班距，誤判成要用離峰的較嚴門檻。
   * 交路的班距基準在起班那一刻就定了，不會因為後面哪一腿被挪動而改變。
   */
  cycleHeadwayTargetSeconds?: number;
  /** 承接的班距脈衝識別（見 schedule-engine 的 ServicePulseRecord）；同一輪每一腿都相同 */
  servicePulseId?: string;
};

/**
 * 機動＝備用車候用；跟待命一樣是停著，但要一眼分得出是備用線。
 * 顏色取屬性色票的橘色（色票 orange-400），底色是把它疊在待命的深灰上，不另外寫色碼。
 */
const ATTRIBUTE_STANDBY_BASE = '#3F3F46';
const ATTRIBUTE_STANDBY_TEXT = '#F4F4F5';

function maneuverColors(): { bar: string; base: string; bg: string; text: string } {
  const bar = ATTRIBUTE_COLOR_PALETTE[15];
  const tint = [1, 3, 5].map((at) => parseInt(bar.slice(at, at + 2), 16)) as [number, number, number];
  return {
    bar,
    base: ATTRIBUTE_STANDBY_BASE,
    bg: taskTypeBarBackground(ATTRIBUTE_STANDBY_BASE, tint),
    text: ATTRIBUTE_STANDBY_TEXT,
  };
}

/** Figma TaskBar colors — opaque bg so bars don't shift hue over the grid. */
export const TASK_TYPE_COLORS: Record<
  TaskTypeKey,
  { bar: string; base: string; bg: string; text: string }
> = {
  inspection: {
    bar: '#EFB100',
    base: '#42381E',
    bg: taskTypeBarBackground('#42381E', [239, 177, 0]),
    text: '#F3F4F6',
  },
  passenger: {
    bar: '#2B7FFF',
    base: '#1D2F4E',
    bg: taskTypeBarBackground('#1D2F4E', [43, 127, 255]),
    text: '#F3F4F6',
  },
  charging: {
    bar: '#00C951',
    base: '#1C3C2B',
    bg: taskTypeBarBackground('#1C3C2B', [0, 201, 81]),
    text: '#F3F4F6',
  },
  servicing: {
    bar: '#AD46FF',
    base: '#382747',
    bg: taskTypeBarBackground('#382747', [173, 70, 255]),
    text: '#F3F4F6',
  },
  standby: {
    // 待命＝車在場內候用、沒有實際作業，用灰白色跟「正在做事」的任務區隔開
    bar: '#D4D4D8',
    base: ATTRIBUTE_STANDBY_BASE,
    bg: taskTypeBarBackground(ATTRIBUTE_STANDBY_BASE, [212, 212, 216]),
    text: ATTRIBUTE_STANDBY_TEXT,
  },
  maneuver: maneuverColors(),
  washing: {
    bar: '#00B8DB',
    base: '#123C46',
    bg: taskTypeBarBackground('#123C46', [0, 184, 219]),
    text: '#F3F4F6',
  },
};

export type TaskTypeColorSet = {
  bar: string;
  base: string;
  bg: string;
  text: string;
};

/** 排班引擎區塊用色（含過渡 idle） */
export const SCHEDULE_ENGINE_TASK_TYPE_COLORS: Record<ScheduleEngineTaskType, TaskTypeColorSet> = {
  ...TASK_TYPE_COLORS,
  idle: {
    bar: '#52525B',
    base: '#27272A',
    bg: taskTypeBarBackground('#27272A', [82, 82, 91]),
    text: '#A1A1AA',
  },
  dispatch: {
    bar: '#38BDF8',
    base: '#0C4A6E',
    bg: taskTypeBarBackground('#0C4A6E', [56, 189, 248]),
    text: '#BAE6FD',
  },
};

export function resolveScheduleEngineTaskTypeColors(
  taskType: ScheduleEngineTaskType | null | undefined,
): TaskTypeColorSet | null {
  if (!taskType) return null;
  return SCHEDULE_ENGINE_TASK_TYPE_COLORS[taskType] ?? null;
}

/**
 * 出場移動卡（整備設施 → 轉乘站）專用色卡。
 *
 * 這張卡常常只有 30 秒，寬度只有幾個 px，塞不下任何文字，
 * 所以刻意<strong>只用單一顏色</strong>、卡內不放內容，說明全部交給 hover。
 * 用中性石板灰：它不是載客班次，不該套任何一種營運色；
 * 灰階與格線同調，不會在密集的班表上搶視覺。
 */
export const YARD_EXIT_MOVE_COLOR_SET: TaskTypeColorSet = {
  bar: '#94A3B8',
  base: '#2A3341',
  bg: '#475569',
  text: '#E2E8F0',
};
export function migrateScheduleTasks(tasks: ScheduleTask[]): ScheduleTask[] {
  return tasks.map((task) => {
    const taskType = migrateLegacyScheduleTaskType(task.taskType) ?? 'servicing';
    return normalizeScheduleTask({ ...task, taskType });
  });
}

export function createScheduleTask(
  rowIndex: number,
  taskType: TaskTypeKey,
  startMinute: number,
): ScheduleTask {
  const option = TASK_TYPE_OPTIONS.find((t) => t.key === taskType);
  return {
    id: `task-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    rowIndex,
    taskType,
    startMinute,
    durationMinutes: SCHEDULE_SLOT_MINUTES,
    label: option?.label ?? taskType,
  };
}

/** 單列在營運時段內、尚未被任務覆蓋的時間區間。 */
/**
 * 一根任務條在鐘面上覆蓋到的區段。<strong>跨午夜就是兩段。</strong>
 *
 * 跟時段的 {@link resolveIntervalMinuteRanges} 同一個概念：切成鐘面區段之後，
 * 所有「排序、比重疊、找空隙」的線性算法原封不動就正確，不必每個地方各自
 * 處理一次繞回去。
 */
export function resolveTaskMinuteRanges(task: {
  startMinute: number;
  durationMinutes: number;
}): MinuteRange[] {
  const duration = Math.max(0, Math.min(SCHEDULE_DAY_MINUTES, task.durationMinutes));
  if (duration <= 0) return [];
  const start = ((task.startMinute % SCHEDULE_DAY_MINUTES) + SCHEDULE_DAY_MINUTES)
    % SCHEDULE_DAY_MINUTES;
  const end = start + duration;
  if (end <= SCHEDULE_DAY_MINUTES) return [{ start, end }];
  return [
    { start, end: SCHEDULE_DAY_MINUTES },
    { start: 0, end: end - SCHEDULE_DAY_MINUTES },
  ];
}

/** 兩根任務條在日循環上有沒有重疊（跨午夜的那根會被切成兩段來比） */
export function tasksOverlapOnDayCycle(
  a: { startMinute: number; durationMinutes: number },
  b: { startMinute: number; durationMinutes: number },
): boolean {
  const aRanges = resolveTaskMinuteRanges(a);
  const bRanges = resolveTaskMinuteRanges(b);
  return aRanges.some((one) =>
    bRanges.some((other) => one.start < other.end - 1e-9 && other.start < one.end - 1e-9));
}

/** 一根任務條是否整段都落在營運時段內（跨午夜的兩段都要落在裡面） */
export function isTaskWithinActiveIntervalsOnDayCycle(
  task: { startMinute: number; durationMinutes: number },
  activeRanges: MinuteRange[],
): boolean {
  const ranges = resolveTaskMinuteRanges(task);
  if (ranges.length === 0 || activeRanges.length === 0) return false;
  return ranges.every((range) =>
    isRangeWithinActiveIntervals(range.start, range.end, activeRanges));
}

export function computeUncoveredRangesForRow(
  rowIndex: number,
  tasks: ScheduleTask[],
  activeRanges: MinuteRange[],
): MinuteRange[] {
  if (activeRanges.length === 0) return [];

  // 跨午夜的任務條在鐘面上是兩段；切開之後底下的線性掃描原封不動就正確
  const rowTasks = tasks
    .filter((task) => task.rowIndex === rowIndex)
    .flatMap((task) => resolveTaskMinuteRanges(task))
    .sort((a, b) => a.start - b.start);

  const mergedActive = mergeMinuteRanges(activeRanges);
  const uncovered: MinuteRange[] = [];

  for (const active of mergedActive) {
    let cursor = active.start;
    for (const task of rowTasks) {
      if (task.end <= active.start) continue;
      if (task.start >= active.end) break;

      const gapEnd = Math.min(task.start, active.end);
      if (gapEnd > cursor) {
        uncovered.push({ start: cursor, end: gapEnd });
      }
      cursor = Math.max(cursor, task.end);
      if (cursor >= active.end) break;
    }
    if (cursor < active.end) {
      uncovered.push({ start: cursor, end: active.end });
    }
  }

  return uncovered;
}

/** 營運時段內、尚無任務覆蓋的缺漏（含列號）。 */
export type ScheduleTimeGap = MinuteRange & {
  rowIndex: number;
};

/** 列出所有列在營運時段內的時間缺漏（短於最小任務時長者略過）。 */
export function listScheduleTimeGaps(
  rowCount: number,
  tasks: ScheduleTask[],
  activeRanges: MinuteRange[],
  minDurationMinutes = SCHEDULE_TASK_MIN_DURATION_MINUTES,
): ScheduleTimeGap[] {
  if (rowCount <= 0 || activeRanges.length === 0) return [];
  const gaps: ScheduleTimeGap[] = [];
  for (let rowIndex = 1; rowIndex <= rowCount; rowIndex += 1) {
    for (const range of computeUncoveredRangesForRow(rowIndex, tasks, activeRanges)) {
      if (range.end - range.start < minDurationMinutes) continue;
      gaps.push({ rowIndex, start: range.start, end: range.end });
    }
  }
  return gaps;
}

/** 為所有列的營運時段空餘時間建立填補任務。 */
export function buildTasksToFillEmptyScheduleSlots(
  rowCount: number,
  tasks: ScheduleTask[],
  activeRanges: MinuteRange[],
  taskType: TaskTypeKey,
): ScheduleTask[] {
  if (rowCount <= 0 || activeRanges.length === 0) return [];

  const option = TASK_TYPE_OPTIONS.find((t) => t.key === taskType);
  const created: ScheduleTask[] = [];
  let seq = 0;

  for (let rowIndex = 1; rowIndex <= rowCount; rowIndex += 1) {
    const gaps = computeUncoveredRangesForRow(rowIndex, tasks, activeRanges);
    for (const gap of gaps) {
      const durationMinutes = gap.end - gap.start;
      if (durationMinutes < SCHEDULE_TASK_MIN_DURATION_MINUTES) continue;
      created.push(
        normalizeScheduleTask({
          id: `task-fill-${Date.now()}-${seq}-${rowIndex}-${gap.start}`,
          rowIndex,
          taskType,
          startMinute: gap.start,
          durationMinutes,
          label: option?.label ?? taskType,
        }),
      );
      seq += 1;
    }
  }

  return created;
}

export function formatMinutesToTime(minutes: number): string {
  const totalSeconds = snapSecondsToScheduleAlign(Math.round(minutes * 60));
  const hh = Math.floor(totalSeconds / 3600);
  const mm = Math.floor((totalSeconds % 3600) / 60);
  const ss = totalSeconds % 60;
  if (ss === 0) {
    return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
  }
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}:${String(ss).padStart(2, '0')}`;
}

export function parseTimeToMinutes(time: string): number | null {
  const m = /^(\d{1,2}):(\d{2})(?::(\d{2}))?$/.exec(time.trim());
  if (!m) return null;
  const hh = Number(m[1]);
  const mm = Number(m[2]);
  const ss = m[3] != null ? Number(m[3]) : 0;
  if (hh > 24 || mm > 59) return null;
  if (ss > 59) return null;
  if (hh === 24 && (mm > 0 || ss > 0)) return null;
  const totalSeconds = snapSecondsToScheduleAlign(hh * 3600 + mm * 60 + ss);
  if (totalSeconds > SCHEDULE_DAY_MINUTES * 60) return null;
  return totalSeconds / 60;
}

/** Start of an operating interval (00:00 = day start; 24:00 invalid). */
export function parseIntervalStartMinutes(time: string): number | null {
  const minutes = parseTimeToMinutes(time);
  if (minutes == null || minutes >= SCHEDULE_DAY_MINUTES) return null;
  return minutes;
}

/** End of an operating interval (00:00 / 24:00 = end of day). */
export function parseIntervalEndMinutes(time: string): number | null {
  const minutes = parseTimeToMinutes(time);
  if (minutes == null) return null;
  if (minutes === 0 || minutes === SCHEDULE_DAY_MINUTES) return SCHEDULE_DAY_MINUTES;
  if (minutes > SCHEDULE_DAY_MINUTES) return null;
  return minutes;
}

/**
 * 時段範圍合法嗎。<strong>跨午夜是合法的</strong>（23:00–01:00）。
 *
 * 唯一不合法的是「兩個時刻解析不出來」；開始等於結束視為整整一天。
 *
 * 上下游全部吃 {@link resolveIntervalMinuteRanges} 切出來的區段陣列：
 * 營運底色、任務可排區間、時段缺口偵測、發車脈衝（<code>generateDepartures</code>）、
 * 班距檢查（<code>validate</code>）、運能趨勢（<code>buildCapacityTrend</code>）、
 * 分析報表。跨午夜在每一段都是「兩段」而不是特例。
 */
export function isValidIntervalRange(startTime: string, endTime: string): boolean {
  return resolveIntervalMinuteRanges(startTime, endTime).length > 0;
}

export function formatMinutesAsDuration(totalMinutes: number): string {
  const mins = Math.max(0, totalMinutes);
  const hh = Math.floor(mins / 60);
  const mm = mins % 60;
  if (hh === 0) return ttExtText('minutesSpaced', { m: mm });
  if (mm === 0) return ttExtText('hoursSpaced', { h: hh });
  return ttExtText('hmSpaced', { h: hh, m: mm });
}

export function intervalDurationLabel(startTime: string, endTime: string): string {
  const mins = resolveIntervalDurationMinutes(startTime, endTime);
  if (mins == null || mins <= 0) return '—';
  return formatMinutesAsDuration(mins);
}

export type TimeTemplateEditorDraft = {
  name: string;
  vehicleCapacity: number;
  attributes: TimeSlotAttribute[];
  intervals: TimeSlotInterval[];
  tasks: ScheduleTask[];
  scheduleRowCount: number;
};

export type CreateTemplateStep = 1 | 2 | 3;

export const CREATE_TEMPLATE_STEPS: Array<{ step: CreateTemplateStep; readonly label: string }> = [
  { step: 1, get label() { return i18n.t('timeTemplates.createWizard.steps.1'); } },
  { step: 2, get label() { return i18n.t('timeTemplates.createWizard.steps.2'); } },
  { step: 3, get label() { return i18n.t('timeTemplates.createWizard.steps.3'); } },
];

/** DB sentinel for untitled draft name (matched by backend) */
export const TIME_TEMPLATE_UNTITLED_NAME = zhFleetMap.wizardsExt.timeTemplates.untitledName;

export function resolveTimeTemplateDraftName(name: string): string {
  const trimmed = name.trim();
  return trimmed || TIME_TEMPLATE_UNTITLED_NAME;
}

/** 從 DB 載入後還原編輯器輸入（預設名稱顯示為空白） */
export function displayTimeTemplateDraftName(storedName: string): string {
  const trimmed = storedName.trim();
  if (
    !trimmed
    || trimmed === TIME_TEMPLATE_UNTITLED_NAME
    || trimmed === enFleetMap.wizardsExt.timeTemplates.untitledName
  ) {
    return '';
  }
  return trimmed;
}

export function emptyEditorDraft(name = ''): TimeTemplateEditorDraft {
  return {
    name,
    vehicleCapacity: VEHICLE_CAPACITY_DEFAULT,
    attributes: [],
    intervals: [],
    tasks: [],
    scheduleRowCount: SCHEDULE_ROW_COUNT_INITIAL,
  };
}

export function isCreateTemplateStep1Complete(draft: TimeTemplateEditorDraft): boolean {
  const hasTitle = draft.name.trim().length > 0;
  const hasDraftAttribute = draft.attributes.some((attr) => attr.isDraft);
  const confirmedIntervals = draft.intervals.filter((slot) => !slot.isDraft);
  return (
    hasTitle
    && !hasDraftAttribute
    && confirmedIntervals.length > 0
    && confirmedIntervals.every((slot) => (
      isValidIntervalRange(slot.startTime, slot.endTime)
      && slot.attributeId.length > 0
      && slot.name.trim().length > 0
    ))
  );
}

function ttIncompleteText(
  key: keyof typeof zhFleetMap.wizardsExt.timeTemplates.incomplete,
  params?: Record<string, string | number>,
): string {
  const full = `wizardsExt.timeTemplates.incomplete.${key}`;
  if (i18n.exists(full)) return i18n.t(full, params);
  return ttFormat(activeTtExt().incomplete[key], params);
}

/** 「下一步」按不下去時，直接說缺哪一欄（BUG-055）；可以繼續時回 null */
export function createTemplateStepIncompleteReason(step: CreateTemplateStep, draft: TimeTemplateEditorDraft): string | null {
  if (isCreateTemplateStepComplete(step, draft)) return null;
  if (step === 1) {
    if (!draft.name.trim()) return ttIncompleteText('missingName');
    if (draft.attributes.some((attr) => attr.isDraft)) return ttIncompleteText('draftAttr');
    const confirmed = draft.intervals.filter((slot) => !slot.isDraft);
    if (confirmed.length === 0) return ttIncompleteText('needInterval');
    if (confirmed.some((slot) => !slot.name.trim())) return ttIncompleteText('intervalMissingName');
    if (confirmed.some((slot) => !slot.attributeId)) return ttIncompleteText('intervalMissingAttr');
    if (confirmed.some((slot) => !isValidIntervalRange(slot.startTime, slot.endTime))) return ttIncompleteText('intervalInvalidRange');
  }
  if (step === 2) {
    const ranges = parseIntervalMinuteRanges(draft.intervals.filter((slot) => !slot.isDraft));
    if (ranges.length === 0) return ttIncompleteText('needStep1Intervals');
    const gaps = listScheduleTimeGaps(draft.scheduleRowCount, draft.tasks, ranges);
    if (gaps.length > 0) return ttIncompleteText('scheduleGaps', { count: gaps.length });
  }
  return ttIncompleteText('generic');
}

/** 任務排班完成：營運時段內每一列都沒有可放任務的時間缺漏。 */
export function isCreateTemplateStep2Complete(draft: TimeTemplateEditorDraft): boolean {
  const confirmedIntervals = draft.intervals.filter((slot) => !slot.isDraft);
  const activeRanges = parseIntervalMinuteRanges(confirmedIntervals);
  if (activeRanges.length === 0) return false;
  return listScheduleTimeGaps(draft.scheduleRowCount, draft.tasks, activeRanges).length === 0;
}

export function isCreateTemplateStepComplete(
  step: CreateTemplateStep,
  draft: TimeTemplateEditorDraft,
): boolean {
  if (step === 1) return isCreateTemplateStep1Complete(draft);
  if (step === 2) return isCreateTemplateStep2Complete(draft);
  return true;
}

/** 步驟是否可點選／進入（整體預覽需任務排班已無缺漏）。 */
export function isCreateTemplateStepUnlocked(
  step: CreateTemplateStep,
  maxReachedStep: CreateTemplateStep,
  draft: TimeTemplateEditorDraft,
): boolean {
  if (step > maxReachedStep) return false;
  if (step >= 3 && !isCreateTemplateStep2Complete(draft)) return false;
  return true;
}

export function serializeEditorDraftBody(draft: TimeTemplateEditorDraft): Record<string, unknown> {
  const vehicleCapacity = Number.isFinite(draft.vehicleCapacity) && draft.vehicleCapacity > 0
    ? Math.round(draft.vehicleCapacity)
    : VEHICLE_CAPACITY_DEFAULT;
  return {
    editorVersion: 1,
    vehicleCapacity,
    attributes: draft.attributes.map((attr) => ({
      ...attr,
      // 編輯中超過上限的班距先當作沒填，畫面上會提示；不把不可能的值寫進草稿
      headwaySeconds: isHeadwayValid(attr.headwaySeconds) ? attr.headwaySeconds : null,
      // 寫回時以目前載運量重算，避免舊資料 pphpd 與載運量脫鉤
      capacityPphpd: computeCapacityPphpd(vehicleCapacity, attr.headwaySeconds),
    })),
    intervals: draft.intervals,
    tasks: draft.tasks,
    scheduleRowCount: draft.scheduleRowCount,
  };
}

export type StoredTemplatePreviewData = {
  /** 車體載運量（人／車）；舊模板缺欄時會由屬性 pphpd／班距回推或落回預設 */
  vehicleCapacity: number;
  attributes: TimeSlotAttribute[];
  intervals: TimeSlotInterval[];
  tasks: ScheduleTask[];
  scheduleRowCount: number;
};

/**
 * 自模板 body 解析車體載運量。
 * 優先讀 `vehicleCapacity`；缺漏時依屬性 capacityPphpd × headway 反推；再不行用預設。
 */
export function resolveVehicleCapacityFromBody(
  body: Record<string, unknown>,
  attributes: TimeSlotAttribute[] = [],
): number {
  const raw = body.vehicleCapacity;
  if (typeof raw === 'number' && Number.isFinite(raw) && raw > 0) {
    return Math.round(raw);
  }
  if (typeof raw === 'string' && raw.trim() !== '') {
    const parsed = Number(raw);
    if (Number.isFinite(parsed) && parsed > 0) return Math.round(parsed);
  }

  for (const attr of attributes) {
    if (attr.isDraft) continue;
    const headway = attr.headwaySeconds;
    const pphpd = attr.capacityPphpd;
    if (headway == null || headway <= 0 || !Number.isFinite(pphpd) || pphpd <= 0) continue;
    const inferred = Math.round((pphpd * headway) / 3600);
    if (inferred > 0) return inferred;
  }

  return VEHICLE_CAPACITY_DEFAULT;
}

export function parseStoredTemplateBody(body: Record<string, unknown>): StoredTemplatePreviewData {
  const attributes = Array.isArray(body.attributes)
    ? (body.attributes as TimeSlotAttribute[]).filter((item) => !item.isDraft)
    : [];
  const intervals = Array.isArray(body.intervals)
    ? (body.intervals as TimeSlotInterval[]).filter((item) => !item.isDraft)
    : [];
  const tasksRaw = Array.isArray(body.tasks) ? (body.tasks as ScheduleTask[]) : [];
  const tasks = migrateScheduleTasks(tasksRaw);
  const scheduleRowCount = typeof body.scheduleRowCount === 'number' && body.scheduleRowCount > 0
    ? body.scheduleRowCount
    : SCHEDULE_ROW_COUNT_INITIAL;
  const vehicleCapacity = resolveVehicleCapacityFromBody(body, attributes);

  return { vehicleCapacity, attributes, intervals, tasks, scheduleRowCount };
}

export function buildEditorDraftFromStored(
  name: string,
  body: Record<string, unknown>,
): TimeTemplateEditorDraft {
  const attributes = Array.isArray(body.attributes)
    ? (body.attributes as TimeSlotAttribute[])
    : [];
  const intervals = Array.isArray(body.intervals)
    ? (body.intervals as TimeSlotInterval[])
    : [];
  const tasksRaw = Array.isArray(body.tasks) ? (body.tasks as ScheduleTask[]) : [];
  const tasks = migrateScheduleTasks(tasksRaw);
  const scheduleRowCount = typeof body.scheduleRowCount === 'number' && body.scheduleRowCount > 0
    ? body.scheduleRowCount
    : SCHEDULE_ROW_COUNT_INITIAL;
  const vehicleCapacity = resolveVehicleCapacityFromBody(body, attributes);

  return {
    name: displayTimeTemplateDraftName(name),
    vehicleCapacity,
    attributes,
    intervals,
    tasks,
    scheduleRowCount,
  };
}

export type AttributeIntervalLegend = {
  attributeId: string;
  name: string;
  color: string;
  timeRangesLabel: string;
  headwaySeconds: number | null;
  capacityPphpd: number;
};

/** 時段屬性名稱長度預算：8 個中文或 12 個英文字元（混合按比例計算）。 */
export const ATTRIBUTE_NAME_MAX_UNITS = 12;

function attributeNameCharUnits(char: string): number {
  if (/[\u4e00-\u9fff\u3400-\u4dbf\uf900-\ufaff]/.test(char)) return 1.5;
  const code = char.charCodeAt(0);
  if (code >= 0xff01 && code <= 0xff5e) return 1.5;
  return 1;
}

export function measureAttributeNameUnits(text: string): number {
  let units = 0;
  for (const char of text) {
    units += attributeNameCharUnits(char);
  }
  return units;
}

/** 班距上限（秒），與後端草稿檢查一致（BUG-040） */
export const HEADWAY_MAX_SECONDS = 3600;

export function isHeadwayValid(seconds: number | null | undefined): seconds is number {
  return seconds != null && Number.isFinite(seconds) && seconds > 0 && seconds <= HEADWAY_MAX_SECONDS;
}

export function isAttributeNameWithinLimit(text: string): boolean {
  return measureAttributeNameUnits(text) <= ATTRIBUTE_NAME_MAX_UNITS;
}

/** 輸入時截斷至名稱長度上限（中文 8 字 / 英文 12 字等效）。 */
export function clampAttributeNameInput(text: string): string {
  let units = 0;
  let result = '';
  for (const char of text) {
    const weight = attributeNameCharUnits(char);
    if (units + weight > ATTRIBUTE_NAME_MAX_UNITS) break;
    result += char;
    units += weight;
  }
  return result;
}

/** 時段屬性標籤：`名稱 | 班距 | 運能` */
export function formatAttributeLegendBadgeText(item: AttributeIntervalLegend): string {
  const headway =
    item.headwaySeconds != null && item.headwaySeconds > 0
      ? ttExtText('headwaySecCompact', { seconds: item.headwaySeconds })
      : '—';
  const capacity =
    item.capacityPphpd > 0
      ? `${item.capacityPphpd.toLocaleString('en-US')}pphpd`
      : '—';
  return `${item.name} | ${headway} | ${capacity}`;
}

export function formatAttributeLegendBadgeTitle(item: AttributeIntervalLegend): string {
  const ranges = item.timeRangesLabel.trim();
  return ranges ? `${item.name} (${ranges})` : item.name;
}

/** Group Step 1 intervals by attribute for Step 3 legend badges. */
export function buildAttributeIntervalLegends(
  intervals: TimeSlotInterval[],
  attributes: TimeSlotAttribute[],
): AttributeIntervalLegend[] {
  const byAttribute = new Map<string, TimeSlotInterval[]>();
  for (const slot of intervals) {
    if (slot.isDraft) continue;
    const list = byAttribute.get(slot.attributeId) ?? [];
    list.push(slot);
    byAttribute.set(slot.attributeId, list);
  }

  return attributes
    .filter((attr) => !attr.isDraft && byAttribute.has(attr.id))
    .map((attr) => {
      const slots = byAttribute.get(attr.id)!;
      slots.sort(
        (a, b) =>
          (parseTimeToMinutes(a.startTime) ?? 0) - (parseTimeToMinutes(b.startTime) ?? 0),
      );
      const timeRangesLabel = slots
        .map((slot) => `${slot.startTime}-${slot.endTime}`)
        .join(' ');
      return {
        attributeId: attr.id,
        name: attr.name,
        color: attr.color,
        timeRangesLabel,
        headwaySeconds: attr.headwaySeconds,
        capacityPphpd: attr.capacityPphpd,
      };
    });
}

/** 營運時段內某分鐘所屬的已確認時段（無則 null）。 */
export function findOperatingIntervalAtMinute(
  minute: number,
  intervals: TimeSlotInterval[],
): TimeSlotInterval | null {
  for (const slot of intervals) {
    if (slot.isDraft) continue;
    const ranges = resolveIntervalMinuteRanges(slot.startTime, slot.endTime);
    if (ranges.some((range) => minute >= range.start && minute < range.end)) {
      return slot;
    }
  }
  return null;
}

function ttHoverText(
  key: keyof typeof zhFleetMap.wizardsExt.timeTemplates.hover,
  params?: Record<string, string | number>,
): string {
  const full = `wizardsExt.timeTemplates.hover.${key}`;
  if (i18n.exists(full)) return i18n.t(full, params);
  return ttFormat(activeTtExt().hover[key], params);
}

export function formatSelectedIntervalHoverContent(
  interval: TimeSlotInterval,
  attribute: TimeSlotAttribute | undefined,
  estimatedTripSeconds?: number | null,
): { title: string; lines: string[] } {
  const intervalName = interval.name.trim() || ttExtText('unnamedInterval');
  const attributeName = attribute?.name.trim() || '—';
  const lines: string[] = [
    ttHoverText('time', { start: interval.startTime, end: interval.endTime }),
    ttHoverText('attribute', { name: attributeName }),
    ttHoverText('headway', { value: formatHeadwayLabel(attribute?.headwaySeconds ?? null) }),
    ttHoverText('capacity', { value: formatCapacityLabel(attribute?.capacityPphpd ?? 0) }),
  ];
  const headway = attribute?.headwaySeconds;
  const intervalDurationMinutes = resolveIntervalDurationMinutes(
    interval.startTime,
    interval.endTime,
  );
  const intervalDurationSeconds =
    intervalDurationMinutes != null && intervalDurationMinutes > 0
      ? intervalDurationMinutes * 60
      : null;
  const fleet = recommendFleetRowCount({
    cycleSeconds: estimatedTripSeconds ?? 0,
    headwaySeconds: headway ?? 0,
    intervalDurationSeconds,
  });
  if (fleet) {
    lines.push(
      ttHoverText('recommended', { count: fleet.recommended })
      + (fleet.recommended !== fleet.theoreticalMin
        ? ttHoverText('theoreticalMin', { count: fleet.theoreticalMin })
        : ''),
    );
  }
  return { title: intervalName, lines };
}

export function softHighlightRingStyle(color: string): { boxShadow: string } {
  return {
    boxShadow: `inset 0 0 0 1px ${hexToRgba(color, 0.78)}, 0 0 0 1px ${hexToRgba(color, 0.42)}`,
  };
}

/** 時段選取：貫穿時間軸＋甘特列的整欄包覆高亮 */
export function softHighlightColumnStyle(color: string): {
  boxShadow: string;
  backgroundColor: string;
} {
  return {
    boxShadow: `inset 0 0 0 1px ${hexToRgba(color, 0.82)}, inset 0 0 0 2px ${hexToRgba(color, 0.28)}`,
    backgroundColor: hexToRgba(color, 0.09),
  };
}

/**
 * 一個時段在軌道上要畫的色帶。<strong>跨午夜是兩條</strong>：日尾一條、日頭一條。
 *
 * 格線是日循環無限捲動的，兩份日拷貝實體相鄰，所以這兩條畫出來會接在一起，
 * 看起來就是連續的一條。
 */
export function resolveIntervalTrackLayouts(
  slot: TimeSlotInterval,
  slotWidthPx: number,
  scheduleSlotMinutes: number,
): Array<{ leftPx: number; widthPx: number }> {
  return resolveIntervalMinuteRanges(slot.startTime, slot.endTime).map((range) => ({
    leftPx: (range.start / scheduleSlotMinutes) * slotWidthPx,
    widthPx: ((range.end - range.start) / scheduleSlotMinutes) * slotWidthPx,
  }));
}

