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

/** 一小時排幾欄：最多三排放得下，跟著勾選的類別縮放 */
export const columnsFor = (mostInOneHour: number) => Math.min(6, Math.max(1, Math.ceil(mostInOneHour / 3)));
