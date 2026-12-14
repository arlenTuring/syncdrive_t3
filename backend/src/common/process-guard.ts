import { Logger } from '@nestjs/common';

/**
 * 資料庫、Redis、MQTT 短暫中斷時，背景工作（計時器、不等結果的呼叫）可能留下沒接住的 Promise 拒絕。
 * Node 預設遇到這種情況會直接結束整個程序：資料庫停 90 秒，後端就停了，資料庫回來也不會自己起來（BUG-076）。
 *
 * 這類錯誤是暫時性的：記錄後繼續服務，連線恢復後各服務照常重試。
 * 同一則訊息 30 秒內只記一次（附累計次數），中斷期間不會把日誌灌爆。
 */
const REPEAT_WINDOW_MS = 30_000;

export function installProcessGuard(logger = new Logger('Process')): () => void {
  const seen = new Map<string, { at: number; suppressed: number }>();

  const onRejection = (reason: unknown) => {
    const error = reason instanceof Error ? reason : new Error(String(reason));
    const key = error.message;
    const now = Date.now();
    const last = seen.get(key);
    if (last && now - last.at < REPEAT_WINDOW_MS) {
      last.suppressed += 1;
      return;
    }
    const repeated = last?.suppressed ? `（前 30 秒內另有 ${last.suppressed} 次相同錯誤）` : '';
    seen.set(key, { at: now, suppressed: 0 });
    if (seen.size > 200) seen.clear();
    logger.error(`未處理的非同步錯誤，已攔下、服務繼續：${error.message}${repeated}`, error.stack);
  };

  process.on('unhandledRejection', onRejection);
  return () => process.off('unhandledRejection', onRejection);
}
