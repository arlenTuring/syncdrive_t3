import type { TFunction } from 'i18next';
import '../../i18n';
import { zhOperations } from '../../i18n/locales/sections/operations.zh';

export type ShiftTab = 'mainline' | 'maintenance';

export type ExecutionStatusKey =
  | 'pending'
  | 'running'
  | 'delayed'
  | 'fault_pending'
  | 'faulted'
  | 'cancelled'
  | 'completed';

export type ShiftRecordListItem = {
  order_id: string;
  trip_code: string;
  vehicle_code: string;
  line_kind: string | null;
  order_status: string;
  execution_status: ExecutionStatusKey;
  execution_status_label: string;
  route_label: string;
  depart_time: string | null;
  end_time: string | null;
  delay_minutes: number;
  planned_start: string | null;
  planned_end?: string | null;
  completed_at: string | null;
  payload: Record<string, unknown> | null;
};

export const EXECUTION_STATUS_VALUES: ReadonlyArray<ExecutionStatusKey | 'all'> = [
  'all',
  'pending',
  'running',
  'delayed',
  'fault_pending',
  'faulted',
  'cancelled',
  'completed',
];

const ROUTE_KIND_KEYS = new Set(Object.keys(zhOperations.scheduledOrders.routeKindCodes));
const ROUTE_TERM_ENTRIES = (
  Object.entries(zhOperations.shiftRecordsExt.routeTerms) as Array<
    [keyof typeof zhOperations.shiftRecordsExt.routeTerms, string]
  >
).sort((a, b) => b[1].length - a[1].length);

function translateRoutePartEn(part: string, t: TFunction): string {
  const trimmed = part.trim();
  if (!trimmed) return part;
  for (const [key, zhWord] of ROUTE_TERM_ENTRIES) {
    if (trimmed === zhWord) return t(`shiftRecordsExt.routeTerms.${key}`).trim();
    if (trimmed.startsWith(`${zhWord} `)) {
      const rest = trimmed.slice(zhWord.length + 1).trim();
      return `${t(`shiftRecordsExt.routeTerms.${key}`).trim()} ${rest}`;
    }
  }
  let next = trimmed;
  for (const [key, zhWord] of ROUTE_TERM_ENTRIES) {
    if (next.includes(zhWord)) {
      next = next.split(zhWord).join(t(`shiftRecordsExt.routeTerms.${key}`));
    }
  }
  return next.replace(/\s{2,}/g, ' ').trim();
}

export function translateRouteLabel(raw: string | null | undefined, t: TFunction, language: string): string {
  const text = String(raw ?? '').trim();
  if (!text) return '';
  if (ROUTE_KIND_KEYS.has(text)) {
    return t(`scheduledOrders.routeKindCodes.${text}`);
  }
  if (!language.startsWith('en')) return text;
  return text
    .split(' · ')
    .map((segment) => {
      if (segment.includes(' → ')) {
        return segment
          .split(' → ')
          .map((stop) => translateRoutePartEn(stop, t))
          .join(' → ');
      }
      if (segment.includes('→')) {
        return segment
          .split('→')
          .map((stop) => translateRoutePartEn(stop, t))
          .join('→');
      }
      if (segment.includes('>')) {
        return segment
          .split('>')
          .map((stop) => translateRoutePartEn(stop, t))
          .join('>');
      }
      return translateRoutePartEn(segment, t);
    })
    .join(' · ');
}

export function translateExecutionStatusLabel(
  key: ExecutionStatusKey,
  rawLabel: string | null | undefined,
  t: TFunction,
): string {
  const trimmed = String(rawLabel ?? '').trim();
  const terms = zhOperations.scheduledOrders.backendTerms;
  if (trimmed === terms.reassigned) return t('shiftRecords.executionStatus.rotated');
  if (trimmed === terms.expiredClosed) return t('shiftRecords.executionStatus.expired');
  if (trimmed === terms.cancelled) return t('shiftRecords.executionStatus.cancelled');
  if (trimmed === zhOperations.shiftRecordsExt.detail.faultPendingBackend) {
    return t('shiftRecords.executionStatus.fault_pending');
  }
  return t(`shiftRecords.executionStatus.${key}`);
}

/**
 * 畫面上顯示的執行狀態。中心端取消後車端照協議回報 FAULTED 結案的單是「已中止」，
 * 不是車輛故障；後端已回 cancelled，舊回應（faulted＋cancel_requested_at）也照樣顯示成已中止。
 */
export type ExecutionDisplayKey = ExecutionStatusKey;

export function executionDisplayKey(row: {
  execution_status: ExecutionStatusKey;
  payload?: Record<string, unknown> | null;
}): ExecutionDisplayKey {
  return row.execution_status === 'faulted' && row.payload?.cancel_requested_at ? 'cancelled' : row.execution_status;
}

/**
 * 狀態欄文字用的 key：中心端收掉的單依原因分開，名稱要短（表格塞得下）。
 * 輪替換車取消＝已改派、車端沒開始過期＝逾時結案、其他＝已取消。
 */
export function executionLabelKey(row: {
  execution_status: ExecutionStatusKey;
  payload?: Record<string, unknown> | null;
}): ExecutionDisplayKey | 'rotated' | 'expired' {
  const key = executionDisplayKey(row);
  if (key !== 'cancelled') return key;
  if (row.payload?.closed_reason === 'expired_unstarted') return 'expired';
  if (row.payload?.cancel_source === 'rotation') return 'rotated';
  return 'cancelled';
}

export type StatusTagStyle = {
  container: string;
  dot: string;
};

export const EXECUTION_TAG_STYLE: Record<ExecutionDisplayKey, StatusTagStyle> = {
  pending: {
    container: 'bg-[rgba(153,161,175,0.2)]',
    dot: 'bg-[#99A1AF]',
  },
  running: {
    container: 'bg-status-success-light',
    dot: 'bg-status-success',
  },
  delayed: {
    container: 'bg-status-warning-light',
    dot: 'bg-status-warning',
  },
  faulted: {
    container: 'bg-status-error-light',
    dot: 'bg-status-error',
  },
  completed: {
    container: 'bg-[rgba(153,161,175,0.2)]',
    dot: 'bg-[#99A1AF]',
  },
  fault_pending: {
    container: 'bg-status-error-light',
    dot: 'bg-status-error',
  },
  cancelled: {
    container: 'bg-[rgba(153,161,175,0.2)]',
    dot: 'bg-[#99A1AF]',
  },
};

export function dateInputToPlannedStartMs(dateStr: string, endOfDay = false): string | undefined {
  if (!dateStr) return undefined;
  const d = new Date(`${dateStr}T${endOfDay ? '23:59:59.999' : '00:00:00.000'}`);
  const ms = d.getTime();
  if (!Number.isFinite(ms)) return undefined;
  return String(ms);
}
