import { useCallback, useEffect, useRef, useState } from 'react';
import i18n from '../../../i18n';
import { zhOperations } from '../../../i18n/locales/sections/operations.zh';
import {
  DEPLOYMENT_CURRENT_MODE_SQL,
  DEPLOYMENT_EXECUTING_SCHEDULE_SQL,
  DEPLOYMENT_MAJOR_EVENTS_SQL,
  DEPLOYMENT_VEHICLE_LIST_SQL,
  MAINLINE_SHIFTS_SQL,
  MAINTENANCE_SHIFTS_SQL,
} from '../../dashboard/constants/demoSql';
import { executeDatasourceQuery, getDataSourceById } from '../../dashboard/store/useDataSourceStore';
import { parseLegDistanceMax } from '../../dashboard/route-progress/legProgress';
import { subscribeDatasourceInvalidation } from '../../dashboard/utils/datasourceInvalidationBus';
import { fetchView, type ScheduleView } from '../../vehicle-run-schedule/runScheduleData';
import { buildDayRows } from '../buildDayRows';
import {
  fetchOperationShiftDetail,
  fetchOperationShiftList,
} from '../../shift-list/api/operationShiftApi';
import {
  readPendingScheduleAdjust,
  refreshPendingScheduleAdjust,
} from '../pendingScheduleAdjust';
import {
  FALLBACK_EVENT,
  FALLBACK_MAINLINE,
  FALLBACK_MAINTENANCE,
  FALLBACK_MODE,
  FALLBACK_SCHEDULE,
  FALLBACK_STATS,
  FALLBACK_VEHICLES,
} from '../fallback';
import type {
  CurrentModeData,
  DataStatsData,
  ExecutingScheduleData,
  MajorEventData,
  ShiftRow,
} from '../types';

const DS = 'default-internal';

/** 後端失效通知裡跟班次清單有關的標籤（backend datasource-invalidation.service.ts 的 DS_TAGS） */
const LIVE_TAGS = new Set([
  'table:operation_orders',
  'domain:mainline_shifts',
  'domain:maintenance_shifts',
  'domain:shift_center',
  'domain:operation_status',
]);
/** 兩次清單重查至少隔多久（後端本身也限每秒一次） */
const LIVE_MIN_GAP_MS = 1_000;
/** 整天班次（車輛運行班表）多久重抓一次；即時通知每秒都可能來，班表本身不用那麼勤 */
const DAY_VIEW_MAX_AGE_MS = 5_000;

const dayView = { data: null as ScheduleView | null, at: 0, pending: null as Promise<ScheduleView | null> | null };

/** 車輛運行班表（整天的卡片＋狀態）。抓不到（沒權限、還沒產出）就回 null，表格退回即時查詢 */
async function loadDayView(force = false): Promise<ScheduleView | null> {
  if (!force && Date.now() - dayView.at < DAY_VIEW_MAX_AGE_MS) return dayView.data;
  if (dayView.pending) return dayView.pending;
  dayView.pending = fetchView()
    .then((view) => view)
    .catch(() => null)
    .then((view) => {
      dayView.data = view;
      dayView.at = Date.now();
      dayView.pending = null;
      return view;
    });
  return dayView.pending;
}

/** 班次表格：有運行班表就列整天（deploy.html），沒有就是即時查詢那幾列 */
function tableRows(view: ScheduleView | null, liveRows: Record<string, unknown>[], lane: 'line' | 'yard'): ShiftRow[] {
  const live = liveRows.map(mapShiftRow);
  return buildDayRows(view, live, lane) ?? live;
}

function str(row: Record<string, unknown> | undefined, key: string, fallback = ''): string {
  const v = row?.[key];
  if (v === null || v === undefined) return fallback;
  return String(v);
}

function num(row: Record<string, unknown> | undefined, key: string, fallback = 0): number {
  const v = Number(row?.[key]);
  return Number.isFinite(v) ? v : fallback;
}

/** NULL／空值是「不知道」，不能被 Number(null) 變成 0 */
function nullableNum(row: Record<string, unknown> | undefined, key: string): number | null {
  const v = row?.[key];
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

/**
 * 站序：有就用單上的（payload.stations）。進出廠、待命這類沒有站序的單，用單上的起點→終點；
 * 起訖同一點（原地待命、暫停）只畫一個點。不要補一條車根本不會走的固定路線。
 */
function routeStationsOf(row: Record<string, unknown>): string {
  const raw = str(row, 'route_stations').trim();
  if (raw && raw !== '[]') return raw;
  const point = (nameKey: string, idKey: string) => {
    const name = str(row, nameKey);
    return name && name !== '—' ? { name, station_id: str(row, idKey) || undefined } : null;
  };
  const ends = [point('st_a', 'origin_station_id'), point('st_c', 'destination_station_id')]
    .filter((item): item is { name: string; station_id: string | undefined } => item !== null);
  const sameSpot = ends.length === 2
    && (ends[0].station_id ? ends[0].station_id === ends[1].station_id : ends[0].name === ends[1].name);
  return JSON.stringify(sameSpot ? [ends[0]] : ends);
}

const CANON = zhOperations.shiftDeploymentExt.canonicalStatus;

function mapShiftRow(row: Record<string, unknown>): ShiftRow {
  const delay = num(row, 'delay_minutes');
  let statusLabel = str(row, 'status_label', '—');
  if (statusLabel === CANON.pendingBackend) statusLabel = CANON.notDeparted;
  if (statusLabel === CANON.inProgress) statusLabel = CANON.onTime;
  if (statusLabel === CANON.endedBackend) statusLabel = CANON.completed;
  if (delay > 0 && (statusLabel === CANON.onTime || statusLabel === CANON.delayedBackend) && !statusLabel.includes('+')) {
    statusLabel = `${CANON.delayPrefix}${delay}${CANON.delaySuffix}`;
  }
  return {
    shiftKey: str(row, 'shift_key', str(row, 'trip_code')),
    tripCode: str(row, 'trip_code', '—'),
    directionLabel: str(row, 'direction_label', '—'),
    vehicleCode: str(row, 'vehicle_code', '—'),
    routeStations: routeStationsOf(row),
    // route_progress 不用：正線 SQL 沒有車端值時給固定 18，畫面會一直停在同一格。
    // 進度改由車端 MQTT 依距離推進（ShiftRouteTrack），SQL 只在還沒收到回報時墊底。
    segmentIndex: nullableNum(row, 'segment_index'),
    segmentRemainPct: nullableNum(row, 'segment_remain_pct'),
    legDistanceMax: parseLegDistanceMax(row?.leg_distance_max_m),
    statusLabel,
    statusBg: str(row, 'status_bg', 'rgba(34,197,94,0.2)'),
    statusColor: str(row, 'status_color', '#4ADE80'),
    // deploy.html「實際發車時間」：發車了寫「預計 → 實際」（09:54 → 09:59），還沒發車只寫預計（10:42）
    departTime: row?.actual_depart_time
      ? `${str(row, 'depart_time', '—')} → ${str(row, 'actual_depart_time')}`
      : str(row, 'depart_time', '—'),
    maintTypeLabel: str(row, 'maint_type_label') || undefined,
    orderStatus: str(row, 'order_status'),
  };
}

async function querySql(sql: string): Promise<Record<string, unknown>[]> {
  try {
    return await executeDatasourceQuery(DS, sql);
  } catch {
    return [];
  }
}

/**
 * 中心端主動取消一張正線訂單。orderId 是 MAINLINE_SHIFTS_SQL 的 shift_key，
 * 即 operation_orders.order_id——不是整備班次那種計畫區塊 id，那種沒有真訂單
 * 可以取消，呼叫端要先擋掉。
 *
 * 端點是內部用的（見 backend order.controller.ts 的 PUT order/cancel/:id），
 * 不掛 @ExternalApi，只有本機／內網打得到，不對協力廠商開放。
 */
export async function cancelShiftOrder(orderId: string): Promise<void> {
  const ds = getDataSourceById(DS);
  const backendUrl = ds?.backendUrl ?? '';
  const res = await fetch(`${backendUrl}/syncdrive-api/order/cancel/${encodeURIComponent(orderId)}`, {
    method: 'PUT',
  });
  if (!res.ok) {
    const body = await res.json().catch(() => null);
    throw new Error(body?.message ?? i18n.t('shiftDeployment.errors.cancelFailed', { status: res.status }));
  }
}

/**
 * 即時調度引擎目前有沒有在自動下訂單。內部用端點（見 backend
 * dispatch.controller.ts），不掛 @ExternalApi。
 *
 * 拉不到（後端沒開、網路問題）回 null，畫面上顯示「狀態未知」而不是猜一個值——
 * 猜錯的話，行控人員會以為引擎已經停了，其實還在照常發車。
 */
/**
 * 數據統計：跟總控大屏「班次中心」同一支後端計算（BUG-007）。分母是今天採用的每日計畫裡的
 * 載客班次，不是「已經下發的訂單」——原本只數已下發的單，晚上看會只有幾十班，跟大屏對不起來。
 * 準點率＝完成且沒延誤／完成。讀不到回 null，由呼叫端維持原值。
 */
export async function fetchShiftCenterStats(): Promise<DataStatsData | null> {
  try {
    const ds = getDataSourceById(DS);
    const backendUrl = ds?.backendUrl ?? '';
    const res = await fetch(`${backendUrl}/syncdrive-api/operation-metrics/shift-center`, { credentials: 'include' });
    if (!res.ok) return null;
    const body = await res.json() as {
      total_shifts?: number; completed_shifts?: number; delayed_shifts?: number; achievement_pct?: number;
      unachieved?: { faulted?: number; cancelled?: number } | null;
      trips?: Array<{ completed?: boolean; delayed?: boolean }>;
    };
    if (typeof body?.total_shifts !== 'number') return null;
    const completed = body.completed_shifts ?? 0;
    const ontime = (body.trips ?? []).filter((trip) => trip.completed && !trip.delayed).length;
    return {
      ontimePct: completed > 0 ? Math.round((ontime * 1000) / completed) / 10 : 0,
      achievementPct: body.total_shifts > 0 ? Math.round((completed * 1000) / body.total_shifts) / 10 : 0,
      totalCount: body.total_shifts,
      completedCount: completed,
      delayedCount: body.delayed_shifts ?? 0,
      abnormalCount: body.unachieved?.faulted ?? 0,
      cancelledCount: body.unachieved?.cancelled ?? 0,
    };
  } catch {
    return null;
  }
}

export async function fetchDispatchEnabled(): Promise<boolean | null> {
  try {
    const ds = getDataSourceById(DS);
    const backendUrl = ds?.backendUrl ?? '';
    const res = await fetch(`${backendUrl}/syncdrive-api/dispatch/status`);
    if (!res.ok) return null;
    const body = await res.json();
    return typeof body?.enabled === 'boolean' ? body.enabled : null;
  } catch {
    return null;
  }
}

/**
 * 暫停／恢復即時調度引擎下新訂單。暫停不影響已經在跑的訂單——車輛會把手上
 * 這一趟開完，只是不會再收到下一張，讓模擬器可以接手測試用的車輛而不用跟
 * 真實班表搶車。
 */
export async function setDispatchEnabled(enabled: boolean): Promise<void> {
  const ds = getDataSourceById(DS);
  const backendUrl = ds?.backendUrl ?? '';
  const res = await fetch(`${backendUrl}/syncdrive-api/dispatch/enable`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ enabled }),
  });
  if (!res.ok) {
    const body = await res.json().catch(() => null);
    throw new Error(body?.message ?? i18n.t('shiftDeployment.errors.settingFailed', { status: res.status }));
  }
}

function readDeploymentMeta(body: Record<string, unknown> | undefined): {
  deployedBy: string;
} {
  const raw = body?.deployment;
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { deployedBy: '' };
  }
  const deployedBy = String((raw as Record<string, unknown>).deployedBy ?? '').trim();
  return { deployedBy };
}

function modeOf(row: Record<string, unknown>): CurrentModeData {
  return {
    modeLabel: str(row, 'mode_label', FALLBACK_MODE.modeLabel),
    modeLevel: str(row, 'mode_level', FALLBACK_MODE.modeLevel),
  };
}

export function useDeploymentData() {
  const [mode, setMode] = useState<CurrentModeData>(FALLBACK_MODE);
  const [stats, setStats] = useState<DataStatsData>(FALLBACK_STATS);
  const [schedule, setSchedule] = useState<ExecutingScheduleData>(FALLBACK_SCHEDULE);
  const [event, setEvent] = useState<MajorEventData | null>(FALLBACK_EVENT);
  const [vehicles, setVehicles] = useState<string[]>(FALLBACK_VEHICLES);
  const [mainline, setMainline] = useState<ShiftRow[]>(FALLBACK_MAINLINE);
  const [maintenance, setMaintenance] = useState<ShiftRow[]>(FALLBACK_MAINTENANCE);
  const [dispatchEnabled, setDispatchEnabledState] = useState<boolean | null>(null);
  const [reloadToken, setReloadToken] = useState(0);
  const reload = useCallback(() => setReloadToken((n) => n + 1), []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const [modeRows, centerStats, scheduleRows, eventRows, vehicleRows, mainRows, maintRows, dispatchEnabledValue, view] =
        await Promise.all([
          querySql(DEPLOYMENT_CURRENT_MODE_SQL),
          fetchShiftCenterStats(),
          querySql(DEPLOYMENT_EXECUTING_SCHEDULE_SQL),
          querySql(DEPLOYMENT_MAJOR_EVENTS_SQL),
          querySql(DEPLOYMENT_VEHICLE_LIST_SQL),
          querySql(MAINLINE_SHIFTS_SQL),
          querySql(MAINTENANCE_SHIFTS_SQL),
          fetchDispatchEnabled(),
          loadDayView(true),
        ]);
      if (cancelled) return;
      setDispatchEnabledState(dispatchEnabledValue);

      const modeRow = modeRows[0];
      if (modeRow) setMode(modeOf(modeRow));

      if (centerStats) setStats(centerStats);

      // 執行班表卡只採用主系統「使用中」的班表；示範 SQL 的班表名、審核人與時段說明不是真資料，不用
      void scheduleRows;
      let nextSchedule: ExecutingScheduleData = { ...FALLBACK_SCHEDULE, pending: false };

      try {
        const inUse = await fetchOperationShiftList({
          usage_status: 'in_use',
          page: 1,
          page_size: 1,
        });
        const deployed = inUse.items[0];
        if (deployed) {
          let deployedBy = '';
          try {
            const detail = await fetchOperationShiftDetail(deployed.shift_id);
            deployedBy = readDeploymentMeta(detail.body).deployedBy;
          } catch {
            // keep empty reviewer
          }
          nextSchedule = {
            ...nextSchedule,
            scheduleMeta: CANON.currentScheduleActive,
            statusLabel: CANON.inProgress,
            scheduleName: deployed.name,
            reviewerName: deployedBy || nextSchedule.reviewerName,
            pending: false,
          };
        }
      } catch {
        // keep SQL / fallback executing card
      }

      await refreshPendingScheduleAdjust();
      const pending = readPendingScheduleAdjust();
      if (pending) {
        nextSchedule = {
          ...nextSchedule,
          pending: true,
          request: { name: pending.shiftName || pending.shiftId, statusLabel: CANON.inReview },
        };
      }
      if (!cancelled) setSchedule(nextSchedule);

      const eventRow = eventRows[0];
      setEvent(eventRow
        ? {
            title: str(eventRow, 'event_title'),
            level: str(eventRow, 'event_level'),
            date: str(eventRow, 'event_date'),
            time: str(eventRow, 'event_time'),
          }
        : null);

      setVehicles(vehicleRows.map((row) => str(row, 'vehicle_code')).filter(Boolean));
      setMainline(tableRows(view, mainRows, 'line'));
      setMaintenance(tableRows(view, maintRows, 'yard'));
    })();
    return () => {
      cancelled = true;
    };
  }, [reloadToken]);

  /*
   * 班次清單跟著後端即時變：車端 MQTT 換單、到站換段、狀態或延誤改變時，後端寫庫後推
   * datasource/invalidate（mqtt.service.ts → emitOrderLifecycle，最多每秒一次）。收到就只重查
   * 清單與統計，不重拉班表、待核准那些慢資料。查詢中又來通知就排一次補查，不疊、不丟。
   * 進度條本身不靠重查：ShiftRouteTrack 直接吃車隊 MQTT。
   */
  const liveRef = useRef({ running: false, again: false, timer: 0, lastAt: 0 });
  useEffect(() => {
    let disposed = false;
    const live = liveRef.current;
    const run = async () => {
      if (live.running) {
        live.again = true;
        return;
      }
      live.running = true;
      live.lastAt = Date.now();
      try {
        const [modeRows, centerStats, mainRows, maintRows, view] = await Promise.all([
          querySql(DEPLOYMENT_CURRENT_MODE_SQL),
          fetchShiftCenterStats(),
          querySql(MAINLINE_SHIFTS_SQL),
          querySql(MAINTENANCE_SHIFTS_SQL),
          loadDayView(),
        ]);
        if (disposed) return;
        if (modeRows[0]) setMode(modeOf(modeRows[0]));
        if (centerStats) setStats(centerStats);
        setMainline(tableRows(view, mainRows, 'line'));
        setMaintenance(tableRows(view, maintRows, 'yard'));
      } finally {
        live.running = false;
        if (live.again && !disposed) {
          live.again = false;
          schedule();
        }
      }
    };
    const schedule = () => {
      if (live.timer) return;
      const wait = Math.max(0, LIVE_MIN_GAP_MS - (Date.now() - live.lastAt));
      live.timer = window.setTimeout(() => {
        live.timer = 0;
        void run();
      }, wait);
    };
    const unsubscribe = subscribeDatasourceInvalidation((payload) => {
      if (payload.tags.some((tag) => LIVE_TAGS.has(tag))) schedule();
    });
    return () => {
      disposed = true;
      unsubscribe();
      if (live.timer) window.clearTimeout(live.timer);
      live.timer = 0;
    };
  }, []);

  return { mode, stats, schedule, event, vehicles, mainline, maintenance, dispatchEnabled, reload };
}
