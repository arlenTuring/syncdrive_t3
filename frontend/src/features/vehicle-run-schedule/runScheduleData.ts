import { resolveBrowserApiBaseUrl } from '../../lib/browserApiBase';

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
export type Deviation = 'not_started' | 'started_late' | 'overrun' | 'faulted' | 'cancelled' | 'vehicle_mismatch' | 'unplanned';
export type CardFlag = PlanChange | Deviation;

export const DEVIATIONS: ReadonlySet<CardFlag> = new Set<CardFlag>([
  'not_started',
  'started_late',
  'overrun',
  'faulted',
  'cancelled',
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

/** 算整備的任務（卡片上的說法）；其他停放（待命、暫停、輪替停放）都算調度 */
const YARD_WORK = new Set(['保養', '行檢', '充電', '機動', '洗車']);

export function laneFor(card: Pick<RunCard, 'kind' | 'baseKind' | 'label'>): CardLane {
  // 輪替帶到的卡看它原本是什麼：輪替接手的保養、充電還是整備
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
  if (!response.ok) throw new Error(payload?.message ?? `操作失敗（HTTP ${response.status}）`);
  return payload as T;
}

export const fetchView = (id?: string) => request<ScheduleView>('GET', id ? `?id=${encodeURIComponent(id)}` : '');
export const fetchVersions = () => request<ScheduleVersion[]>('GET', '/versions');
export const fetchLogs = (kind?: LogKind) => request<LogEntry[]>('GET', `/logs?limit=500${kind ? `&kind=${kind}` : ''}`);
export const saveSettings = (settings: RunScheduleSettings) => request<RunScheduleSettings>('PUT', '/settings', settings);
export const generateNow = () => request<{ id: string; operatingDay: string }>('POST', '/generate', {});

/** 開始時間的說法：正數是「當日前 N 小時」，負數是「當日 N 小時」（當日 00:00 之後） */
export function startPhrase(hours: number): { prefix: string; amount: number } {
  return hours >= 0 ? { prefix: '當日前', amount: hours } : { prefix: '當日', amount: -hours };
}

/** 結束時間的說法：正數是「隔日 N 小時」，負數是「隔日前 N 小時」（隔日 00:00 之前） */
export function endPhrase(hours: number): { prefix: string; amount: number } {
  return hours >= 0 ? { prefix: '隔日', amount: hours } : { prefix: '隔日前', amount: -hours };
}

export function describeRange(settings: RunScheduleSettings): string {
  const start = startPhrase(settings.beforeHours);
  const end = endPhrase(settings.afterHours);
  return `${start.prefix} ${start.amount} 小時 到 ${end.prefix} ${end.amount} 小時`;
}

/** 以某營運日為「當日」時，範圍落在幾月幾日幾點（畫面上幫使用者換算） */
export function rangeClock(settings: RunScheduleSettings, day: Date): { start: Date; end: Date } {
  const midnight = new Date(day.getFullYear(), day.getMonth(), day.getDate());
  const nextMidnight = new Date(midnight.getFullYear(), midnight.getMonth(), midnight.getDate() + 1);
  return {
    start: new Date(midnight.getTime() - settings.beforeHours * 3_600_000),
    end: new Date(nextMidnight.getTime() + settings.afterHours * 3_600_000),
  };
}
