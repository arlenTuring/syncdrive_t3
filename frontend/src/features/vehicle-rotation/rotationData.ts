import type { TFunction } from 'i18next';
import i18n from '../../i18n';
import { zhOperations } from '../../i18n/locales/sections/operations.zh';
import { resolveBrowserApiBaseUrl } from '../../lib/browserApiBase';
import { translateRouteLabel } from '../shift-records/types';

export type RotationMode = 'confirm' | 'auto';
export type HoldState = 'available' | 'reserved' | 'overhaul';
/** failed：紀錄是已完成、調車單卻異常結束（後端今日畫面判斷，不寫回資料庫，BUG-066） */
export type ItemStatus = 'pending' | 'confirmed' | 'skipped' | 'done' | 'aborted' | 'failed';
export type StepStatus = 'waiting' | 'running' | 'done' | 'fault' | 'warn';
export type RecoveryState = 'none' | 'running' | 'done' | 'incomplete';
export type ChangeKind = 'add' | 'cancel' | 'reassign';
export type PlanTaskKind = 'passenger' | 'movement' | 'maintenance';

export type RotationRules = {
  intervalKm: number;
  /** 擔任這些時間線（列號）的車才能接替；這些線上的車不會被排進需要被輪替的隊伍 */
  takeoverRows: number[];
  windowStart: string;
  windowEnd: string;
  mode: RotationMode;
  reportBy: string;
};

export type ShuntChange = {
  key: string;
  at: number;
  kind: ChangeKind;
  taskKind: PlanTaskKind;
  tripCode: string | null;
  route: string;
  before: string | null;
  after: string | null;
  estimated?: boolean;
};

export type ShuntOrder = {
  code: string;
  outgoing: string;
  incoming: string;
  window: {
    row: number;
    zone: string;
    location: string;
    meetAt: string;
    takeoverDepartAt: number;
  };
  changes: ShuntChange[];
  context: { trip_code: string; depart_at: number; vehicle_code: string | null; origin: string; destination: string }[];
  counts: { add: number; cancel: number; reassign: number; passenger: number; unaffected: number };
};

export type CarView = {
  code: string;
  row: number;
  on_line: boolean;
  current_km: number;
  last_rotation_km: number;
  battery_pct: number | null;
  rest_since: number | null;
  hold: HoldState;
  location: string | null;
  state: string;
};

export type FleetCar = CarView & { next_rotation_km: number; blockers: string[]; takeover_row?: boolean };

export type MonitorStep = {
  key: string;
  label: string;
  detail: string;
  at: number | null;
  /** actual＝車端回報的實際時刻；planned＝計畫時刻（還沒回報） */
  timeKind?: 'actual' | 'planned' | 'none';
  status: StepStatus;
};

export type RecoveryView = {
  state: RecoveryState;
  legs: Array<{
    vehicle: string;
    trip_code: string;
    role: 'fallback' | 'return';
    phase: string;
    order_status: string | null;
    result: 'done' | 'failed' | null;
    failure: string | null;
  }>;
};

export type HistoryEntry = { at: number; kind: string; text: string };

export type RotationItem = {
  id: string;
  operating_day: string;
  effective_day: string;
  status: ItemStatus;
  fault: string | null;
  order: ShuntOrder;
  confirmed_by: string | null;
  incoming_status: CarView | null;
  steps: MonitorStep[];
  recovery_state?: RecoveryState;
  recovery?: RecoveryView | null;
  history?: HistoryEntry[];
};

export type RotationToday = {
  operating_day: string;
  now: number;
  rules: RotationRules;
  deployed_at: number | null;
  report_generated_at: number | null;
  blocked: { code: string; reason: string }[];
  items: RotationItem[];
  /** 規則視窗選時間線用：部署中班表的每一條時間線列號；沒有部署中的班表時是 null */
  row_options: number[] | null;
};

export type RotationRecord = {
  id: string;
  at: number | null;
  operating_day: string;
  outgoing: string;
  incoming: string;
  location: string;
  result: 'done' | 'skipped' | 'aborted';
  recovery_state?: RecoveryState;
  fault: string | null;
  by: string | null;
  history?: HistoryEntry[];
};

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  const csrf = document.cookie.split('; ').find((part) => part.startsWith('syncdrive_csrf='))?.split('=').slice(1).join('=');
  const response = await fetch(`${resolveBrowserApiBaseUrl()}/syncdrive-api/vehicle-rotation${path}`, {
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

export const fetchToday = () => request<RotationToday>('GET', '/today');
export const fetchVehicles = () => request<{ items: FleetCar[] }>('GET', '/vehicles');
export const fetchRecords = () => request<{ items: RotationRecord[] }>('GET', '/records');
export const deployRules = (rules: RotationRules) => request('PUT', '/rules', rules);
export const generateReport = () => request('POST', '/report/generate', {});
export const confirmItem = (id: string) => request('POST', `/items/${id}/confirm`, {});
export const skipItem = (id: string) => request('POST', `/items/${id}/skip`, {});
export const setVehicleHold = (code: string, hold: HoldState) => request('PUT', `/vehicles/${code}/hold`, { hold });

function compileZhPattern(zhTemplate: string): { regex: RegExp; names: string[] } {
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
  return { regex: new RegExp(src), names };
}

const ROTATION_TERM_KEY_BY_ZH = new Map<string, string>(
  Object.entries(zhOperations.vehicleRotation.backendTerms).map(([key, zh]) => [zh, key]),
);

const ROTATION_PATTERNS = Object.entries(zhOperations.vehicleRotation.backendPatterns).map(
  ([key, zhTemplate]) => ({ key, ...compileZhPattern(zhTemplate) }),
);

const ZH_COMMA = String.fromCharCode(0x3001);
const RECURSIVE_PARAM_NAMES = new Set(['blocking', 'failure', 'detail', 'place', 'actor']);

export function translateRotationActor(
  actor: string | null | undefined,
  t: TFunction,
  language: string,
): string {
  const raw = String(actor ?? '').trim();
  if (!raw) return '';
  if (!language.startsWith('en')) return raw;
  if (raw === zhOperations.vehicleRotation.systemActor) return t('vehicleRotation.systemActor');
  if (raw === zhOperations.vehicleRotation.autoActor) return t('vehicleRotation.autoActor');
  return raw;
}

export function translateRotationBackendText(
  raw: string | null | undefined,
  t: TFunction,
  language: string,
): string {
  const text = String(raw ?? '').trim();
  if (!text) return '';
  if (!language.startsWith('en')) return text;
  const termKey = ROTATION_TERM_KEY_BY_ZH.get(text);
  if (termKey) return t(`vehicleRotation.backendTerms.${termKey}`);
  for (const pat of ROTATION_PATTERNS) {
    const match = pat.regex.exec(text);
    if (!match) continue;
    const params: Record<string, string> = {};
    pat.names.forEach((name, idx) => {
      const val = match[idx + 1] ?? '';
      if (name === 'notes' || name === 'failed' || name === 'items') {
        params[name] = val
          .split(ZH_COMMA)
          .map((piece) => translateRotationBackendText(piece, t, language))
          .join(t('common.listSeparator'));
      } else if (RECURSIVE_PARAM_NAMES.has(name)) {
        params[name] = name === 'actor' ? translateRotationActor(val, t, language) : translateRotationBackendText(val, t, language);
      } else {
        params[name] = val;
      }
    });
    return t(`vehicleRotation.backendPatterns.${pat.key}`, params);
  }
  return translateRouteLabel(text, t, language);
}
