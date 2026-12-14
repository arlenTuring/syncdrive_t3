/**
 * 下單執行權的 Postgres advisory lock 編號。同一個資料庫只有拿到它的後端程序可以下單；
 * 取消人工排程也拿同一把，避免取消的同時被發布成訂單（BUG-005）。
 */
export const DISPATCH_EXECUTOR_LOCK = 814729351;
