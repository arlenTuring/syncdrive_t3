import { OperationOrder, OrderStatus } from '../database/entities/operation-order.entity';
import { orderBusinessKind } from './order-business-kind';
import { CLOSE_LABELS, closeKind } from './order-close-reason';

export type ShiftTab = 'mainline' | 'maintenance';

export type ExecutionStatusKey =
  | 'pending'
  | 'running'
  | 'delayed'
  | 'fault_pending'
  | 'faulted'
  | 'cancelled'
  | 'completed';

/**
 * 車輛回報故障、訂單還沒經車端 REST 結案（MQTT vehicle_phase=FAULTED 或 CRITICAL 事件）。
 * 訂單狀態仍是 PENDING／PROCESSING，畫面不能顯示成正常運行，也不能假裝已結案。
 */
export function hasPendingVehicleFault(order: Pick<OperationOrder, 'status' | 'payload'>): boolean {
  if (order.status !== OrderStatus.PENDING && order.status !== OrderStatus.PROCESSING) return false;
  const payload = (order.payload ?? {}) as Record<string, unknown>;
  return Boolean(payload.vehicle_fault) || String(payload.vehicle_phase ?? '').toUpperCase() === 'FAULTED';
}

/** 中心端取消過的單（別名 o）：車端照協議回報 FAULTED 結案，但不是車輛故障 */
export const CENTER_CANCELLED_SQL = `(COALESCE(o.payload->'cancel_requested_at', 'null'::jsonb) <> 'null'::jsonb)`;

/** 同一個判斷的 SQL 版本（班次運行紀錄篩選用） */
export const PENDING_VEHICLE_FAULT_SQL = `(o.status IN ('PENDING', 'PROCESSING') AND (COALESCE(o.payload->'vehicle_fault', 'null'::jsonb) <> 'null'::jsonb OR UPPER(COALESCE(o.payload->>'vehicle_phase', '')) = 'FAULTED'))`;

/**
 * 班次清單只取這些欄位（OperationOrder 的屬性名）；toShiftRecordListItem 用到的就是這些，
 * 外加下面的 payload 摘要。
 */
export const LIST_COLUMNS = [
  'id',
  'tripCode',
  'routeId',
  'vehicleCode',
  'status',
  'createdAt',
  'completedAt',
  'lineKind',
  'delayMinutes',
  'nextStation',
  'plannedStart',
  'plannedEnd',
  'maintStation',
] as const;

/**
 * 清單需要的 payload 子欄（別名 o）：路線名、沒有路線名時的站名、中心端取消與原因、車輛故障。
 * 一張單的完整 payload 有好幾 KB（站序、動作、進度紀錄），清單 20 筆原本就要回傳 30 多 KB；
 * 完整內容走 order/detail。JSON null 拿掉，跟沒有這個欄位一樣（判斷都是 truthy／?? 取值）。
 */
export const LIST_PAYLOAD_SQL = `jsonb_strip_nulls(jsonb_build_object(
  'route_name', o.payload->'route_name',
  'cancel_requested_at', o.payload->'cancel_requested_at',
  'closed_reason', o.payload->'closed_reason',
  'cancel_source', o.payload->'cancel_source',
  'vehicle_fault', o.payload->'vehicle_fault',
  'vehicle_phase', o.payload->'vehicle_phase',
  'stations', CASE
    WHEN COALESCE(btrim(o.payload->>'route_name'), '') = '' AND jsonb_typeof(o.payload->'stations') = 'array' THEN (
      SELECT jsonb_agg(jsonb_build_object('station_name', s.value->'station_name', 'station_id', s.value->'station_id') ORDER BY s.ordinality)
      FROM jsonb_array_elements(o.payload->'stations') WITH ORDINALITY AS s(value, ordinality)
    )
  END
))`;

export type ShiftRecordListItem = {
  order_id: string;
  trip_code: string;
  vehicle_code: string;
  line_kind: string | null;
  order_status: OrderStatus;
  execution_status: ExecutionStatusKey;
  execution_status_label: string;
  route_label: string;
  depart_time: string | null;
  end_time: string | null;
  delay_minutes: number;
  planned_start: string | null;
  planned_end: string | null;
  completed_at: string | null;
  payload: Record<string, unknown> | null;
};

/**
 * 舊示範正線的路線（訂單記錄的 route_id）→ 路線顯示。看的是訂單上的路線，不是班次代號開頭。
 * 新訂單的路線名稱與站序在 payload.route_name／stations。
 */
const MAINLINE_ROUTE_LABELS: Readonly<Record<string, string>> = {
  'ROUTE-MAINLINE-UP': 'S2W→T3→N2W',
  'ROUTE-MAINLINE-DOWN': 'N2W→T3→S2W',
};

export function resolveExecutionStatus(order: OperationOrder): {
  key: ExecutionStatusKey;
  label: string;
} {
  if (order.status === OrderStatus.END) {
    return { key: 'completed', label: '已完成' };
  }
  if (order.status === OrderStatus.FAULTED) {
    // 中心端取消後車端照協議回報 FAULTED：是操作結束，不是車輛故障，篩選也分開算
    const payload = (order.payload ?? {}) as Record<string, unknown>;
    const kind = closeKind(payload);
    if (kind) return { key: 'cancelled', label: CLOSE_LABELS[kind] };
    return { key: 'faulted', label: '故障' };
  }
  if (hasPendingVehicleFault(order)) {
    return { key: 'fault_pending', label: '車輛故障（訂單結案待確認）' };
  }
  if (order.status === OrderStatus.PENDING) {
    return { key: 'pending', label: '待發' };
  }
  if (order.status === OrderStatus.PROCESSING) {
    const delay = Number(order.delayMinutes ?? 0);
    if (delay > 0) {
      return { key: 'delayed', label: '延誤中' };
    }
    return { key: 'running', label: '執行中' };
  }
  return { key: 'pending', label: '待發' };
}

export function buildRouteLabel(order: OperationOrder): string {
  const lineKind = String(order.lineKind ?? '').toUpperCase();
  if (lineKind === 'MAINTENANCE') {
    const slot =
      String(order.nextStation ?? '').trim()
      || String(order.maintStation ?? '').trim()
      || '—';
    return `S2W→${slot}`;
  }
  const routeName = String(order.payload?.route_name ?? '').trim();
  if (routeName) return routeName;
  const stations = Array.isArray(order.payload?.stations) ? order.payload.stations : [];
  const stationNames = stations
    .map((station: Record<string, unknown>) => String(station.station_name ?? station.station_id ?? '').trim())
    .filter(Boolean);
  if (stationNames.length > 1) return stationNames.join('→');
  return MAINLINE_ROUTE_LABELS[String(order.routeId ?? '')] ?? '—';
}

export function formatDateTimeFromMs(
  ms: string | number | null | undefined,
  timeZone = 'Asia/Taipei',
): string | null {
  if (ms == null || ms === '') return null;
  const n = Number(ms);
  if (!Number.isFinite(n)) return null;
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(new Date(n));
  const value = (type: Intl.DateTimeFormatPartTypes) => parts.find((part) => part.type === type)?.value;
  return `${value('year')}-${value('month')}-${value('day')} ${value('hour')}:${value('minute')}:${value('second')}`;
}

/** 計畫發車時刻只看訂單的 planned_start；沒有就是沒有，不從班次代號推 */
export function resolveDepartTime(order: OperationOrder, timeZone = 'Asia/Taipei'): string | null {
  return formatDateTimeFromMs(order.plannedStart, timeZone);
}

export function resolveEndTime(order: OperationOrder, timeZone = 'Asia/Taipei'): string | null {
  if (order.status !== OrderStatus.END) return null;
  return formatDateTimeFromMs(order.plannedEnd, timeZone);
}

export function toShiftRecordListItem(order: OperationOrder, timeZone = 'Asia/Taipei'): ShiftRecordListItem {
  const exec = resolveExecutionStatus(order);
  return {
    order_id: order.id,
    trip_code: order.tripCode,
    vehicle_code: order.vehicleCode,
    line_kind: order.lineKind ?? null,
    order_status: order.status,
    execution_status: exec.key,
    execution_status_label: exec.label,
    route_label: buildRouteLabel(order),
    depart_time: resolveDepartTime(order, timeZone),
    end_time: resolveEndTime(order, timeZone),
    delay_minutes: Number(order.delayMinutes ?? 0),
    planned_start: order.plannedStart ?? null,
    planned_end: order.plannedEnd ?? null,
    completed_at: order.completedAt ?? null,
    payload: (order.payload as Record<string, unknown> | null) ?? null,
  };
}

export function matchesTab(order: OperationOrder, tab: ShiftTab): boolean {
  // 業務分類全系統同一套（見 order-business-kind.ts）；舊版模擬器的 TEST 單在這裡換算
  const lineKind = String(
    orderBusinessKind({ lineKind: order.lineKind, payload: order.payload as Record<string, unknown> | null })
      ?? order.lineKind ?? '',
  ).toUpperCase();
  // 入廠、出廠、調車（TRANSITION）歸整備班次頁籤，正線頁籤只列正線（BUG-029）
  if (tab === 'maintenance') {
    return lineKind === 'MAINTENANCE' || lineKind === 'TRANSITION';
  }
  // 分類不明的單兩個分頁都不列（跟 listShiftRecords 的 SQL 一致），不拿班次代號猜
  return lineKind === 'MAINLINE' || lineKind === 'TEST';
}
