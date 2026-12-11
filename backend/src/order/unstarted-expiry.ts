/**
 * 已下發、車端始終沒有開始、而且計畫結束早就過了的單。
 *
 * 車端會自己略過這種單（模擬器記「錯過」：晚發或整張單過期才輪到），但不會回報主系統，
 * 單就一直停在 PENDING。留著的話，凡是看「這台車還有哪些單沒做」的規則都會把它當成待開的任務。
 * 2026-12-11 GCP 72 小時測試：PMS07 開跑時錯過的 261210-NT0834 一直待執行，輪替以為 PMS07
 * 「還在開換手前的任務」，回場單等了 13 小時沒發，整個場區卡死。
 *
 * 寬限刻意放寬：前一班晚到時，車端照樣晚發（不跳過），可能在計畫結束後才開始，所以只把
 * 遠遠超過計畫結束的單當成放棄。
 */
export const UNSTARTED_EXPIRE_GRACE_MS = 30 * 60_000;

/** 主系統替這種單結案時寫的 closed_reason */
export const EXPIRED_UNSTARTED_REASON = 'expired_unstarted';

/** 計畫結束（營運時刻，毫秒）已經過了寬限：沒開始過的單視為放棄 */
export function isUnstartedExpired(plannedEnd: unknown, operatingNow: number): boolean {
  const end = Number(plannedEnd);
  return Number.isFinite(end) && end > 0 && end + UNSTARTED_EXPIRE_GRACE_MS < operatingNow;
}
