import i18n from '../../i18n';
import type { ExecutionStatusKey } from '../shift-records/types';

export type DispatchBusinessKind = 'MAINLINE' | 'TRANSITION' | 'MAINTENANCE' | 'TEST';

export type DispatchDayItem = {
  order_id: string;
  trip_code: string;
  vehicle_code: string;
  business_kind: DispatchBusinessKind | null;
  execution_status: ExecutionStatusKey;
  execution_status_label: string;
  route_label: string;
  origin_name: string | null;
  source: string | null;
  depart_time: string | null;
  end_time: string | null;
  planned_start: string | null;
  delay_minutes: number;
  created_at: string | null;
};

export type DispatchDayResponse = {
  day: string;
  today: string;
  time_zone: string;
  items: DispatchDayItem[];
};

/** 派遣調度管理（BUG-003）：某營運日實際派出的訂單；不帶 day 就是今天 */
export async function fetchDispatchDay(day?: string): Promise<DispatchDayResponse> {
  const query = day ? `?${new URLSearchParams({ day }).toString()}` : '';
  const response = await fetch(`/syncdrive-api/order/dispatch-day${query}`, { credentials: 'include' });
  const body = (await response.json().catch(() => null)) as (DispatchDayResponse & { message?: string | string[] }) | null;
  if (!response.ok || !body) {
    const message = Array.isArray(body?.message) ? body?.message.join(i18n.t('common.listSeparator')) : body?.message;
    throw new Error(message || `HTTP ${response.status}`);
  }
  return body;
}
