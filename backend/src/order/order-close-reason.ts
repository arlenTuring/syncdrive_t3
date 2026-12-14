import { EXPIRED_UNSTARTED_REASON } from './unstarted-expiry';

/**
 * 中心端收掉的單為什麼結束。車端協議只有 FAULTED 一種結案，取消也是 FAULTED；
 * 介面依這裡分開顯示，不把系統安排好的取消說成故障。
 *
 * - rotation：輪替換車時系統取消（備用車讓出格位、被換下的車收掉後續任務）
 * - expired：車端始終沒開始、過期由主系統結案（unstarted-expiry.ts）
 * - cancelled：其他中心端取消（行控人員取消、被別張單取代）
 */
export type CloseKind = 'rotation' | 'expired' | 'cancelled';

/** 取消時寫在 payload.cancel_source：誰發起的 */
export type CancelSource = 'rotation';

/** 顯示用名稱：表格狀態欄放得下，盡量短 */
export const CLOSE_LABELS: Record<CloseKind, string> = {
  rotation: '已改派',
  expired: '逾時結案',
  cancelled: '已取消',
};

/** 中心端收掉的單（有 cancel_requested_at）回傳原因；不是就回 null */
export function closeKind(payload: unknown): CloseKind | null {
  const value = (payload ?? {}) as Record<string, unknown>;
  if (!value.cancel_requested_at) return null;
  return closeKindOf(value.closed_reason, value.cancel_source);
}

/** 已知是中心端收掉的單，只看原因欄位（SQL 只取這兩欄時用） */
export function closeKindOf(
  closedReason: unknown,
  cancelSource: unknown,
): CloseKind {
  if (closedReason === EXPIRED_UNSTARTED_REASON) return 'expired';
  if (cancelSource === 'rotation') return 'rotation';
  return 'cancelled';
}
