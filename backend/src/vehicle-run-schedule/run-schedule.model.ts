import type { PlannedDispatch } from '../dispatch/dispatch.plan';
import { closeKindOf } from '../order/order-close-reason';
import { EXPIRED_UNSTARTED_REASON } from '../order/unstarted-expiry';
import { operatingDayOf, operatingDayStart } from '../operating-day/operating-day';

/**
 * 車輛運行班表（純函式，服務與測試共用）。
 *
 * 每天在設定的時刻（generateAt，營運時間）產出一張「下一個營運日」的班表：從當日 00:00 往前
 * beforeHours 小時，到隔日 00:00 往後 afterHours 小時。內容是調度引擎真的會下的單（每日計畫，
 * 已含輪替的取消、接替與對調），加上輪替監看會下的其他調車段。
 */
export type RunScheduleSettings = {
  /** 每天幾點產出（HH:MM，營運時間） */
  generateAt: string;
  /** 從當日 00:00 往前幾小時開始；負數＝當日 00:00 之後才開始 */
  beforeHours: number;
  /** 到隔日 00:00 往後幾小時結束；負數＝隔日 00:00 之前就結束 */
  afterHours: number;
};

export const DEFAULT_RUN_SCHEDULE_SETTINGS: RunScheduleSettings = { generateAt: '20:00', beforeHours: 2, afterHours: 6 };

export const HOURS_MIN = -12;
export const HOURS_MAX = 24;
/** 班表最短要涵蓋幾小時 */
export const MIN_SPAN_HOURS = 1;

const HOUR_MS = 3_600_000;
const DAY_MS = 86_400_000;
const TIME_PATTERN = /^([01]\d|2[0-3]):([0-5]\d)$/;

export const nextDay = (day: string) => operatingDayOf((operatingDayStart(day) ?? 0) + DAY_MS + HOUR_MS);
export const previousDay = (day: string) => operatingDayOf((operatingDayStart(day) ?? 0) - HOUR_MS);

export function parseSettings(input: unknown): RunScheduleSettings {
  const body = (input ?? {}) as Record<string, unknown>;
  const generateAt = String(body.generateAt ?? '');
  if (!TIME_PATTERN.test(generateAt)) throw new Error('產出時間格式為 HH:MM');
  const hours = (value: unknown, label: string) => {
    const number = Number(value);
    if (!Number.isInteger(number) || number < HOURS_MIN || number > HOURS_MAX) {
      throw new Error(`${label}要是 ${HOURS_MIN}～${HOURS_MAX} 的整數小時`);
    }
    return number;
  };
  const beforeHours = hours(body.beforeHours, '開始時間');
  const afterHours = hours(body.afterHours, '結束時間');
  if (24 + beforeHours + afterHours < MIN_SPAN_HOURS) throw new Error(`班表至少要涵蓋 ${MIN_SPAN_HOURS} 小時`);
  return { generateAt, beforeHours, afterHours };
}

/** 某營運日（當日）班表涵蓋的時間範圍（營運時間，Epoch 毫秒） */
export function windowFor(day: string, settings: RunScheduleSettings): { start: number; end: number } {
  const start = operatingDayStart(day);
  const end = operatingDayStart(nextDay(day));
  if (start == null || end == null) throw new Error(`營運日格式不對：${day}`);
  return { start: start - settings.beforeHours * HOUR_MS, end: end + settings.afterHours * HOUR_MS };
}

/** 某營運日的產出時刻（營運時間） */
export function generateTimeOn(day: string, settings: RunScheduleSettings): number {
  const start = operatingDayStart(day);
  if (start == null) throw new Error(`營運日格式不對：${day}`);
  const [hour, minute] = settings.generateAt.split(':').map(Number);
  return start + (hour * 60 + minute) * 60_000;
}

/**
 * 此刻應該看哪一個營運日的班表：今天過了產出時刻就是明天那張，還沒到就是昨天產出的今天那張。
 * 「立刻產生」也重產這一張。
 */
export function targetDayAt(now: number, settings: RunScheduleSettings): string {
  const today = operatingDayOf(now);
  return now >= generateTimeOn(today, settings) ? nextDay(today) : today;
}

/** 班表要用到哪幾個營運日的計畫：跨午夜的卡屬於前一天的計畫，所以前後各多看一天 */
export function planDaysFor(window: { start: number; end: number }): string[] {
  const days: string[] = [];
  let day = previousDay(operatingDayOf(window.start));
  const last = operatingDayOf(window.end - 1);
  while (day <= last) {
    days.push(day);
    day = nextDay(day);
  }
  return days;
}

export type CardKind = 'passenger' | 'movement' | 'maintenance' | 'rotation';

/**
 * Which of a vehicle's three rows a card sits on.
 * - line: passenger trips, plus pauses and standby held on a platform (the car is on the main line serving trips).
 * - yard: maintenance in the yard (charging, inspection, servicing, washing, standby, pauses in a slot).
 * - dispatch: moves that exist only to get the car between the two, or to swap it with another car:
 *   main line to yard, yard to main line, every rotation leg, and orders that were not in the plan at all.
 */
export type CardLane = 'line' | 'yard' | 'dispatch';

export function laneOf(kind: CardKind, stationHold = false): CardLane {
  if (kind === 'rotation' || kind === 'movement') return 'dispatch';
  if (kind === 'passenger' || stationHold) return 'line';
  return 'yard';
}

export type RunCard = {
  /** 訂單編號（計畫編號） */
  id: string;
  vehicle: string;
  kind: CardKind;
  /** Row within the vehicle: main line, yard, or dispatch (see laneOf) */
  lane: CardLane;
  tripCode: string;
  label: string;
  /** 整備徽章文字（充電、待命…）；其餘為 null */
  badge: string | null;
  from: string | null;
  to: string | null;
  start: number;
  end: number;
  /** 這張卡屬於哪個營運日的計畫 */
  planDay: string;
  /** 輪替調車段的角色（in／out／final／stay／rest…）；不是輪替就是 null */
  rotationRole: string | null;
  /** 原本是哪一種任務（輪替接手的停站、待命卡會保留原本的種類） */
  baseKind: Exclude<CardKind, 'rotation'>;
};

export type RotationLegInput = PlannedDispatch & { role?: string; superseded?: boolean; planDay?: string };

export function toCard(item: PlannedDispatch, planDay: string, rotationRole: string | null = null): RunCard {
  return {
    id: item.orderId,
    vehicle: item.vehicleCode,
    kind: rotationRole ? 'rotation' : item.kind,
    lane: laneOf(rotationRole ? 'rotation' : item.kind, item.stationHold === true),
    tripCode: item.tripCode,
    label: item.cardLabel || item.tripCode,
    badge: item.maintenance?.typeLabel ?? null,
    from: item.origin?.name ?? null,
    to: item.destination?.name ?? null,
    start: item.departAt,
    end: item.arriveAt,
    planDay,
    rotationRole,
    baseKind: item.kind,
  };
}

const overlaps = (card: { start: number; end: number }, window: { start: number; end: number }) =>
  card.end > window.start && card.start < window.end;

/**
 * 組班表：各營運日計畫裡落在範圍內的卡，加上輪替的調車段。輪替段的編號在計畫裡也有時
 * （第一段接替由派遣照計畫發）以輪替段為準並標成輪替。被後續重發取代的段不列。
 */
export function collectCards(args: {
  plans: ReadonlyArray<{ day: string; planned: readonly PlannedDispatch[] }>;
  rotationLegs: ReadonlyArray<{ operatingDay: string; legs: readonly RotationLegInput[] }>;
  window: { start: number; end: number };
}): RunCard[] {
  const cards = new Map<string, RunCard>();
  for (const plan of args.plans) {
    for (const item of plan.planned) {
      if (!overlaps({ start: item.departAt, end: item.arriveAt }, args.window)) continue;
      if (!cards.has(item.orderId)) cards.set(item.orderId, toCard(item, plan.day));
    }
  }
  for (const item of args.rotationLegs) {
    for (const leg of item.legs) {
      if (leg.superseded) {
        cards.delete(leg.orderId);
        continue;
      }
      if (!overlaps({ start: leg.departAt, end: leg.arriveAt }, args.window)) continue;
      cards.set(leg.orderId, toCard(leg, leg.planDay ?? item.operatingDay, leg.role ?? 'in'));
    }
  }
  return [...cards.values()].sort((a, b) => a.vehicle.localeCompare(b.vehicle) || a.start - b.start);
}

/** 計畫時刻差多少才算改時間（毫秒） */
export const RETIME_MS = 60_000;
/** 現場比計畫晚多少才標出來（毫秒，營運時間） */
export const DEVIATION_MS = 120_000;

export type PlanChange = 'added' | 'removed' | 'retimed' | 'reassigned';
export type Deviation =
  | 'not_started'
  | 'started_late'
  | 'overrun'
  | 'faulted'
  | 'cancelled'
  | 'rotated'
  | 'expired'
  | 'vehicle_mismatch'
  | 'unplanned';
export type CardFlag = PlanChange | Deviation;

export const FLAG_LABELS: Record<CardFlag, string> = {
  added: '新增',
  removed: '取消',
  retimed: '改時間',
  reassigned: '換車',
  not_started: '過時未開始',
  started_late: '晚開始',
  overrun: '超時',
  faulted: '故障',
  cancelled: '已取消',
  rotated: '已改派',
  expired: '逾時結案',
  vehicle_mismatch: '派給別台車',
  unplanned: '計畫外',
};

/**
 * 執行偏差：要通知的那一類（計畫變更只記錄）。
 * 輪替換車取消的單（rotated）是系統照輪替安排收掉的，不算偏差。
 */
export const DEVIATIONS: ReadonlySet<CardFlag> = new Set<CardFlag>([
  'not_started',
  'started_late',
  'overrun',
  'faulted',
  'cancelled',
  'expired',
  'vehicle_mismatch',
  'unplanned',
]);

/** 計畫有變：跟產出時那一版比 */
export function planChanges(published: RunCard | undefined, current: RunCard | undefined): PlanChange[] {
  if (published && !current) return ['removed'];
  if (!published && current) return ['added'];
  if (!published || !current) return [];
  const changes: PlanChange[] = [];
  if (Math.abs(published.start - current.start) >= RETIME_MS || Math.abs(published.end - current.end) >= RETIME_MS) {
    changes.push('retimed');
  }
  if (published.vehicle !== current.vehicle) changes.push('reassigned');
  return changes;
}

export type LiveOrder = {
  orderId: string;
  planOrderId: string | null;
  vehicle: string;
  status: string;
  plannedStart: number | null;
  plannedEnd: number | null;
  startedAt: number | null;
  endedAt: number | null;
  cancelRequested: boolean;
  closedReason: string | null;
  /** payload.cancel_source：誰發起的取消（rotation＝輪替換車） */
  cancelSource?: string | null;
  tripCode: string | null;
};

export type CardState = 'planned' | 'issued' | 'running' | 'done' | 'faulted' | 'cancelled';

export function cardState(order: LiveOrder | undefined): CardState {
  if (!order) return 'planned';
  // 車端始終沒開始、過期由中心端收掉（unstarted-expiry.ts）：不是故障，是這張沒跑
  if (order.closedReason === EXPIRED_UNSTARTED_REASON) return 'cancelled';
  // 中心端取消後車端照協議回報 FAULTED：是取消，不是故障（被別張單取代的 superseded 原本就故障過）
  if (order.status === 'FAULTED' && order.closedReason !== 'cancelled_by_center') return 'faulted';
  if (order.cancelRequested || /cancel/i.test(order.closedReason ?? '')) return 'cancelled';
  if (order.status === 'END') return 'done';
  if (order.status === 'PROCESSING') return 'running';
  return 'issued';
}

/** 現場跟計畫不一樣的地方 */
export function deviations(card: RunCard, order: LiveOrder | undefined, now: number): Deviation[] {
  const state = cardState(order);
  const result: Deviation[] = [];
  if (state === 'faulted') result.push('faulted');
  if (state === 'cancelled') {
    const kind = closeKindOf(order?.closedReason, order?.cancelSource);
    return [...result, kind === 'rotation' ? 'rotated' : kind === 'expired' ? 'expired' : 'cancelled'];
  }
  if (order && order.vehicle !== card.vehicle) result.push('vehicle_mismatch');
  const startedAt = order?.startedAt ?? null;
  if (startedAt == null) {
    if (state !== 'done' && now > card.start + DEVIATION_MS) result.push('not_started');
  } else if (startedAt - card.start > DEVIATION_MS) {
    result.push('started_late');
  }
  const endedAt = order?.endedAt ?? null;
  const finishing = endedAt ?? (state === 'running' ? now : null);
  if (finishing != null && finishing - card.end > DEVIATION_MS) result.push('overrun');
  return result;
}

/** 前後兩版班表差在哪（產出紀錄用） */
export function compareVersions(previous: readonly RunCard[], next: readonly RunCard[]) {
  const before = new Map(previous.map((card) => [card.id, card]));
  const after = new Map(next.map((card) => [card.id, card]));
  let added = 0;
  let removed = 0;
  let retimed = 0;
  let reassigned = 0;
  for (const id of new Set([...before.keys(), ...after.keys()])) {
    for (const change of planChanges(before.get(id), after.get(id))) {
      if (change === 'added') added += 1;
      else if (change === 'removed') removed += 1;
      else if (change === 'retimed') retimed += 1;
      else reassigned += 1;
    }
  }
  return { added, removed, retimed, reassigned };
}
