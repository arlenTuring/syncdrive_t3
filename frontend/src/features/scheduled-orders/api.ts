import type { TFunction } from "i18next";
import i18n from "../../i18n";
import { zhOperations } from "../../i18n/locales/sections/operations.zh";
import { resolveBrowserApiBaseUrl } from "../../lib/browserApiBase";

export type CalendarCategory =
  "running" | "pending" | "fault" | "completed" | "cancelled";
export type ScheduleStation = {
  order: number;
  station_id: string;
  station_name: string;
  actions: string[];
};
export type CalendarItem = {
  source: "schedule" | "order" | "plan";
  source_id: string;
  schedule_id: string | null;
  order_id: string | null;
  display_name: string;
  vehicle_code: string;
  route_id: string | null;
  route_name: string;
  category: CalendarCategory;
  status: string;
  status_hint: string | null;
  planned_start: number;
  planned_end: number | null;
  actual_start: number | null;
  actual_end: number | null;
  reason: string | null;
  stations: ScheduleStation[];
};
export type CalendarResponse = {
  time_zone: string;
  from: number;
  to: number;
  total: number;
  limit_per_group: number;
  unscheduled_count: number;
  days: Record<
    string,
    { counts: Record<CalendarCategory, number>; items: CalendarItem[] }
  >;
};
export type ScheduleOptions = {
  time_zone: string;
  map_id: string | null;
  vehicles: Array<{ vehicle_code: string; display_name: string }>;
  routes: Array<{
    route_id: string;
    route_name: string;
    line_kind: string;
    group_name: string;
    available: boolean;
    unavailable_reason: string | null;
    estimated_minutes: number | null;
    stations: ScheduleStation[];
  }>;
};

const base = () => `${resolveBrowserApiBaseUrl()}/syncdrive-api/order/schedule`;
async function json<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, init);
  const body = (await response.json().catch(() => ({}))) as {
    message?: string | string[];
  };
  if (!response.ok)
    throw new Error(
      Array.isArray(body.message)
        ? body.message.join(i18n.t("common.listSeparator"))
        : body.message || `HTTP ${response.status}`,
    );
  return body as T;
}

function compileZhPattern(zhTemplate: string): { regex: RegExp; names: string[] } {
  const names: string[] = [];
  const parts = zhTemplate.split(/\{\{(\w+)\}\}/g);
  let src = "^";
  for (let i = 0; i < parts.length; i += 1) {
    if (i % 2 === 0) {
      src += parts[i].replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    } else {
      names.push(parts[i]);
      const isTrailing = i === parts.length - 2 && parts[parts.length - 1] === "";
      src += isTrailing ? "(.+)" : "(.+?)";
    }
  }
  src += "$";
  return { regex: new RegExp(src), names };
}

const ORDER_TERM_KEY_BY_ZH = new Map<string, string>(
  Object.entries(zhOperations.scheduledOrders.backendTerms).map(([key, zh]) => [zh, key]),
);
const EVENT_KEY_BY_ZH = new Map<string, string>(
  Object.entries(zhOperations.orderRecords.eventLabels).map(([key, zh]) => [zh, key]),
);
const ORDER_PATTERNS = Object.entries(zhOperations.scheduledOrders.backendPatterns).map(
  ([key, zhTemplate]) => ({ key, ...compileZhPattern(zhTemplate) }),
);

function translateSingleOrderSegmentEn(segment: string, t: TFunction): string {
  const trimmed = segment.trim();
  if (!trimmed) return segment;
  const termKey = ORDER_TERM_KEY_BY_ZH.get(trimmed);
  if (termKey) return t(`scheduledOrders.backendTerms.${termKey}`);
  const eventKey = EVENT_KEY_BY_ZH.get(trimmed);
  if (eventKey) return t(`orderRecords.eventLabels.${eventKey}`);
  for (const pat of ORDER_PATTERNS) {
    const match = pat.regex.exec(trimmed);
    if (!match) continue;
    const params: Record<string, string> = {};
    pat.names.forEach((name, idx) => {
      const val = match[idx + 1] ?? "";
      params[name] = name === "detail" ? (EVENT_KEY_BY_ZH.has(val) ? t(`orderRecords.eventLabels.${EVENT_KEY_BY_ZH.get(val)!}`) : val) : val;
    });
    return t(`scheduledOrders.backendPatterns.${pat.key}`, params);
  }
  return trimmed;
}

export function translateOrderBackendText(
  raw: string | null | undefined,
  t: TFunction,
  language: string,
): string {
  const text = String(raw ?? "").trim();
  if (!text) return "";
  if (!language.startsWith("en")) return text;
  if (text.includes("・")) {
    return text
      .split("・")
      .map((part) => translateSingleOrderSegmentEn(part, t))
      .join(" · ");
  }
  return translateSingleOrderSegmentEn(text, t);
}
export const fetchScheduleOptions = (signal?: AbortSignal) =>
  json<ScheduleOptions>(`${base()}/options`, { signal });
export const fetchScheduleCalendar = (
  from: number,
  to: number,
  vehicleCode: string,
  limitPerGroup: number,
  signal?: AbortSignal,
) => {
  const query = new URLSearchParams({
    from: String(from),
    to: String(to),
    limit_per_group: String(limitPerGroup),
  });
  if (vehicleCode) query.set("vehicle_code", vehicleCode);
  return json<CalendarResponse>(`${base()}/calendar?${query}`, { signal });
};
export const fetchScheduleDetail = (
  item: Pick<CalendarItem, "source" | "source_id">,
  signal?: AbortSignal,
) =>
  json<CalendarItem>(
    `${base()}/detail?source=${item.source}&id=${encodeURIComponent(item.source_id)}`,
    { signal },
  );
export const createSchedule = (input: {
  request_key: string;
  display_name: string;
  vehicle_code: string;
  route_id: string;
  planned_start: number;
}) =>
  json<CalendarItem>(base(), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });

/** 取消還沒下發的人工排程；已下發的要到派遣調度取消那張訂單 */
export const cancelSchedule = (scheduleId: string) =>
  json<CalendarItem>(`${base()}/${encodeURIComponent(scheduleId)}/cancel`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: "{}",
  });
