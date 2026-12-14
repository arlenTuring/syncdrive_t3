import type { TFunction } from 'i18next';
import i18n from '../../i18n';
import { zhOperations } from '../../i18n/locales/sections/operations.zh';
import { resolveBrowserApiBaseUrl } from '../../lib/browserApiBase';
import { translateRouteLabel } from '../shift-records/types';

export type RunScheduleSettings = {
  /** 每天幾點產出（HH:MM） */
  generateAt: string;
  /** 從當日 00:00 往前幾小時開始；負數＝當日 00:00 之後才開始 */
  beforeHours: number;
  /** 到隔日 00:00 往後幾小時結束；負數＝隔日 00:00 之前就結束 */
  afterHours: number;
};

export const HOURS_MIN = -12;
export const HOURS_MAX = 24;

export type CardKind = 'passenger' | 'movement' | 'maintenance' | 'rotation';
/**
 * 每台車的三列：
 * - 正線：載客班次。
 * - 整備：停在某處專門要做好的事：保養、行檢、充電、機動（洗車也算）。
 * - 調度：其他因為排班才有的：暫停、待命、空車移動、出廠入廠、輪替的移動與停放、計畫外的單。
 */
export type CardLane = 'line' | 'yard' | 'dispatch';
export const LANES: readonly CardLane[] = ['line', 'yard', 'dispatch'];

export type CardState = 'planned' | 'issued' | 'running' | 'done' | 'faulted' | 'cancelled';
export type PlanChange = 'added' | 'removed' | 'retimed' | 'reassigned';
export type Deviation =
  | 'not_started'
  | 'started_late'
  | 'overrun'
  | 'faulted'
  | 'cancelled'
  | 'rotated'
  | 'expired'
  | 'vehicle_mismatch'
  | 'unplanned';
export type CardFlag = PlanChange | Deviation;

export const DEVIATIONS: ReadonlySet<CardFlag> = new Set<CardFlag>([
  'not_started',
  'started_late',
  'overrun',
  'faulted',
  'cancelled',
  // 輪替換車取消（rotated）是系統安排的，不算偏差
  'expired',
  'vehicle_mismatch',
  'unplanned',
]);

export type RunCard = {
  id: string;
  vehicle: string;
  kind: CardKind;
  /** 後端給的列（舊規則）；畫面一律用 laneFor 依任務判斷 */
  lane?: CardLane;
  baseKind: Exclude<CardKind, 'rotation'>;
  tripCode: string;
  label: string;
  badge: string | null;
  from: string | null;
  to: string | null;
  start: number;
  end: number;
  planDay: string;
  rotationRole: string | null;
  /** 產出時的時刻與車；產出後才加進來的卡是 null */
  published: { start: number; end: number; vehicle: string } | null;
  state: CardState;
  actual: { order_id: string; vehicle: string; started_at: number | null; ended_at: number | null; status: string } | null;
  flags: CardFlag[];
  flag_labels: string[];
};

export type ScheduleView = {
  schedule: {
    id: string;
    operating_day: string;
    window_start: number;
    window_end: number;
    trigger: 'auto' | 'manual';
    settings: RunScheduleSettings;
    generated_at: number;
    generated_by: string | null;
    live: boolean;
    is_latest: boolean;
  } | null;
  settings: RunScheduleSettings;
  now: number;
  next_generate_at: number;
  vehicles: string[];
  cards: RunCard[];
  counts?: { cards: number; rotation: number; changed: number; deviations: number };
};

export type ScheduleVersion = {
  id: string;
  operating_day: string;
  trigger: 'auto' | 'manual';
  generated_at: number;
  generated_by: string | null;
  cards: number;
};

export type LogKind = 'generate' | 'settings' | 'plan_change' | 'deviation';

export type LogEntry = {
  id: number;
  schedule_id: string | null;
  operating_day: string | null;
  kind: LogKind;
  at: number;
  title: string;
  detail: Record<string, unknown>;
  notify: boolean;
  notified_at: number | null;
  actor: string | null;
};

const YARD_WORK = new Set<string>(Object.values(zhOperations.vehicleRunSchedule.yardWorkTerms));

export function laneFor(card: Pick<RunCard, 'kind' | 'baseKind' | 'label'>): CardLane {
  const kind = card.kind === 'rotation' ? card.baseKind : card.kind;
  if (kind === 'passenger') return 'line';
  if (kind === 'maintenance' && YARD_WORK.has(card.label)) return 'yard';
  return 'dispatch';
}

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  const csrf = document.cookie.split('; ').find((part) => part.startsWith('syncdrive_csrf='))?.split('=').slice(1).join('=');
  const response = await fetch(`${resolveBrowserApiBaseUrl()}/syncdrive-api/vehicle-run-schedule${path}`, {
    method,
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      ...(csrf ? { 'x-csrf-token': decodeURIComponent(csrf) } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const payload = (await response.json().catch(() => null)) as { message?: string } | null;
  if (!response.ok) throw new Error(payload?.message ?? i18n.t('vehicleRunSchedule.actionFailedHttp', { status: response.status }));
  return payload as T;
}

export const fetchView = (id?: string) => request<ScheduleView>('GET', id ? `?id=${encodeURIComponent(id)}` : '');
export const fetchVersions = () => request<ScheduleVersion[]>('GET', '/versions');
export const fetchLogs = (kind?: LogKind) => request<LogEntry[]>('GET', `/logs?limit=500${kind ? `&kind=${kind}` : ''}`);
export const saveSettings = (settings: RunScheduleSettings) => request<RunScheduleSettings>('PUT', '/settings', settings);
export const generateNow = () => request<{ id: string; operatingDay: string }>('POST', '/generate', {});

export function startPhrase(hours: number, t: TFunction = i18n.t.bind(i18n)): { prefix: string; amount: number } {
  return hours >= 0
    ? { prefix: t('vehicleRunSchedule.range.beforeDayPrefix'), amount: hours }
    : { prefix: t('vehicleRunSchedule.range.sameDayPrefix'), amount: -hours };
}

export function endPhrase(hours: number, t: TFunction = i18n.t.bind(i18n)): { prefix: string; amount: number } {
  return hours >= 0
    ? { prefix: t('vehicleRunSchedule.range.nextDayPrefix'), amount: hours }
    : { prefix: t('vehicleRunSchedule.range.beforeNextDayPrefix'), amount: -hours };
}

export function describeRange(settings: RunScheduleSettings, t: TFunction = i18n.t.bind(i18n)): string {
  const start = startPhrase(settings.beforeHours, t);
  const end = endPhrase(settings.afterHours, t);
  return t('vehicleRunSchedule.range.describe', {
    startPrefix: start.prefix,
    startAmount: start.amount,
    endPrefix: end.prefix,
    endAmount: end.amount,
  });
}

function describeLogRange(settings: RunScheduleSettings, t: TFunction): string {
  const start = startPhrase(settings.beforeHours, t);
  const end = endPhrase(settings.afterHours, t);
  return t('vehicleRunSchedule.range.describeLog', {
    startPrefix: start.prefix,
    startAmount: start.amount,
    endPrefix: end.prefix,
    endAmount: end.amount,
  });
}

const CARD_NAME_KEY_BY_ZH = new Map<string, string>(
  Object.entries(zhOperations.vehicleRunSchedule.cardNames).map(([key, zh]) => [zh, key]),
);

const CARD_PATTERNS = Object.entries(zhOperations.vehicleRunSchedule.cardPatterns).map(([key, zhTemplate]) => {
  const names: string[] = [];
  const parts = zhTemplate.split(/\{\{(\w+)\}\}/g);
  let src = '^';
  for (let i = 0; i < parts.length; i += 1) {
    if (i % 2 === 0) src += parts[i].replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    else {
      names.push(parts[i]);
      const isTrailing = i === parts.length - 2 && parts[parts.length - 1] === '';
      src += isTrailing ? '(.+)' : '(.+?)';
    }
  }
  src += '$';
  return { key, regex: new RegExp(src), names };
});

export function translateRunCardName(
  raw: string | null | undefined,
  t: TFunction,
  language: string,
): string {
  const text = String(raw ?? '').trim();
  if (!text) return '';
  if (!language.startsWith('en')) return text;
  const exactKey = CARD_NAME_KEY_BY_ZH.get(text);
  if (exactKey) return t(`vehicleRunSchedule.cardNames.${exactKey}`);
  for (const pat of CARD_PATTERNS) {
    const match = pat.regex.exec(text);
    if (!match) continue;
    const params: Record<string, string> = {};
    pat.names.forEach((name, idx) => {
      params[name] = match[idx + 1] ?? '';
    });
    return t(`vehicleRunSchedule.cardPatterns.${pat.key}`, params);
  }
  return translateRouteLabel(text, t, language);
}

export function translateRunLogActor(
  actor: string | null | undefined,
  t: TFunction,
  language: string,
): string {
  if (!actor || actor === zhOperations.vehicleRunSchedule.systemActor) {
    return t('vehicleRunSchedule.systemActor');
  }
  if (!language.startsWith('en')) return actor;
  return actor;
}

export function translateRunLogTitle(
  log: LogEntry,
  t: TFunction,
  language: string,
): string {
  if (!language.startsWith('en')) return log.title;
  const detail = log.detail ?? {};
  if (log.kind === 'settings' && detail.after && typeof detail.after === 'object') {
    const after = detail.after as Partial<RunScheduleSettings>;
    if (typeof after.generateAt === 'string' && typeof after.beforeHours === 'number' && typeof after.afterHours === 'number') {
      return t('vehicleRunSchedule.logsTab.logSettingsTitle', {
        time: after.generateAt,
        range: describeLogRange({ generateAt: after.generateAt, beforeHours: after.beforeHours, afterHours: after.afterHours }, t),
      });
    }
  }
  if (log.kind === 'generate' && typeof detail.cards === 'number' && typeof detail.vehicles === 'number') {
    const isAuto = detail.trigger === 'auto';
    const base = t(
      isAuto ? 'vehicleRunSchedule.logsTab.logGenerateAuto' : 'vehicleRunSchedule.logsTab.logGenerateManual',
      { day: log.operating_day ?? '', vehicles: detail.vehicles, cards: detail.cards },
    );
    const rot = Number(detail.rotation ?? 0);
    return rot > 0 ? `${base}${t('vehicleRunSchedule.logsTab.logGenerateRotationSuffix', { rotation: rot })}` : base;
  }
  if ((log.kind === 'plan_change' || log.kind === 'deviation') && typeof detail.vehicle === 'string' && typeof detail.trip_code === 'string' && typeof detail.flag === 'string') {
    const flagKey = `vehicleRunSchedule.flags.${detail.flag}`;
    const trFlag = t(flagKey);
    return t('vehicleRunSchedule.logsTab.logCardFlagTitle', {
      vehicle: detail.vehicle,
      trip: detail.trip_code,
      flag: trFlag === flagKey ? detail.flag : trFlag,
    });
  }
  return log.title;
}

export function rangeClock(settings: RunScheduleSettings, day: Date): { start: Date; end: Date } {
  const midnight = new Date(day.getFullYear(), day.getMonth(), day.getDate());
  const nextMidnight = new Date(midnight.getFullYear(), midnight.getMonth(), midnight.getDate() + 1);
  return {
    start: new Date(midnight.getTime() - settings.beforeHours * 3_600_000),
    end: new Date(nextMidnight.getTime() + settings.afterHours * 3_600_000),
  };
}
