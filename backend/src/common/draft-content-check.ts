import { BadRequestException } from '@nestjs/common';

/**
 * 排班草稿內容的基本檢查（BUG-040）。
 *
 * 草稿會自動存檔，編到一半欄位空著是正常的，所以這裡<strong>不檢查有沒有填完</strong>，
 * 只擋「填了但不可能對」的值：名稱過長、時段 25:99、電量 150、班距好幾年。
 * 這些值存進資料庫後，排班引擎與畫面都會拿去用。
 * 比較細的規則（班距上限、充電觸發要低於上限、路線代號不可重複）由編輯畫面在下一步前擋。
 */

export const DRAFT_NAME_MAX = 100;
/** 班距上限：一小時（目前資料最長 690 秒） */
export const HEADWAY_MAX_SECONDS = 3_600;

type Errors = string[];

/** 數字或數字字串；空字串、null、undefined 視為沒填 */
function numberOrNull(value: unknown): number | null | 'invalid' {
  if (value === null || value === undefined || value === '') return null;
  const n = typeof value === 'number' ? value : typeof value === 'string' ? Number(value.trim()) : NaN;
  return Number.isFinite(n) ? n : 'invalid';
}

function checkRange(errors: Errors, value: unknown, label: string, min: number, max: number, unit = ''): number | null {
  const n = numberOrNull(value);
  if (n === null) return null;
  if (n === 'invalid' || n < min || n > max) {
    errors.push(`${label}要是 ${min}～${max}${unit}`);
    return null;
  }
  return n;
}

/** HH:mm 或 HH:mm:ss，00:00～24:00 */
function checkClock(errors: Errors, value: unknown, label: string): void {
  if (value === null || value === undefined || value === '') return;
  const m = typeof value === 'string' ? /^(\d{2}):(\d{2})(?::(\d{2}))?$/.exec(value) : null;
  const ok = m
    && Number(m[2]) < 60 && Number(m[3] ?? 0) < 60
    && (Number(m[1]) < 24 || (Number(m[1]) === 24 && m[2] === '00' && Number(m[3] ?? 0) === 0));
  if (!ok) errors.push(`${label}要是 00:00～24:00 的時間（目前是 ${String(value).slice(0, 20)}）`);
}

export function draftNameErrors(name: unknown): Errors {
  if (typeof name !== 'string') return [];
  return name.trim().length > DRAFT_NAME_MAX ? [`名稱最多 ${DRAFT_NAME_MAX} 字`] : [];
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
}

function asArray(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

export function timeTemplateBodyErrors(body: unknown): Errors {
  const errors: Errors = [];
  const b = asRecord(body);
  if (!b) return errors;
  checkRange(errors, b.vehicleCapacity, '車體載運量', 1, 10_000, ' 人');
  checkRange(errors, b.scheduleRowCount, '車輛列數', 0, 500, ' 列');
  asArray(b.attributes).forEach((raw, i) => {
    const a = asRecord(raw);
    if (!a) return;
    const label = `時段屬性「${String(a.name ?? i + 1).slice(0, 20)}」`;
    checkRange(errors, a.headwaySeconds, `${label}的班距`, 1, HEADWAY_MAX_SECONDS, ' 秒');
  });
  asArray(b.intervals).forEach((raw, i) => {
    const t = asRecord(raw);
    if (!t) return;
    const label = `第 ${i + 1} 個時段`;
    checkClock(errors, t.startTime, `${label}開始時間`);
    checkClock(errors, t.endTime, `${label}結束時間`);
  });
  return errors;
}

export function maintenanceTaskBodyErrors(body: unknown): Errors {
  const errors: Errors = [];
  const b = asRecord(body);
  if (!b) return errors;
  const charging = asRecord(b.charging);
  if (charging) {
    // 觸發要低於上限由編輯畫面擋：輸入上限 100 會經過 1、10，這裡擋會讓自動存檔失敗
    checkRange(errors, charging.triggerPercent, '充電觸發電量', 0, 100, '%');
    checkRange(errors, charging.upperLimitPercent, '充電上限電量', 0, 100, '%');
    asArray(charging.equipmentRows).forEach((raw) => {
      const row = asRecord(raw);
      if (row) checkRange(errors, row.chargeRateKwhPerMin, '充電速率', 0, 1000, ' kWh／分');
    });
  }
  const wash = asRecord(b.carWash);
  if (wash) {
    checkRange(errors, wash.mileageTriggerKm, '洗車里程門檻', 0, 1_000_000, ' 公里');
    checkRange(errors, wash.timeTriggerHours, '洗車時間門檻', 0, 87_600, ' 小時');
    checkRange(errors, wash.operationDurationMinutes, '洗車作業時間', 0, 1_440, ' 分鐘');
  }
  return errors;
}

export function operationShiftBodyErrors(body: unknown): Errors {
  const errors: Errors = [];
  const b = asRecord(body);
  if (!b) return errors;
  checkRange(errors, b.minimumRecoveryTimeSeconds, '恢復時間', 0, 3_600, ' 秒');
  checkRange(errors, b.collisionProtectionSeconds, '碰撞保護時間', 0, 3_600, ' 秒');
  checkRange(errors, b.emptyIntervalMainlineSlackSeconds, '空檔正線餘裕', 0, 86_400, ' 秒');
  asArray(b.selectedRoutes).forEach((raw) => {
    const r = asRecord(raw);
    if (!r) return;
    const label = `路線「${String(r.routeName ?? r.routeCode ?? '').slice(0, 30)}」`;
    if (typeof r.routeCode === 'string' && r.routeCode.trim().length > 20) errors.push(`${label}的代號最多 20 字`);
    checkRange(errors, r.dwellSlackSeconds, `${label}的停站餘裕`, 0, 3_600, ' 秒');
    asArray(r.stationDwells).forEach((rawDwell) => {
      const d = asRecord(rawDwell);
      if (d) checkRange(errors, d.dwellSeconds, `${label}停站「${String(d.stationName ?? d.stationId ?? '').slice(0, 20)}」的停站時間`, 0, 3_600, ' 秒');
    });
  });
  return errors;
}

export function assertDraftContent(errors: Errors): void {
  if (errors.length > 0) throw new BadRequestException(errors.slice(0, 20));
}
