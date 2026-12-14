/**
 * 從派遣調度管理「建立派遣」前往排程訂單管理並直接打開「建立排程」（BUG-003）。
 * 人工派車照原本設計走排程訂單：選車、路線與計畫開始時間，到時間發給指定的車，不加主管核准。
 */
export const OPEN_SCHEDULED_ORDERS_EVENT = 'syncdrive:open-scheduled-orders'

let pendingCreate = false

/** 排程訂單管理掛載時讀一次：是不是從「建立派遣」過來、要直接打開建立表單 */
export function takeScheduledOrderCreateRequest(): boolean {
  const value = pendingCreate
  pendingCreate = false
  return value
}

export function openScheduledOrderCreate(): void {
  pendingCreate = true
  window.dispatchEvent(new CustomEvent(OPEN_SCHEDULED_ORDERS_EVENT))
}
