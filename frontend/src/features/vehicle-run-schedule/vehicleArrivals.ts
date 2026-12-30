import { wallClock } from '../../lib/systemTime';
import { laneFor, type CardLane, type RunCard } from './runScheduleData';

/** 清單上的一格：這台車幾點到哪一點 */
export type Arrival = { card: RunCard; at: number; lane: CardLane; place: string | null; cancelled: boolean };

/** 站名的顏色＝類別，跟勾選方塊同色，不必另外畫圖例 */
export const LANE_TEXT: Record<CardLane, string> = {
  line: 'text-text-theme',
  yard: 'text-violet-400',
  dispatch: 'text-text-tertiary',
};

/** 勾選方塊的顏色（設計稿：正線藍、整備紫、調度灰）：只換 Checkbox 用到的色票，尺寸與狀態照元件 */
export const LANE_BOX: Record<CardLane, string> = {
  line: '[--border-primary:var(--link-theme-filled)]',
  yard: '[--border-primary:var(--color-violet-500)] [--link-theme-filled:var(--color-violet-500)] [--link-theme-filled-hover:var(--color-violet-400)]',
  dispatch: '[--link-theme-filled:var(--color-gray-500)] [--link-theme-filled-hover:var(--color-gray-400)]',
};

const minuteOf = (ms: number) => Math.floor(ms / 60_000);

/**
 * 一台車的卡整理成「幾點到哪裡」：
 * - 會移動的卡（載客、調度）算結束時刻＝抵達。
 * - 整備（充電、行檢、保養…）算開始時刻；和抵達同一分鐘時只留整備這一格。
 * - 車還在原地的卡（暫停、待命、原地進出廠）不是抵達，不列。
 */
export function arrivalsOf(cards: readonly RunCard[]): Arrival[] {
  const arrivals: Arrival[] = [];
  let place: string | null = null;
  for (const card of [...cards].sort((a, b) => a.start - b.start || a.end - b.end)) {
    const lane = laneFor(card);
    const cancelled = card.state === 'cancelled' || card.flags.includes('removed');
    const stays = card.to !== null && card.from === card.to;
    const at = stays ? card.start : card.end;
    if (lane === 'dispatch' && card.to !== null && (card.to === place || (stays && (cancelled || place === null)))) continue;
    const last = arrivals.at(-1);
    if (lane === 'yard' && !cancelled && last?.lane === 'dispatch' && last.place === card.to && minuteOf(last.at) === minuteOf(at)) arrivals.pop();
    arrivals.push({ card, at, lane, place: card.to, cancelled });
    if (!cancelled) place = card.to;
  }
  return arrivals.sort((a, b) => a.at - b.at);
}

const HOUR_MS = 3_600_000;
export type HourGrid = { rows: Map<string, Arrival[][]>; columns: number };
/** 一小時排幾欄：最多三排放得下，跟著勾選的類別縮放 */
export const columnsFor = (mostInOneHour: number) => Math.min(6, Math.max(1, Math.ceil(mostInOneHour / 3)));

/** 每台車、每小時一格；畫面和下載用同一份排法 */
export function hourGrid(vehicles: readonly string[], arrivals: readonly Arrival[], start: number, end: number): HourGrid {
  const hourCount = Math.ceil((end - start) / HOUR_MS);
  const rows = new Map(vehicles.map((code) => [code, Array.from({ length: hourCount }, (): Arrival[] => [])]));
  for (const item of arrivals) rows.get(item.card.vehicle)?.[Math.floor((item.at - start) / HOUR_MS)]?.push(item);
  const most = Math.max(0, ...[...rows.values()].flat().map((items) => items.length));
  return { rows, columns: columnsFor(most) };
}

const pad2 = (value: number) => String(value).padStart(2, '0');
/** 小時標題：開頭與跨日那一格加上月日 */
export function hourLabel(start: number, hour: number): { hour: string; date: string | null } {
  const local = wallClock(start + hour * HOUR_MS);
  return { hour: pad2(local.getHours()), date: hour === 0 || local.getHours() === 0 ? `${local.getMonth() + 1}/${local.getDate()}` : null };
}
