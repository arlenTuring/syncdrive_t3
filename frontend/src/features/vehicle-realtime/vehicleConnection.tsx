import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { fetchVehicleSnapshot } from './api';

/** 車號 → 是否在線（載具即時清單同一套判斷：超過失聯門檻沒有回報就是離線） */
export type VehicleOnlineMap = ReadonlyMap<string, boolean>;

const POLL_MS = 10_000;

/** 同一頁上所有用到的元件（圖台每台車、每張車卡）共用一次讀取 */
const listeners = new Set<(online: VehicleOnlineMap | null) => void>();
let latest: VehicleOnlineMap | null = null;
let timer: number | undefined;
let controller: AbortController | null = null;

function load() {
  controller = new AbortController();
  const { signal } = controller;
  fetchVehicleSnapshot({ keyword: '', page: 1, pageSize: 100, sortBy: 'name', sortDirection: 'asc' }, signal)
    .then((res) => new Map(res.items
      // 從來沒回報過的車（NO_DATA）不算「中斷」，只標曾經在線、現在收不到的
      .filter((item) => item.connectionStatus !== 'NO_DATA')
      .map((item) => [item.vehicleCode, item.connectionStatus === 'ONLINE'] as const)))
    .catch(() => (signal.aborted ? undefined : null))
    .then((next) => {
      if (next === undefined) return;
      latest = next;
      for (const listener of listeners) listener(next);
    });
}

/**
 * 各頁共用的車輛連線狀態（BUG-077、BUG-051）：每 10 秒讀一次載具即時狀態。
 * 讀不到（沒有載具即時權限、後端未就緒）回 null，畫面不猜車有沒有上線。
 */
export function useVehicleOnline(): VehicleOnlineMap | null {
  const [online, setOnline] = useState<VehicleOnlineMap | null>(latest);
  useEffect(() => {
    listeners.add(setOnline);
    if (listeners.size === 1) {
      load();
      timer = window.setInterval(load, POLL_MS);
    }
    return () => {
      listeners.delete(setOnline);
      if (listeners.size === 0) {
        window.clearInterval(timer);
        controller?.abort();
      }
    };
  }, []);
  return online;
}

/** 現在通訊中斷的車號（照車號排序） */
export function offlineVehicles(online: VehicleOnlineMap | null): string[] {
  if (!online) return [];
  return [...online].filter(([, isOnline]) => !isOnline).map(([code]) => code).sort();
}

/** 頁首的通訊中斷提示：有車收不到回報時，說明畫面上的資料停在最後一次回報 */
export function VehicleCommBanner({ online }: { online: VehicleOnlineMap | null }) {
  const { t } = useTranslation();
  const codes = offlineVehicles(online);
  if (!codes.length) return null;
  return (
    <div role="status" className="shrink-0 rounded-lg bg-status-warning-light px-4 py-2 text-body-s text-status-warning-emphasis">
      {t('common.commLostBanner', { codes: codes.join(t('common.listSeparator')) })}
    </div>
  );
}
