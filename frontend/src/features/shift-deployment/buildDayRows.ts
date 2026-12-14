import { zhOperations } from '../../i18n/locales/sections/operations.zh';
import { laneFor, type RunCard, type ScheduleView } from '../vehicle-run-schedule/runScheduleData';
import type { ShiftRow } from './types';

/**
 * 班表部署管理的班次表格：照 deploy.html 列出「當天全部班次」，不是每台車只列目前那一張。
 *
 * 來源是車輛運行班表（/vehicle-run-schedule）：每台車整天的卡片，已對上現場訂單、帶狀態。
 * - 正線班次＝載客班次（line 列）；整備班次＝整備區的保養、行檢、充電、機動、洗車（yard 列）。
 *   調度、過渡、輪替調車這些不是班次，不列（原型也沒有）。
 * - 正在跑的那張用即時查詢那一列（路線站序、進度、延誤、資料過期都在那裡），其餘由卡片組出來。
 * - 排序照原型：行駛中（含故障）在前 → 未發車依時間 → 已完成／取消排最後、新的在前。
 *
 * 運行班表還沒產出（沒有 schedule 或沒有卡）時回 null，呼叫端退回原本的即時查詢。
 */
export type DayLane = 'line' | 'yard';

const pad2 = (n: number) => String(n).padStart(2, '0');

/** 跟車輛運行班表頁同一個寫法：瀏覽器時區的 HH:MM */
export function formatHm(ms: number | null | undefined): string {
  if (ms == null || !Number.isFinite(ms)) return '—';
  const d = new Date(ms);
  return `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}

const CANON = zhOperations.shiftDeploymentExt.canonicalStatus;

function statusOf(card: RunCard): string {
  switch (card.state) {
    case 'running':
      return CANON.onTime;
    case 'done':
      return CANON.completed;
    case 'faulted':
      return CANON.faulted;
    case 'cancelled':
      if (card.flags.includes('rotated')) return CANON.reassigned;
      if (card.flags.includes('expired')) return CANON.expired;
      return CANON.cancelled;
    default:
      return CANON.notDeparted;
  }
}

/** 0：行駛中／故障；1：未發車；2：已完成／取消 */
function groupOf(card: RunCard): number {
  if (card.state === 'running' || card.state === 'faulted') return 0;
  if (card.state === 'done' || card.state === 'cancelled') return 2;
  return 1;
}

function stationsJson(card: RunCard): string {
  const ends = [card.from, card.to].filter((name): name is string => Boolean(name));
  if (ends.length === 2 && ends[0] === ends[1]) ends.pop();
  return JSON.stringify(ends.map((name) => ({ name })));
}

function rowFromCard(card: RunCard, live: ShiftRow | undefined): ShiftRow {
  const planned = formatHm(card.start);
  const startedAt = card.actual?.started_at ?? null;
  const departTime = startedAt != null ? `${planned} → ${formatHm(startedAt)}` : planned;
  const orderId = card.actual?.order_id ?? null;
  // 正在跑的那張：沿用即時查詢那一列（進度、延誤、資料過期），只把時間換成計畫 → 實際
  if (live && card.state === 'running') {
    return { ...live, tripCode: card.tripCode || live.tripCode, departTime };
  }
  return {
    shiftKey: orderId ?? card.id,
    tripCode: card.tripCode,
    directionLabel: card.label,
    vehicleCode: card.actual?.vehicle ?? card.vehicle,
    routeStations: live?.routeStations ?? stationsJson(card),
    segmentIndex: null,
    // 還沒發車停在起點；已完成到終點
    segmentRemainPct: card.state === 'done' ? 0 : null,
    legDistanceMax: live?.legDistanceMax ?? {},
    statusLabel: live && card.state === 'faulted' ? live.statusLabel : statusOf(card),
    statusBg: '',
    statusColor: '',
    departTime,
    maintTypeLabel: card.badge ?? card.label,
    orderStatus: card.actual?.status ?? '',
    hasOrder: orderId != null,
    routeDone: card.state === 'done',
  };
}

export function buildDayRows(view: ScheduleView | null, liveRows: readonly ShiftRow[], lane: DayLane): ShiftRow[] | null {
  if (!view?.schedule || view.cards.length === 0) return null;
  const day = view.schedule.operating_day;
  const liveById = new Map(liveRows.map((row) => [row.shiftKey, row]));
  const cards = view.cards
    .filter((card) => laneFor(card) === lane && card.planDay === day)
    .sort((a, b) => {
      const ga = groupOf(a);
      const gb = groupOf(b);
      if (ga !== gb) return ga - gb;
      return ga === 2 ? b.start - a.start : a.start - b.start;
    });
  return cards.map((card) => rowFromCard(card, liveById.get(card.actual?.order_id ?? '') ?? liveById.get(card.id)));
}
