import type { PlannedDispatch } from './dispatch.plan';

/** 一筆已確認的輪替對計畫的影響 */
export type RotationOverlay = {
  /** 換手之後的那個營運日：從這一天的計畫起兩台車對調列 */
  effectiveDay: string;
  /** 換手發生的營運日 */
  operatingDay: string;
  outgoing: string;
  incoming: string;
  /**
   * 換手完成的時刻（營運時間，Epoch 毫秒）：對調從這一刻起才算數，不看日期。
   * 換手當天、這一刻之後開始的任務已經是對調後的車做；換手落在午夜之後時，生效日開頭、這一刻之前的
   * 任務還是原本的車做。null＝舊資料：換手當天不對調、整個生效日都對調。
   */
  handoverAt: number | null;
  /** 換手當天要多發的兩趟調車 */
  shunts: PlannedDispatch[];
  /**
   * 不再發的任務。訂單編號帶日期，所以同一份清單涵蓋兩天：換手當天被換車的最後一段，
   * 以及生效日開頭、換手期間才開始的場內任務（兩台車都在換位置，到位後由輪替改發）。
   */
  cancelledOrderIds: string[];
};

/** 調車單裡為了換手加開的調車都開完的時刻（營運時間）；沒有加開的調車就是 null */
export function handoverDoneAt(
  changes: ReadonlyArray<{ kind: string; at: number; durationMs?: number }> | null | undefined,
): number | null {
  const ends = (changes ?? [])
    .filter((change) => change.kind === 'add' && Number.isFinite(change.at))
    .map((change) => change.at + (change.durationMs ?? 0));
  return ends.length ? Math.max(...ends) : null;
}

/**
 * 車隊順序決定「第 N 列由誰擔任」（見 vehicleForRow）。輪替就是把兩台車的位置對調，
 * 所以班次、移動、整備的指派都不必改；換手完成之後整列自動換人。
 *
 * 對調看換手完成的時刻，不看日期切點：`at` 是要問的時刻。換手當天在換手完成之後、生效日在換手完成之前，
 * 都照這一刻判斷。不給 `at` 就是那一天換手完成之後的順序。一張卡只看它開始的時刻，整張由同一台車做。
 *
 * 對調要依發生順序一筆一筆做。車已經不在車隊裡（停用、除役）就跳過那一筆，
 * 不能讓同一台車出現在兩列。
 */
export function fleetAfterRotations(
  fleet: readonly string[],
  overlays: readonly RotationOverlay[],
  day: string,
  at: number = Number.POSITIVE_INFINITY,
): string[] {
  const order = [...fleet];
  for (const overlay of overlays) {
    const sameDay = overlay.operatingDay === day && overlay.handoverAt != null && at >= overlay.handoverAt;
    if (overlay.effectiveDay > day && !sameDay) continue;
    if (overlay.effectiveDay === day && overlay.handoverAt != null && at < overlay.handoverAt) continue;
    const a = order.indexOf(overlay.outgoing);
    const b = order.indexOf(overlay.incoming);
    if (a < 0 || b < 0) continue;
    order[a] = overlay.incoming;
    order[b] = overlay.outgoing;
  }
  return order;
}

/**
 * 換手當天與生效日的計畫照換手完成的時刻分派：每張卡看它開始時兩台車換好了沒有，
 * 換好之前照原本的順序、之後照對調後的順序，整張卡由那一台車做（不拆）。
 * 計畫原本是用那一天換好之後的順序展開的。那一天沒有帶換手時刻的對調就原樣回傳。
 */
export function assignByHandover(
  planned: readonly PlannedDispatch[],
  fleet: readonly string[],
  overlays: readonly RotationOverlay[],
  day: string,
  vehicleForRow: (row: number, fleet: readonly string[]) => string | null,
): PlannedDispatch[] {
  const pending = overlays.filter(
    (overlay) => (overlay.effectiveDay === day || overlay.operatingDay === day) && overlay.handoverAt != null,
  );
  if (pending.length === 0) return [...planned];
  return planned.map((item) => {
    const vehicleCode = vehicleForRow(item.timelineRow, fleetAfterRotations(fleet, overlays, day, item.departAt));
    return vehicleCode && vehicleCode !== item.vehicleCode ? { ...item, vehicleCode } : item;
  });
}

/** 換手當天的計畫：拿掉被取消的任務，加上調車 */
export function applyRotationOverlay(
  planned: readonly PlannedDispatch[],
  overlays: readonly RotationOverlay[],
  day: string,
): PlannedDispatch[] {
  const today = overlays.filter((overlay) => overlay.operatingDay === day);
  const cancelled = new Set(
    overlays
      .filter((overlay) => overlay.operatingDay === day || overlay.effectiveDay === day)
      .flatMap((overlay) => overlay.cancelledOrderIds),
  );
  if (today.length === 0 && cancelled.size === 0) return [...planned];
  return [
    ...planned.filter((item) => !cancelled.has(item.orderId)),
    ...today.flatMap((overlay) => overlay.shunts),
  ].sort((a, b) => a.departAt - b.departAt);
}
