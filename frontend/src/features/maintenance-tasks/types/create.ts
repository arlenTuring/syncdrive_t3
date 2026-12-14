import i18n from '../../../i18n';
import { enFleetMap } from '../../../i18n/locales/sections/fleetMap.en';
import { zhFleetMap } from '../../../i18n/locales/sections/fleetMap.zh';
import {
  isPositiveInteger,
  isPositiveIntegerBelow,
  isPositiveIntegerUpTo,
} from '../utils/numericInput';

function activeMaintExt() {
  return i18n.language?.startsWith('en')
    ? enFleetMap.wizardsExt.maintenanceTasks
    : zhFleetMap.wizardsExt.maintenanceTasks;
}

function maintFormat(template: string, params?: Record<string, string | number>): string {
  let out = template;
  if (params) {
    for (const [k, v] of Object.entries(params)) {
      out = out.replaceAll(`{{${k}}}`, String(v));
    }
  }
  return out;
}

function maintExtText(
  key: Exclude<keyof typeof zhFleetMap.wizardsExt.maintenanceTasks, 'incomplete'>,
  params?: Record<string, string | number>,
): string {
  const full = `wizardsExt.maintenanceTasks.${key}`;
  if (i18n.exists(full)) return i18n.t(full, params);
  return maintFormat(activeMaintExt()[key], params);
}

function maintIncompleteText(
  key: keyof typeof zhFleetMap.wizardsExt.maintenanceTasks.incomplete,
): string {
  const full = `wizardsExt.maintenanceTasks.incomplete.${key}`;
  if (i18n.exists(full)) return i18n.t(full);
  return activeMaintExt().incomplete[key];
}

export type CreateMaintenanceTaskStep = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8;

/** 目前步驟總數（第 8 步是任務檢視） */
export const MAINTENANCE_STEP_COUNT = 8;

/**
 * 表單資料版本。
 * - 1：舊版。調度任務廢除前（2026-08-10，8 步）與之後（7 步）都寫 1，分不出步驟編號。
 * - 2：7 步編號（第 7 步是任務檢視）。2026-11-28 在待命後面加了機動，讀回時第 7 步換成第 8 步。
 * - 3：步驟號一律是目前的 8 步編號，讀回不換算。
 */
export const MAINTENANCE_EDITOR_VERSION = 3;

/**
 * 把舊草稿存的步驟號換算成現在的步驟號。
 *
 * 調度任務原本是第 5 步，廢除後第 6～8 步各往前遞補一格。舊草稿裡存的
 * 步驟號如果不換算，使用者再打開會停在錯的步驟（曾經因為同一類錯位卡住過）。
 *
 * 舊 1–4 不動；舊 5（調度，已廢）落到現在的第 5 步（行檢）——那一步本來就是
 * 它的下一步；舊 6→5、7→6、8→7。
 */
function migrateStoredStep(raw: unknown, legacyEightSteps: boolean, sevenSteps: boolean): CreateMaintenanceTaskStep {
  if (typeof raw !== 'number' || !Number.isFinite(raw)) return 1;
  const old = Math.round(raw);
  if (old < 1) return 1;
  const sevenStep = !legacyEightSteps || old <= 4 ? old : Math.max(5, old - 1);
  // 7 步編號的第 7 步是任務檢視，現在任務檢視是第 8 步（第 7 步是新加的機動）
  const next = sevenSteps && sevenStep >= 7 ? sevenStep + 1 : sevenStep;
  return Math.min(MAINTENANCE_STEP_COUNT, next) as CreateMaintenanceTaskStep;
}

/**
 * 存的步驟號是不是舊的 8 步編號。
 *
 * 不能只看 editorVersion：調度任務廢除後到 v2 之前，存檔照樣寫 editorVersion 1，但步驟號已經是
 * 7 步編號；以前一律換算，結果每存一次、再打開就往前掉一格（7→6→5…，卡在第六步之前）。
 * 可靠的證據是舊版才寫的調度區段 parking：有它才是 8 步編號。
 */
function isLegacyEightStepBody(body: Record<string, unknown>): boolean {
  const version = typeof body.editorVersion === 'number' ? body.editorVersion : 1;
  return version < MAINTENANCE_EDITOR_VERSION && Object.prototype.hasOwnProperty.call(body, 'parking');
}

export const CREATE_MAINTENANCE_TASK_STEPS: Array<{
  step: CreateMaintenanceTaskStep;
  readonly label: string;
}> = ([1, 2, 3, 4, 5, 6, 7, 8] as const).map((step) => ({
  step,
  get label() {
    return i18n.t(`maintenanceTasks.createWizard.steps.${step}`);
  },
}));

export type MaintenanceTaskBasicDraft = {
  name: string;
  version: string;
  remarks: string;
};

export type MaintenanceFacilityEquipmentRow = {
  id: string;
  /**
   * 地圖設施 ID（這一列的識別）。地圖上改名不會變；後端讀取整備任務時依它帶出目前名稱。
   * 舊資料沒有，由後端用明確關聯補上（見 backend maintenance-task-facilities.ts）。
   */
  equipmentId?: string;
  /** 設施名稱（顯示用快照，讀取時會換成地圖上的目前名稱） */
  mapCode: string;
  /** 後端在這張圖上找不到這個設施 */
  unresolved?: boolean;
  /** 空字串表示無途經點 */
  waypointCode: string;
};

export type ChargingEquipmentRow = MaintenanceFacilityEquipmentRow & {
  chargeRateKwhPerMin: string;
};

export type CarWashEquipmentRow = MaintenanceFacilityEquipmentRow;

export type MaintenanceTaskChargingDraft = {
  stepEnabled: boolean;
  triggerPercent: string;
  triggerDetectionEnabled: boolean;
  upperLimitPercent: string;
  upperLimitDetectionEnabled: boolean;
  equipmentRows: ChargingEquipmentRow[];
};

export type MaintenanceTaskCarWashDraft = {
  stepEnabled: boolean;
  mileageTriggerKm: string;
  mileageDetectionEnabled: boolean;
  timeTriggerHours: string;
  timeDetectionEnabled: boolean;
  operationDurationMinutes: string;
  equipmentRows: CarWashEquipmentRow[];
};

export type MaintenanceCycleUnit = 'mileage' | 'time';

export type MaintenanceCycleConditionRow = {
  id: string;
  unit: MaintenanceCycleUnit;
  rangeMin: string;
  rangeMax: string;
  eventContent: string;
  durationMinutes: string;
};

/** 設施代號：場域 M* 代碼，或 unspecified（不指定） */
export const MAINTENANCE_STATION_UNSPECIFIED = 'unspecified';

export type MaintenanceTaskMaintenanceDraft = {
  stepEnabled: boolean;
  equipmentRows: MaintenanceFacilityEquipmentRow[];
  cycleConditions: MaintenanceCycleConditionRow[];
};

export type StationDurationTaskDraft = {
  stepEnabled: boolean;
  equipmentRows: MaintenanceFacilityEquipmentRow[];
  operationDurationMinutes: string;
  durationFollowTemplate?: boolean;
};

export type MaintenanceTaskPreTripDraft = StationDurationTaskDraft;

export type MaintenanceTaskMobileDraft = StationDurationTaskDraft;

/**
 * 機動：備用車候用的專用停車格。排班規則跟待命一樣，只是設施（停車格）分開，
 * 車輛輪替才分得出哪一條線是備用線。
 */
export type MaintenanceTaskManeuverDraft = StationDurationTaskDraft;

/**
 * 調度任務：只負責<strong>載入調度設施</strong>，沒有觸發條件也沒有作業時長。
 *
 * 用途是「車暫時不能跑正線，先找個地方停一下」——
 * 由調度入廠卡（PI）開進來、調度出廠卡（PO）開回首站。
 * 停多久由排班決定（看什麼時候有班次可接），不是這裡設定的固定值，
 * 所以沒有 operationDurationMinutes。
 */

/** 設施代號：不指定 */
export const PRE_TRIP_STATION_UNSPECIFIED = MAINTENANCE_STATION_UNSPECIFIED;
export const MOBILE_STATION_UNSPECIFIED = MAINTENANCE_STATION_UNSPECIFIED;

export function formatMaintenanceStationCode(code: string | null | undefined): string {
  if (!code || code === MAINTENANCE_STATION_UNSPECIFIED) return maintExtText('unspecified');
  return code;
}

/** DB sentinel for untitled draft name (matched by backend) */
export const MAINTENANCE_TASK_UNTITLED_NAME = zhFleetMap.wizardsExt.maintenanceTasks.untitledName;

export function resolveMaintenanceTaskDraftName(name: string): string {
  const trimmed = name.trim();
  return trimmed || MAINTENANCE_TASK_UNTITLED_NAME;
}

export function displayMaintenanceTaskDraftName(storedName: string): string {
  const trimmed = storedName.trim();
  if (
    !trimmed
    || trimmed === MAINTENANCE_TASK_UNTITLED_NAME
    || trimmed === enFleetMap.wizardsExt.maintenanceTasks.untitledName
  ) {
    return '';
  }
  return trimmed;
}

export function newFacilityEquipmentRowId(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

export function newChargingEquipmentRowId(): string {
  return newFacilityEquipmentRowId('chg-row');
}

export function newCarWashEquipmentRowId(): string {
  return newFacilityEquipmentRowId('wash-row');
}

export function newMaintenanceFacilityEquipmentRowId(): string {
  return newFacilityEquipmentRowId('maint-fac');
}

export function newStationDurationEquipmentRowId(): string {
  return newFacilityEquipmentRowId('station-fac');
}

export function isFacilityEquipmentRowReady(
  row: MaintenanceFacilityEquipmentRow,
): boolean {
  return row.mapCode.trim().length > 0;
}

export function formatEquipmentWaypointLabel(waypointCode: string): string {
  const code = waypointCode.trim();
  return code || maintExtText('noWaypoint');
}

export function formatEquipmentRowPreviewLine(
  row: MaintenanceFacilityEquipmentRow,
  suffix?: string,
): string {
  const code = row.waypointCode.trim();
  const base = !code
    ? maintExtText('facilityPreview', { code: row.mapCode })
    : maintExtText('facilityWithWaypointPreview', { code: row.mapCode, waypoint: code });
  const sep = i18n.language?.startsWith('en') ? '; ' : '；';
  return suffix ? `${base}${sep}${suffix}` : base;
}

export function newMaintenanceCycleConditionRowId(): string {
  return `maint-cycle-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

export type MaintenanceTaskCreateDraft = {
  basic: MaintenanceTaskBasicDraft;
  charging: MaintenanceTaskChargingDraft;
  carWash: MaintenanceTaskCarWashDraft;
  maintenance: MaintenanceTaskMaintenanceDraft;
  preTrip: MaintenanceTaskPreTripDraft;
  mobile: MaintenanceTaskMobileDraft;
  maneuver: MaintenanceTaskManeuverDraft;
  currentStep: CreateMaintenanceTaskStep;
  maxReachedStep: CreateMaintenanceTaskStep;
  /**
   * 表單「完成建立」的時刻（ISO）。這是設定流程走完、按下完成並存檔成功，
   * 跟發布狀態（草稿／已發布）或車輛實際整備完成都不同。未完成為 null。
   */
  editorCompletedAt: string | null;
};

export function emptyMaintenanceTaskChargingDraft(): MaintenanceTaskChargingDraft {
  return {
    stepEnabled: true,
    triggerPercent: '',
    triggerDetectionEnabled: true,
    upperLimitPercent: '100',
    upperLimitDetectionEnabled: true,
    equipmentRows: [],
  };
}

export function emptyMaintenanceTaskCarWashDraft(): MaintenanceTaskCarWashDraft {
  return {
    stepEnabled: true,
    mileageTriggerKm: '',
    mileageDetectionEnabled: true,
    timeTriggerHours: '',
    timeDetectionEnabled: true,
    operationDurationMinutes: '',
    equipmentRows: [],
  };
}

export function emptyMaintenanceTaskMaintenanceDraft(): MaintenanceTaskMaintenanceDraft {
  return {
    stepEnabled: true,
    equipmentRows: [],
    cycleConditions: [],
  };
}

export function emptyMaintenanceTaskPreTripDraft(): MaintenanceTaskPreTripDraft {
  return emptyStationDurationTaskDraft();
}

export function emptyMaintenanceTaskMobileDraft(): MaintenanceTaskMobileDraft {
  return emptyStationDurationTaskDraft();
}

/**
 * 機動預設不啟用：舊的整備任務沒有這一步，模板沒排機動就不需要停車格。
 * 時長一律照時間模板，沒有作業時長可填。
 */
export function emptyMaintenanceTaskManeuverDraft(): MaintenanceTaskManeuverDraft {
  return { ...emptyStationDurationTaskDraft(), stepEnabled: false };
}


export function emptyStationDurationTaskDraft(): StationDurationTaskDraft {
  return {
    stepEnabled: true,
    equipmentRows: [],
    operationDurationMinutes: '',
    durationFollowTemplate: true,
  };
}

export function normalizeCycleConditionRow(
  row: Partial<MaintenanceCycleConditionRow> & { id: string },
  fallbackUnit: MaintenanceCycleUnit = 'mileage',
): MaintenanceCycleConditionRow {
  const unit =
    row.unit === 'time' ? 'time' : row.unit === 'mileage' ? 'mileage' : fallbackUnit;
  return {
    id: row.id,
    unit,
    rangeMin: row.rangeMin ?? '',
    rangeMax: row.rangeMax ?? '',
    eventContent: row.eventContent ?? '',
    durationMinutes: row.durationMinutes ?? '',
  };
}

/** 缺欄位或 undefined 時，勾選狀態一律視為 true（僅明確 false 才取消勾選） */
export function normalizeChargingDraft(
  draft: Partial<MaintenanceTaskChargingDraft> & {
    triggerPercent?: string;
    upperLimitPercent?: string;
    equipmentRows?: ChargingEquipmentRow[];
  },
): MaintenanceTaskChargingDraft {
  const base = emptyMaintenanceTaskChargingDraft();
  return {
    ...base,
    ...draft,
    triggerPercent: draft.triggerPercent ?? base.triggerPercent,
    upperLimitPercent:
      draft.upperLimitPercent !== undefined && draft.upperLimitPercent !== ''
        ? draft.upperLimitPercent
        : base.upperLimitPercent,
    equipmentRows: draft.equipmentRows ?? base.equipmentRows,
    stepEnabled: draft.stepEnabled !== false,
    triggerDetectionEnabled: draft.triggerDetectionEnabled !== false,
    upperLimitDetectionEnabled: draft.upperLimitDetectionEnabled !== false,
  };
}

export function normalizeCarWashDraft(
  draft: Partial<MaintenanceTaskCarWashDraft> & {
    mileageTriggerKm?: string;
    timeTriggerHours?: string;
    operationDurationMinutes?: string;
    equipmentRows?: CarWashEquipmentRow[];
  },
): MaintenanceTaskCarWashDraft {
  const base = emptyMaintenanceTaskCarWashDraft();
  return {
    ...base,
    ...draft,
    mileageTriggerKm: draft.mileageTriggerKm ?? base.mileageTriggerKm,
    timeTriggerHours: draft.timeTriggerHours ?? base.timeTriggerHours,
    operationDurationMinutes: draft.operationDurationMinutes ?? base.operationDurationMinutes,
    equipmentRows: draft.equipmentRows ?? base.equipmentRows,
    stepEnabled: draft.stepEnabled !== false,
    mileageDetectionEnabled: draft.mileageDetectionEnabled !== false,
    timeDetectionEnabled: draft.timeDetectionEnabled !== false,
  };
}

export function normalizeMaintenanceDraft(
  draft: Partial<MaintenanceTaskMaintenanceDraft> & {
    stationCode?: string | null;
    cycleMode?: MaintenanceCycleUnit;
    cycleConditions?: MaintenanceCycleConditionRow[];
    equipmentRows?: MaintenanceFacilityEquipmentRow[];
  },
): MaintenanceTaskMaintenanceDraft {
  const base = emptyMaintenanceTaskMaintenanceDraft();
  const fallbackUnit = draft.cycleMode === 'time' ? 'time' : 'mileage';
  const equipmentRows = migrateEquipmentRowsFromLegacyStation(
    draft.equipmentRows,
    draft.stationCode,
    newMaintenanceFacilityEquipmentRowId,
  );
  return {
    ...base,
    ...draft,
    equipmentRows,
    cycleConditions: (draft.cycleConditions ?? base.cycleConditions).map((row) =>
      normalizeCycleConditionRow(row, fallbackUnit),
    ),
    stepEnabled: draft.stepEnabled !== false,
  };
}

export function normalizePreTripDraft(
  draft: Partial<MaintenanceTaskPreTripDraft> & {
    operationDurationMinutes?: string;
  },
): MaintenanceTaskPreTripDraft {
  return normalizeStationDurationDraft(draft);
}

export function normalizeMobileDraft(
  draft: Partial<MaintenanceTaskMobileDraft> & {
    operationDurationMinutes?: string;
  },
): MaintenanceTaskMobileDraft {
  return normalizeStationDurationDraft(draft);
}

export function normalizeStationDurationDraft(
  draft: Partial<StationDurationTaskDraft> & {
    stationCode?: string | null;
    operationDurationMinutes?: string;
    equipmentRows?: MaintenanceFacilityEquipmentRow[];
  },
): StationDurationTaskDraft {
  const base = emptyStationDurationTaskDraft();
  const equipmentRows = migrateEquipmentRowsFromLegacyStation(
    draft.equipmentRows,
    draft.stationCode,
    newStationDurationEquipmentRowId,
  );
  return {
    ...base,
    ...draft,
    equipmentRows,
    operationDurationMinutes: draft.operationDurationMinutes ?? base.operationDurationMinutes,
    stepEnabled: draft.stepEnabled !== false,
  };
}

export function emptyMaintenanceTaskCreateDraft(): MaintenanceTaskCreateDraft {
  return {
    basic: { name: '', version: '', remarks: '' },
    charging: emptyMaintenanceTaskChargingDraft(),
    carWash: emptyMaintenanceTaskCarWashDraft(),
    maintenance: emptyMaintenanceTaskMaintenanceDraft(),
    preTrip: emptyMaintenanceTaskPreTripDraft(),
    mobile: emptyMaintenanceTaskMobileDraft(),
    maneuver: emptyMaintenanceTaskManeuverDraft(),
    currentStep: 1,
    maxReachedStep: 1,
    editorCompletedAt: null,
  };
}

function parseWaypointCode(raw: unknown): string {
  return typeof raw === 'string' ? raw.trim() : '';
}

/** 設施列的識別（地圖設施 ID）與後端標的「地圖上找不到」 */
function parseEquipmentIdentity(row: Record<string, unknown>): Pick<MaintenanceFacilityEquipmentRow, 'equipmentId' | 'unresolved'> {
  return {
    ...(typeof row.equipmentId === 'string' && row.equipmentId.trim() ? { equipmentId: row.equipmentId.trim() } : {}),
    ...(row.unresolved === true ? { unresolved: true } : {}),
  };
}

/** 存檔用：設施列一律帶地圖設施 ID（識別）；名稱只是快照 */
function serializeEquipmentIdentity(row: MaintenanceFacilityEquipmentRow): { equipmentId?: string } {
  return row.equipmentId ? { equipmentId: row.equipmentId } : {};
}

function parseFacilityEquipmentRows(
  raw: unknown,
  newId: () => string,
): MaintenanceFacilityEquipmentRow[] {
  if (!Array.isArray(raw)) return [];
  const rows: MaintenanceFacilityEquipmentRow[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const row = item as Record<string, unknown>;
    const mapCode = typeof row.mapCode === 'string' ? row.mapCode : '';
    const id =
      typeof row.id === 'string' && row.id.trim() ? row.id : newId();
    if (!mapCode && !parseWaypointCode(row.waypointCode)) continue;
    rows.push({
      id,
      ...parseEquipmentIdentity(row),
      mapCode,
      waypointCode: parseWaypointCode(row.waypointCode),
    });
  }
  return rows;
}

function migrateEquipmentRowsFromLegacyStation(
  equipmentRows: MaintenanceFacilityEquipmentRow[] | undefined,
  stationCode: string | null | undefined,
  newId: () => string,
): MaintenanceFacilityEquipmentRow[] {
  if (equipmentRows && equipmentRows.length > 0) {
    return equipmentRows.map((row) => ({
      ...row,
      waypointCode: row.waypointCode ?? '',
    }));
  }
  if (
    !stationCode
    || stationCode === MAINTENANCE_STATION_UNSPECIFIED
    || stationCode.trim() === ''
  ) {
    return [];
  }
  return [{ id: newId(), mapCode: stationCode, waypointCode: '' }];
}

function parseEquipmentRows(raw: unknown): ChargingEquipmentRow[] {
  if (!Array.isArray(raw)) return [];
  const rows: ChargingEquipmentRow[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const row = item as Record<string, unknown>;
    const mapCode = typeof row.mapCode === 'string' ? row.mapCode : '';
    const chargeRateKwhPerMin =
      typeof row.chargeRateKwhPerMin === 'string' ? row.chargeRateKwhPerMin : '';
    const id =
      typeof row.id === 'string' && row.id.trim()
        ? row.id
        : newChargingEquipmentRowId();
    if (!mapCode && !chargeRateKwhPerMin && !parseWaypointCode(row.waypointCode)) {
      continue;
    }
    rows.push({
      id,
      ...parseEquipmentIdentity(row),
      mapCode,
      chargeRateKwhPerMin,
      waypointCode: parseWaypointCode(row.waypointCode),
    });
  }
  return rows;
}

function parseChargingDraft(body: Record<string, unknown>): MaintenanceTaskChargingDraft {
  const charging =
    body.charging && typeof body.charging === 'object'
      ? (body.charging as Record<string, unknown>)
      : null;

  if (!charging) return emptyMaintenanceTaskChargingDraft();

  return normalizeChargingDraft({
    stepEnabled:
      typeof charging.stepEnabled === 'boolean' ? charging.stepEnabled : undefined,
    triggerPercent:
      typeof charging.triggerPercent === 'string' ? charging.triggerPercent : '',
    triggerDetectionEnabled:
      typeof charging.triggerDetectionEnabled === 'boolean'
        ? charging.triggerDetectionEnabled
        : undefined,
    upperLimitPercent:
      typeof charging.upperLimitPercent === 'string' ? charging.upperLimitPercent : '',
    upperLimitDetectionEnabled:
      typeof charging.upperLimitDetectionEnabled === 'boolean'
        ? charging.upperLimitDetectionEnabled
        : undefined,
    equipmentRows: parseEquipmentRows(charging.equipmentRows),
  });
}

function parseCarWashEquipmentRows(raw: unknown): CarWashEquipmentRow[] {
  return parseFacilityEquipmentRows(raw, newCarWashEquipmentRowId);
}

function parseCarWashDraft(body: Record<string, unknown>): MaintenanceTaskCarWashDraft {
  const carWash =
    body.carWash && typeof body.carWash === 'object'
      ? (body.carWash as Record<string, unknown>)
      : null;

  if (!carWash) return emptyMaintenanceTaskCarWashDraft();

  return normalizeCarWashDraft({
    stepEnabled: typeof carWash.stepEnabled === 'boolean' ? carWash.stepEnabled : undefined,
    mileageTriggerKm:
      typeof carWash.mileageTriggerKm === 'string' ? carWash.mileageTriggerKm : '',
    mileageDetectionEnabled:
      typeof carWash.mileageDetectionEnabled === 'boolean'
        ? carWash.mileageDetectionEnabled
        : undefined,
    timeTriggerHours:
      typeof carWash.timeTriggerHours === 'string' ? carWash.timeTriggerHours : '',
    timeDetectionEnabled:
      typeof carWash.timeDetectionEnabled === 'boolean' ? carWash.timeDetectionEnabled : undefined,
    operationDurationMinutes:
      typeof carWash.operationDurationMinutes === 'string'
        ? carWash.operationDurationMinutes
        : '',
    equipmentRows: parseCarWashEquipmentRows(carWash.equipmentRows),
  });
}

function parseMaintenanceCycleConditions(
  raw: unknown,
  fallbackUnit: MaintenanceCycleUnit = 'mileage',
): MaintenanceCycleConditionRow[] {
  if (!Array.isArray(raw)) return [];
  const rows: MaintenanceCycleConditionRow[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const row = item as Record<string, unknown>;
    const id =
      typeof row.id === 'string' && row.id.trim()
        ? row.id
        : newMaintenanceCycleConditionRowId();
    rows.push(
      normalizeCycleConditionRow(
        {
          id,
          unit:
            row.unit === 'time' || row.unit === 'mileage'
              ? (row.unit as MaintenanceCycleUnit)
              : undefined,
          rangeMin: typeof row.rangeMin === 'string' ? row.rangeMin : '',
          rangeMax: typeof row.rangeMax === 'string' ? row.rangeMax : '',
          eventContent: typeof row.eventContent === 'string' ? row.eventContent : '',
          durationMinutes: typeof row.durationMinutes === 'string' ? row.durationMinutes : '',
        },
        fallbackUnit,
      ),
    );
  }
  return rows;
}

function parseMaintenanceDraft(body: Record<string, unknown>): MaintenanceTaskMaintenanceDraft {
  const maintenance =
    body.maintenance && typeof body.maintenance === 'object'
      ? (body.maintenance as Record<string, unknown>)
      : null;

  if (!maintenance) return emptyMaintenanceTaskMaintenanceDraft();

  const stationRaw = maintenance.stationCode;
  const fallbackUnit = maintenance.cycleMode === 'time' ? 'time' : 'mileage';

  return normalizeMaintenanceDraft({
    stepEnabled:
      typeof maintenance.stepEnabled === 'boolean' ? maintenance.stepEnabled : undefined,
    stationCode:
      stationRaw === null || stationRaw === undefined
        ? null
        : typeof stationRaw === 'string'
          ? stationRaw
          : null,
    equipmentRows: parseFacilityEquipmentRows(
      maintenance.equipmentRows,
      newMaintenanceFacilityEquipmentRowId,
    ),
    cycleMode: fallbackUnit,
    cycleConditions: parseMaintenanceCycleConditions(maintenance.cycleConditions, fallbackUnit),
  });
}

function parseStationDurationDraft(
  body: Record<string, unknown>,
  key: 'preTrip' | 'mobile' | 'maneuver',
  empty: () => StationDurationTaskDraft,
): StationDurationTaskDraft {
  const section =
    body[key] && typeof body[key] === 'object'
      ? (body[key] as Record<string, unknown>)
      : null;

  if (!section) return empty();

  const stationRaw = section.stationCode;
  const stationCode =
    stationRaw === null || stationRaw === undefined
      ? null
      : typeof stationRaw === 'string'
        ? stationRaw
        : null;

  return normalizeStationDurationDraft({
    stepEnabled: typeof section.stepEnabled === 'boolean' ? section.stepEnabled : undefined,
    stationCode,
    equipmentRows: parseFacilityEquipmentRows(
      section.equipmentRows,
      newStationDurationEquipmentRowId,
    ),
    operationDurationMinutes:
      typeof section.operationDurationMinutes === 'string'
        ? section.operationDurationMinutes
        : '',
    // 以前存檔沒寫這個欄位；沒有就沿用預設（跟排班端 resolveMaintenanceOccupancySeconds 一致：跟模板）
    ...(typeof section.durationFollowTemplate === 'boolean'
      ? { durationFollowTemplate: section.durationFollowTemplate }
      : {}),
  });
}


function parsePreTripDraft(body: Record<string, unknown>): MaintenanceTaskPreTripDraft {
  return parseStationDurationDraft(body, 'preTrip', emptyMaintenanceTaskPreTripDraft);
}

function parseMobileDraft(body: Record<string, unknown>): MaintenanceTaskMobileDraft {
  return parseStationDurationDraft(body, 'mobile', emptyMaintenanceTaskMobileDraft);
}

function parseManeuverDraft(body: Record<string, unknown>): MaintenanceTaskManeuverDraft {
  // 沒有這一段（機動加入前的整備任務）＝不啟用
  if (!body.maneuver || typeof body.maneuver !== 'object') return emptyMaintenanceTaskManeuverDraft();
  return parseStationDurationDraft(body, 'maneuver', emptyMaintenanceTaskManeuverDraft);
}

export function serializeMaintenanceTaskBody(
  draft: MaintenanceTaskCreateDraft,
): Record<string, unknown> {
  return {
    editorVersion: MAINTENANCE_EDITOR_VERSION,
    version: draft.basic.version,
    remarks: draft.basic.remarks,
    currentStep: draft.currentStep,
    maxReachedStep: draft.maxReachedStep,
    editorStatus: draft.editorCompletedAt ? 'completed' : 'editing',
    editorCompletedAt: draft.editorCompletedAt,
    charging: {
      stepEnabled: draft.charging.stepEnabled,
      triggerPercent: draft.charging.triggerPercent,
      triggerDetectionEnabled: draft.charging.triggerDetectionEnabled,
      upperLimitPercent: draft.charging.upperLimitPercent,
      upperLimitDetectionEnabled: draft.charging.upperLimitDetectionEnabled,
      equipmentRows: draft.charging.equipmentRows.map((row) => ({
        id: row.id,
        ...serializeEquipmentIdentity(row),
        mapCode: row.mapCode,
        chargeRateKwhPerMin: row.chargeRateKwhPerMin,
        ...(row.waypointCode ? { waypointCode: row.waypointCode } : {}),
      })),
    },
    carWash: {
      stepEnabled: draft.carWash.stepEnabled,
      mileageTriggerKm: draft.carWash.mileageTriggerKm,
      mileageDetectionEnabled: draft.carWash.mileageDetectionEnabled,
      timeTriggerHours: draft.carWash.timeTriggerHours,
      timeDetectionEnabled: draft.carWash.timeDetectionEnabled,
      operationDurationMinutes: draft.carWash.operationDurationMinutes,
      equipmentRows: draft.carWash.equipmentRows.map((row) => ({
        id: row.id,
        ...serializeEquipmentIdentity(row),
        mapCode: row.mapCode,
        ...(row.waypointCode ? { waypointCode: row.waypointCode } : {}),
      })),
    },
    maintenance: {
      stepEnabled: draft.maintenance.stepEnabled,
      equipmentRows: draft.maintenance.equipmentRows.map((row) => ({
        id: row.id,
        ...serializeEquipmentIdentity(row),
        mapCode: row.mapCode,
        ...(row.waypointCode ? { waypointCode: row.waypointCode } : {}),
      })),
      cycleConditions: draft.maintenance.cycleConditions.map((row) => ({
        id: row.id,
        unit: row.unit,
        rangeMin: row.rangeMin,
        rangeMax: row.rangeMax,
        eventContent: row.eventContent,
        durationMinutes: row.durationMinutes,
      })),
    },
    preTrip: {
      stepEnabled: draft.preTrip.stepEnabled,
      equipmentRows: draft.preTrip.equipmentRows.map((row) => ({
        id: row.id,
        ...serializeEquipmentIdentity(row),
        mapCode: row.mapCode,
        ...(row.waypointCode ? { waypointCode: row.waypointCode } : {}),
      })),
      operationDurationMinutes: draft.preTrip.operationDurationMinutes,
    },
    mobile: {
      stepEnabled: draft.mobile.stepEnabled,
      equipmentRows: draft.mobile.equipmentRows.map((row) => ({
        id: row.id,
        ...serializeEquipmentIdentity(row),
        mapCode: row.mapCode,
        ...(row.waypointCode ? { waypointCode: row.waypointCode } : {}),
      })),
      operationDurationMinutes: draft.mobile.operationDurationMinutes,
      durationFollowTemplate: draft.mobile.durationFollowTemplate !== false,
    },
    maneuver: {
      stepEnabled: draft.maneuver.stepEnabled,
      equipmentRows: draft.maneuver.equipmentRows.map((row) => ({
        id: row.id,
        ...serializeEquipmentIdentity(row),
        mapCode: row.mapCode,
        ...(row.waypointCode ? { waypointCode: row.waypointCode } : {}),
      })),
      // 機動的時長一律照時間模板
      durationFollowTemplate: true,
    },
  };
}

export function buildMaintenanceTaskDraftFromStored(
  name: string,
  body: Record<string, unknown>,
): MaintenanceTaskCreateDraft {
  const legacy = isLegacyEightStepBody(body);
  const sevenSteps = (typeof body.editorVersion === 'number' ? body.editorVersion : 1) < MAINTENANCE_EDITOR_VERSION;
  const currentStep = migrateStoredStep(body.currentStep, legacy, sevenSteps);
  const maxReachedStepRaw =
    typeof body.maxReachedStep === 'number'
      ? migrateStoredStep(body.maxReachedStep, legacy, sevenSteps)
      : currentStep;
  const editorCompletedAt =
    body.editorStatus === 'completed' && typeof body.editorCompletedAt === 'string' && body.editorCompletedAt
      ? body.editorCompletedAt
      : null;
  // 完成建立過的任務：每一步都已確認過，全部可以直接點開
  const maxReachedStep = (editorCompletedAt
    ? MAINTENANCE_STEP_COUNT
    : Math.max(currentStep, Math.min(MAINTENANCE_STEP_COUNT, Math.max(1, maxReachedStepRaw)))) as CreateMaintenanceTaskStep;

  return {
    basic: {
      name: displayMaintenanceTaskDraftName(name),
      version: typeof body.version === 'string' ? body.version : '',
      remarks: typeof body.remarks === 'string' ? body.remarks : '',
    },
    charging: parseChargingDraft(body),
    carWash: parseCarWashDraft(body),
    maintenance: parseMaintenanceDraft(body),
    preTrip: parsePreTripDraft(body),
    mobile: parseMobileDraft(body),
    maneuver: parseManeuverDraft(body),
    currentStep,
    maxReachedStep,
    editorCompletedAt,
  };
}

/** 開啟上限偵測時，觸發電量要低於上限（BUG-040：觸發 99％、上限 20％ 原本可以下一步） */
export function isChargingTriggerNotBelowUpper(charging: MaintenanceTaskChargingDraft): boolean {
  if (!charging.upperLimitDetectionEnabled) return false;
  const trigger = Number(charging.triggerPercent);
  const upper = Number(charging.upperLimitPercent);
  if (charging.triggerPercent === '' || charging.upperLimitPercent === '') return false;
  return Number.isFinite(trigger) && Number.isFinite(upper) && trigger >= upper;
}

export function isChargingStepComplete(charging: MaintenanceTaskChargingDraft): boolean {
  const normalized = normalizeChargingDraft(charging);
  if (!normalized.stepEnabled) return true;

  if (!isPositiveIntegerBelow(normalized.triggerPercent, 100)) {
    return false;
  }

  if (
    normalized.upperLimitDetectionEnabled &&
    !isPositiveIntegerUpTo(normalized.upperLimitPercent, 100)
  ) {
    return false;
  }

  if (isChargingTriggerNotBelowUpper(normalized)) return false;

  if (normalized.equipmentRows.length === 0) return false;

  for (const row of normalized.equipmentRows) {
    if (!isFacilityEquipmentRowReady(row)) return false;
    if (!isPositiveInteger(row.chargeRateKwhPerMin)) return false;
  }

  return true;
}

export function isCarWashStepComplete(carWash: MaintenanceTaskCarWashDraft): boolean {
  const normalized = normalizeCarWashDraft(carWash);
  if (!normalized.stepEnabled) return true;

  if (normalized.mileageDetectionEnabled && !isPositiveInteger(normalized.mileageTriggerKm)) {
    return false;
  }
  if (normalized.timeDetectionEnabled && !isPositiveInteger(normalized.timeTriggerHours)) {
    return false;
  }
  if (!isPositiveInteger(normalized.operationDurationMinutes)) return false;

  if (normalized.equipmentRows.length === 0) return false;

  for (const row of normalized.equipmentRows) {
    if (!isFacilityEquipmentRowReady(row)) return false;
  }

  return true;
}

function isValidCycleConditionRow(row: MaintenanceCycleConditionRow): boolean {
  const min = row.rangeMin.trim();
  const max = row.rangeMax.trim();
  const event = row.eventContent.trim();
  const duration = row.durationMinutes.trim();
  if (!isPositiveInteger(min) || !isPositiveInteger(max)) return false;
  if (Number(min) > Number(max)) return false;
  if (!event) return false;
  if (!isPositiveInteger(duration)) return false;
  return true;
}

export function isMaintenanceStepComplete(
  maintenance: MaintenanceTaskMaintenanceDraft,
): boolean {
  const normalized = normalizeMaintenanceDraft(maintenance);
  if (!normalized.stepEnabled) return true;

  if (normalized.equipmentRows.length === 0) return false;
  if (normalized.cycleConditions.length === 0) return false;

  for (const row of normalized.equipmentRows) {
    if (!isFacilityEquipmentRowReady(row)) return false;
  }

  for (const row of normalized.cycleConditions) {
    if (!isValidCycleConditionRow(row)) return false;
  }

  return true;
}

/**
 * 調度任務只要有設施就算完成——它沒有作業時長（停多久由排班決定），
 * 所以不能沿用 isStationDurationStepComplete（那會要求 operationDurationMinutes）。
 */

export function isPreTripStepComplete(preTrip: MaintenanceTaskPreTripDraft): boolean {
  return isStationDurationStepComplete(preTrip);
}

export function isMobileStepComplete(mobile: MaintenanceTaskMobileDraft): boolean {
  return stationDurationIncompleteReason(mobile, { durationMayFollowTemplate: true }) === null;
}

export function isStationDurationStepComplete(task: StationDurationTaskDraft): boolean {
  return stationDurationIncompleteReason(task) === null;
}

/**
 * 站點＋時長類步驟（行檢、待命）還缺什麼；完整時回 null。
 * 待命可以「依照排班調度決定時長」（畫面上會把作業時長欄位收起來），這時不要求作業時長——
 * 以前照樣要求，勾著這個選項的待命步驟永遠過不了。
 */
export function stationDurationIncompleteReason(
  task: StationDurationTaskDraft,
  options: { durationMayFollowTemplate?: boolean; durationAlwaysFollowsTemplate?: boolean } = {},
): string | null {
  const normalized = normalizeStationDurationDraft(task);
  if (!normalized.stepEnabled) return null;
  if (normalized.equipmentRows.length === 0) return maintIncompleteText('needOneFacility');
  if (normalized.equipmentRows.some((row) => !isFacilityEquipmentRowReady(row))) return maintIncompleteText('unselectedFacilityRow');
  if (normalized.equipmentRows.some((row) => row.unresolved)) {
    return maintIncompleteText('unresolvedFacility');
  }
  const followsTemplate = options.durationAlwaysFollowsTemplate === true
    || (options.durationMayFollowTemplate === true && normalized.durationFollowTemplate !== false);
  if (!followsTemplate && !isPositiveInteger(normalized.operationDurationMinutes)) {
    return maintIncompleteText('needDuration');
  }
  return null;
}

export function isCreateMaintenanceTaskStepComplete(
  step: CreateMaintenanceTaskStep,
  draft: MaintenanceTaskCreateDraft,
  options?: { nameUniqueOk?: boolean },
): boolean {
  if (step === 1) {
    const hasRequired =
      draft.basic.name.trim().length > 0 && draft.basic.version.trim().length > 0;
    if (!hasRequired) return false;
    if (options?.nameUniqueOk === false) return false;
    return true;
  }
  if (step === 2) return isChargingStepComplete(draft.charging);
  if (step === 3) return isCarWashStepComplete(draft.carWash);
  if (step === 4) return isMaintenanceStepComplete(draft.maintenance);
  if (step === 5) return isPreTripStepComplete(draft.preTrip);
  if (step === 6) return isMobileStepComplete(draft.mobile);
  if (step === 7) return stationDurationIncompleteReason(draft.maneuver, { durationAlwaysFollowsTemplate: true }) === null;
  return true;
}

/** 某一步還不能算完成的原因（給畫面顯示；完整時回 null）。判斷跟 isCreateMaintenanceTaskStepComplete 同一套 */
export function createMaintenanceTaskStepIncompleteReason(
  step: CreateMaintenanceTaskStep,
  draft: MaintenanceTaskCreateDraft,
  options?: { nameUniqueOk?: boolean },
): string | null {
  if (step === 5) return stationDurationIncompleteReason(draft.preTrip);
  if (step === 6) return stationDurationIncompleteReason(draft.mobile, { durationMayFollowTemplate: true });
  if (step === 7) return stationDurationIncompleteReason(draft.maneuver, { durationAlwaysFollowsTemplate: true });
  if (isCreateMaintenanceTaskStepComplete(step, draft, options)) return null;
  // 直接說缺哪一欄（BUG-055）
  if (step === 1) {
    if (!draft.basic.name.trim()) return maintIncompleteText('missingName');
    if (!draft.basic.version.trim()) return maintIncompleteText('missingVersion');
    if (options?.nameUniqueOk === false) return maintIncompleteText('duplicateName');
  }
  if (step === 2) return chargingIncompleteReason(draft.charging);
  if (step === 3) return carWashIncompleteReason(draft.carWash);
  if (step === 4) return maintenanceIncompleteReason(draft.maintenance);
  return maintIncompleteText('generic');
}

function equipmentIncompleteReason(rows: Array<Parameters<typeof isFacilityEquipmentRowReady>[0]>): string | null {
  if (rows.length === 0) return maintIncompleteText('needOneFacility');
  if (rows.some((row) => !isFacilityEquipmentRowReady(row))) return maintIncompleteText('unselectedFacilityRow');
  return null;
}

function chargingIncompleteReason(charging: MaintenanceTaskChargingDraft): string | null {
  const normalized = normalizeChargingDraft(charging);
  if (!isPositiveIntegerBelow(normalized.triggerPercent, 100)) return maintIncompleteText('needTriggerPct');
  if (normalized.upperLimitDetectionEnabled && !isPositiveIntegerUpTo(normalized.upperLimitPercent, 100)) {
    return maintIncompleteText('needUpperPct');
  }
  if (isChargingTriggerNotBelowUpper(normalized)) return maintIncompleteText('triggerNotBelowUpper');
  const equipment = equipmentIncompleteReason(normalized.equipmentRows);
  if (equipment) return equipment;
  if (normalized.equipmentRows.some((row) => !isPositiveInteger(row.chargeRateKwhPerMin))) return maintIncompleteText('needChargeRate');
  return maintIncompleteText('generic');
}

function carWashIncompleteReason(carWash: MaintenanceTaskCarWashDraft): string | null {
  const normalized = normalizeCarWashDraft(carWash);
  if (normalized.mileageDetectionEnabled && !isPositiveInteger(normalized.mileageTriggerKm)) return maintIncompleteText('needMileageTrigger');
  if (normalized.timeDetectionEnabled && !isPositiveInteger(normalized.timeTriggerHours)) return maintIncompleteText('needTimeTrigger');
  if (!isPositiveInteger(normalized.operationDurationMinutes)) return maintIncompleteText('needDuration');
  return equipmentIncompleteReason(normalized.equipmentRows) ?? maintIncompleteText('generic');
}

function maintenanceIncompleteReason(maintenance: MaintenanceTaskMaintenanceDraft): string | null {
  const normalized = normalizeMaintenanceDraft(maintenance);
  const equipment = equipmentIncompleteReason(normalized.equipmentRows);
  if (equipment) return equipment;
  if (normalized.cycleConditions.length === 0) return maintIncompleteText('needCycleCondition');
  if (normalized.cycleConditions.some((row) => !isValidCycleConditionRow(row))) {
    return maintIncompleteText('incompleteCycleCondition');
  }
  return maintIncompleteText('generic');
}

export function formatMaintenanceCycleCondition(row: MaintenanceCycleConditionRow): string {
  return maintExtText(
    row.unit === 'mileage' ? 'cyclePreviewMileage' : 'cyclePreviewTime',
    {
      min: row.rangeMin,
      max: row.rangeMax,
      event: row.eventContent,
      duration: row.durationMinutes,
    },
  );
}
