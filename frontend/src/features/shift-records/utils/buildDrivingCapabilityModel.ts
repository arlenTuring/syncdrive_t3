import type { TFunction } from 'i18next';
import i18n from '../../../i18n';
import { zhOperations } from '../../../i18n/locales/sections/operations.zh';
import type { ShiftRecordAction, ShiftRecordDetail } from '../api/shiftRecordsApi';
import { translateRouteLabel } from '../types';
import {
  catalogVisualForActionType,
  catalogVisualForCode,
} from './mapProtocolActionToCatalog';

export type TaskLaneFilter = 'all' | 'action' | 'event';

export type TimelineEventKind =
  | 'enter'
  | 'exit'
  | 'music'
  | 'door_open'
  | 'door_close'
  | 'signal'
  | 'alert'
  | 'dispatch'
  | 'charging'
  | 'wash'
  | 'maintenance'
  | 'repair'
  | 'parking'
  | 'generic';

export type TimelineEvent = {
  id: string;
  channel: 'action' | 'event';
  kind: TimelineEventKind;
  atMs: number;
  label: string;
  station?: string;
  iconUrl?: string | null;
  actionType?: string;
  actionStatus?: string;
  accelerated?: boolean;
  delayLabel?: string;
  description?: string;
};

export type StatusSegment = {
  id: string;
  fromMs: number;
  toMs: number;
  label: string;
  tone: 'green' | 'blue' | 'red';
};

export type DrivingCapabilityModel = {
  tripCode: string;
  routeEndpoints: string;
  directionLabel: string;
  timeRangeLabel: string;
  durationMinutes: number;
  /** 不到一分鐘的單（例如 0 秒的過渡單）照實際秒數寫，不寫成「1 分鐘」 */
  durationSeconds: number;
  plannedDurationHms: string;
  actualDurationHms: string;
  punctuality: string;
  rangeStartMs: number;
  rangeEndMs: number;
  statusSegments: StatusSegment[];
  events: TimelineEvent[];
};

const EVENT_KINDS = new Set<TimelineEventKind>(['alert']);
const KIND_SET = new Set<TimelineEventKind>([
  'enter',
  'exit',
  'music',
  'door_open',
  'door_close',
  'signal',
  'alert',
  'dispatch',
  'charging',
  'wash',
  'maintenance',
  'repair',
  'parking',
]);

function formatHms(ms: number): string {
  const d = new Date(ms);
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  const ss = String(d.getSeconds()).padStart(2, '0');
  return `${hh}:${mm}:${ss}`;
}

function formatDurationHms(ms: number): string {
  const totalSec = Math.max(0, Math.round(ms / 1000));
  const hh = String(Math.floor(totalSec / 3600)).padStart(2, '0');
  const mm = String(Math.floor((totalSec % 3600) / 60)).padStart(2, '0');
  const ss = String(totalSec % 60).padStart(2, '0');
  return `${hh}:${mm}:${ss}`;
}

function parseEpoch(value: unknown): number | null {
  if (value == null || value === '') return null;
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) return null;
  // unix 秒（約 1e9）誤當毫秒會變成 1970，時軸會被拉成數十年
  if (n < 1e11) return Math.round(n * 1000);
  return Math.round(n);
}

function actionAtMs(action: ShiftRecordAction): number | null {
  return parseEpoch(action.actual_start_time) ?? parseEpoch(action.actual_end_time);
}

/** 與實際動作差超過此時距的計劃／完成時間視為跨日殘值，不納入總時長 */
const RANGE_ANCHOR_WINDOW_MS = 3 * 60 * 60_000;
const DEFAULT_LEG_MS = 6 * 60_000;
const RANGE_PAD_MS = 20_000;

function isNearTrip(candidate: number, anchorMin: number, anchorMax: number): boolean {
  return (
    candidate >= anchorMin - RANGE_ANCHOR_WINDOW_MS
    && candidate <= anchorMax + RANGE_ANCHOR_WINDOW_MS
  );
}

function alignClockOnDay(sourceMs: number, dayAnchorMs: number): number {
  const src = new Date(sourceMs);
  const aligned = new Date(dayAnchorMs);
  aligned.setHours(
    src.getHours(),
    src.getMinutes(),
    src.getSeconds(),
    src.getMilliseconds(),
  );
  return aligned.getTime();
}

function resolveRangeMs(
  detail: ShiftRecordDetail,
  actionTimes: number[],
): { startMs: number; endMs: number; durationMs: number } {
  const plannedStartRaw = parseEpoch(detail.planned_start);
  const plannedEndRaw =
    parseEpoch(detail.planned_end) ?? parseEpoch(detail.payload?.planned_end);
  const completed = parseEpoch(detail.completed_at);

  let startMs: number;
  let endMs: number;

  if (actionTimes.length > 0) {
    const minT = Math.min(...actionTimes);
    const maxT = Math.max(...actionTimes);
    const plannedStart =
      plannedStartRaw != null ? alignClockOnDay(plannedStartRaw, minT) : null;
    const plannedEnd =
      plannedEndRaw != null ? alignClockOnDay(plannedEndRaw, minT) : null;
    const plannedSpanOk =
      plannedStart != null
      && plannedEnd != null
      && plannedEnd > plannedStart
      && plannedEnd - plannedStart <= 90 * 60_000;

    if (plannedSpanOk) {
      startMs = Math.min(plannedStart, minT);
      endMs = Math.max(plannedEnd, maxT);
    } else {
      startMs = minT;
      endMs = Math.max(maxT, minT + 1_000);
    }
    if (completed != null && isNearTrip(completed, startMs, endMs)) {
      endMs = Math.max(endMs, completed);
    }
  } else {
    // 沒有計畫時刻的舊單用現在當畫面範圍起點，不從班次代號推發車時刻
    startMs = plannedStartRaw ?? Date.now();
    endMs = Math.max(
      plannedEndRaw ?? startMs,
      completed != null && isNearTrip(completed, startMs, startMs) ? completed : startMs,
    );
    /*
     * 計畫 0 秒的單（同一處換卡的過渡單，例如 NWU 停車點 → NWU 月台）車本來就不動、沒有站點動作。
     * 以前起訖相同就補成 6 分鐘，畫面整段寫「行駛中」，看起來像車開了 6 分鐘卻什麼都沒記到
     * （2026-11-23 OT040315：車端 4 秒就回報完成）。有完成時刻就照實際；連完成都還沒有、也沒有計畫結束的才用預設長度。
     */
    if (endMs <= startMs && plannedEndRaw == null && completed == null) endMs = startMs + DEFAULT_LEG_MS;
  }

  if (endMs <= startMs) endMs = startMs + 1_000;
  const durationMs = endMs - startMs;
  return {
    startMs: startMs - RANGE_PAD_MS,
    endMs: endMs + RANGE_PAD_MS,
    durationMs,
  };
}

function routeParts(routeLabel: string): string[] {
  return routeLabel.split('→').map((s) => s.trim()).filter(Boolean);
}

function routeEndpoints(routeLabel: string, t: TFunction, language: string): string {
  const parts = routeParts(routeLabel);
  if (parts.length >= 2) {
    const from = translateRouteLabel(parts[0], t, language);
    const to = translateRouteLabel(parts[parts.length - 1], t, language);
    return t('shiftRecordsExt.capability.routeEndpoints', { from, to });
  }
  return translateRouteLabel(routeLabel, t, language) || '—';
}

function directionLabel(routeLabel: string, t: TFunction): string {
  const parts = routeParts(routeLabel);
  const upWord = zhOperations.shiftRecordsExt.routeTerms.upbound;
  const downWord = zhOperations.shiftRecordsExt.routeTerms.downbound;
  const dirRegex = new RegExp(`(${upWord}|${downWord}).*$`);
  const from = parts[0]?.replace(dirRegex, '');
  const to = parts[parts.length - 1]?.replace(dirRegex, '');
  if (from === 'S2W' && to === 'N2W') return t('shiftRecordsExt.capability.upboundRoute');
  if (from === 'N2W' && to === 'S2W') return t('shiftRecordsExt.capability.downboundRoute');
  return t('shiftRecordsExt.capability.genericRoute');
}

function asKind(code: string | null): TimelineEventKind {
  if (code && KIND_SET.has(code as TimelineEventKind)) return code as TimelineEventKind;
  return 'generic';
}

function actionChannel(
  kind: TimelineEventKind,
  status: string,
): 'action' | 'event' {
  if (EVENT_KINDS.has(kind)) return 'event';
  if (status === 'FAILED' || status.includes('ALARM')) return 'event';
  return 'action';
}

function stationLabel(action: ShiftRecordAction): string | undefined {
  const named = String(action.station_display_name ?? '').trim();
  if (named) return named;
  const id = String(action.station_id ?? '').toUpperCase();
  if (id.includes('N2W') || id === 'STATION_1' || id === 'STATION_2') return 'N2W';
  if (id.includes('S2W') || id === 'STATION_5' || id === 'STATION_6') return 'S2W';
  if (id.includes('T3') || id === 'STATION_3' || id === 'STATION_4') return 'T3';
  return undefined;
}

function eventLabel(
  action: ShiftRecordAction,
  visualLabel: string,
  kind: TimelineEventKind,
  t: TFunction,
): string {
  const protocol = String(action.action_type ?? '').toUpperCase();
  if (protocol === 'EMERGENCY_BRAKE') return t('shiftRecordsExt.capability.emergencyBrake');
  if (kind === 'enter') return t('shiftRecordsExt.capability.enter');
  if (kind === 'exit') return t('shiftRecordsExt.capability.exit');
  if (kind === 'music') return t('shiftRecordsExt.capability.playMusic');
  if (kind === 'door_open') return t('shiftRecordsExt.capability.doorOpen');
  if (kind === 'door_close') return t('shiftRecordsExt.capability.doorClose');
  if (kind === 'signal') return t('shiftRecordsExt.capability.checkSignal');
  if (kind === 'alert') {
    return visualLabel === zhOperations.shiftRecordsExt.capability.alert
      ? t('shiftRecordsExt.capability.alert')
      : visualLabel;
  }
  if (kind === 'dispatch') return t('shiftRecordsExt.capability.depart');
  if (kind === 'charging' || kind === 'wash' || kind === 'maintenance' || kind === 'repair' || kind === 'parking') {
    return t(`shiftRecords.capabilityModal.legend.${kind}`);
  }
  return visualLabel || action.action_type;
}

function stationBarLabel(station: string, t: TFunction): string {
  const name = station.trim();
  if (!name) return t('shiftRecordsExt.capability.stationFallback');
  if (name.endsWith(zhOperations.shiftRecordsExt.capability.stationChar)) return name;
  return t('shiftRecordsExt.capability.stationSuffix', { name });
}

function buildStatusSegments(
  events: TimelineEvent[],
  startMs: number,
  endMs: number,
  t: TFunction,
  inPlace = false,
): StatusSegment[] {
  const drivingLabel = t('shiftRecordsExt.capability.driving');
  const main = events
    .filter((e) => e.channel === 'action')
    .sort((a, b) => a.atMs - b.atMs);

  if (main.length === 0) {
    return [
      {
        id: 'travel-all',
        fromMs: startMs,
        toMs: endMs,
        label: inPlace ? t('shiftRecordsExt.capability.inPlace') : drivingLabel,
        tone: inPlace ? 'blue' : 'green',
      },
    ];
  }

  const segments: StatusSegment[] = [];
  let cursor = startMs;
  let dockCount = 0;

  for (const ev of main) {
    if (ev.atMs <= cursor) continue;

    if (ev.kind === 'enter') {
      if (ev.atMs > cursor) {
        segments.push({
          id: `travel-${segments.length}`,
          fromMs: cursor,
          toMs: ev.atMs,
          label: drivingLabel,
          tone: 'green',
        });
      }
      const station = stationBarLabel(ev.station ?? '', t);
      const dwellEnd = Math.min(endMs, ev.atMs + 60_000);
      segments.push({
        id: `dock-${dockCount}`,
        fromMs: ev.atMs,
        toMs: dwellEnd,
        label: station,
        tone: 'blue',
      });
      cursor = dwellEnd;
      dockCount += 1;
      continue;
    }

    if (ev.kind === 'exit' && ev.atMs > cursor) {
      segments.push({
        id: `travel-${segments.length}`,
        fromMs: cursor,
        toMs: ev.atMs,
        label: drivingLabel,
        tone: 'green',
      });
      cursor = ev.atMs;
    }
  }

  if (cursor < endMs) {
    segments.push({
      id: `travel-tail`,
      fromMs: cursor,
      toMs: endMs,
      label: drivingLabel,
      tone: 'green',
    });
  }

  return segments.length > 0
    ? segments
    : [{ id: 'travel-all', fromMs: startMs, toMs: endMs, label: drivingLabel, tone: 'green' }];
}

function punctualityLabel(detail: ShiftRecordDetail, t: TFunction): string {
  if (detail.execution_status === 'running' || detail.execution_status === 'pending') {
    return t('shiftRecordsExt.capability.inProgress');
  }
  if (detail.delay_minutes > 0) return t('shiftRecordsExt.capability.delayed');
  if (detail.execution_status === 'completed') return t('shiftRecordsExt.capability.onTime');
  return '—';
}

function toTimelineEvent(
  action: ShiftRecordAction,
  t: TFunction,
  delayLabel?: string,
): TimelineEvent | null {
  const atMs = actionAtMs(action);
  if (atMs == null) return null;

  const visual = catalogVisualForActionType(action.action_type);
  const kind = asKind(visual?.code ?? null);
  if (kind === 'generic') return null;
  const station = stationLabel(action);
  const status = String(action.action_status ?? '').toUpperCase();
  const channel = actionChannel(kind, status);
  return {
    id: action.action_id,
    channel,
    kind,
    atMs,
    label: eventLabel(action, visual?.label ?? action.action_type, kind, t),
    station,
    iconUrl: visual?.iconUrl ?? null,
    actionType: action.action_type,
    actionStatus: action.action_status,
    delayLabel: kind === 'signal' ? delayLabel : undefined,
    description: String(action.note ?? ''),
  };
}

function dedupeTimelineEvents(events: TimelineEvent[]): TimelineEvent[] {
  const kept: TimelineEvent[] = [];
  for (const event of events) {
    const prev = kept[kept.length - 1];
    if (
      prev
      && prev.channel === event.channel
      && prev.kind === event.kind
      && prev.station === event.station
      && Math.abs(event.atMs - prev.atMs) < 2500
    ) {
      continue;
    }
    kept.push(event);
  }
  return kept;
}

export function iconUrlForTimelineKind(kind: TimelineEventKind): string | null {
  return catalogVisualForCode(kind)?.iconUrl ?? null;
}

export function buildDrivingCapabilityModel(
  detail: ShiftRecordDetail,
  t: TFunction = i18n.t.bind(i18n),
  language: string = i18n.language,
): DrivingCapabilityModel {
  const timedActions = detail.actions
    .map((action) => ({ action, atMs: actionAtMs(action) }))
    .filter((row): row is { action: ShiftRecordAction; atMs: number } => row.atMs != null);

  const { startMs, endMs, durationMs } = resolveRangeMs(
    detail,
    timedActions.map((row) => row.atMs),
  );

  const delayLabel =
    detail.delay_minutes > 0
      ? t('shiftRecordsExt.capability.delayPlusMinutes', { minutes: detail.delay_minutes })
      : undefined;
  const events = dedupeTimelineEvents(
    timedActions
      .map((row) => toTimelineEvent(row.action, t, delayLabel))
      .filter((ev): ev is TimelineEvent => ev != null)
      .sort((a, b) => a.atMs - b.atMs || a.id.localeCompare(b.id)),
  );

  const ends = routeParts(detail.route_label).map((part, index) => (index === 0 ? part.split('·').pop()!.trim() : part));
  const inPlace = ends.length >= 2 && ends[0] === ends[ends.length - 1];
  const statusSegments = buildStatusSegments(events, startMs, endMs, t, inPlace);
  const punctuality = punctualityLabel(detail, t);
  const minutes = Math.max(1, Math.round(durationMs / 60_000));

  return {
    tripCode: detail.trip_code,
    routeEndpoints: routeEndpoints(detail.route_label, t, language),
    directionLabel: directionLabel(detail.route_label, t),
    timeRangeLabel: `${formatHms(startMs + RANGE_PAD_MS)} - ${formatHms(endMs - RANGE_PAD_MS)}`,
    durationMinutes: minutes,
    durationSeconds: Math.round(durationMs / 1000),
    plannedDurationHms: formatDurationHms(durationMs),
    actualDurationHms: formatDurationHms(durationMs),
    punctuality,
    rangeStartMs: startMs,
    rangeEndMs: endMs,
    statusSegments,
    events,
  };
}

export function filterEventsByLane(
  events: TimelineEvent[],
  filter: TaskLaneFilter,
): TimelineEvent[] {
  if (filter === 'all') return events;
  if (filter === 'action') return events.filter((e) => e.channel === 'action');
  return events.filter((e) => e.channel === 'event');
}
