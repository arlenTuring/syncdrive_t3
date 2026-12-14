import type { TFunction } from 'i18next';
import type { StatusTagStyle } from '../../components/StatusTag';

export type DispatchPriorityKey = 'emergency' | 'maintenance' | 'general';

export type DispatchStatusKey =
  | 'running'
  | 'pending'
  | 'pending_approval'
  | 'completed'
  | 'rejected'
  | 'withdrawn';

export type DispatchStationStop = {
  id: string;
  stationId: string;
  name: string;
  taskLabels: string[];
};

export type DispatchCreateInput = {
  dispatch_id?: string;
  dispatch_code: string;
  priority: DispatchPriorityKey;
  location: string;
  vehicle_code: string;
  exec_time: string;
  trip_minutes: number;
  stations: DispatchStationStop[];
};

export type DispatchListItem = {
  dispatch_id: string;
  dispatch_code: string;
  priority: DispatchPriorityKey;
  priority_label: string;
  location: string;
  vehicle_code: string;
  status: DispatchStatusKey;
  status_label: string;
  created_at: string;
  exec_time?: string;
  trip_minutes?: number;
  stations?: DispatchStationStop[];
};

export const DISPATCH_PRIORITIES: readonly DispatchPriorityKey[] = [
  'emergency',
  'maintenance',
  'general',
];

export const DISPATCH_STATUSES: readonly DispatchStatusKey[] = [
  'running',
  'pending',
  'pending_approval',
  'completed',
  'rejected',
  'withdrawn',
];

export function getPriorityOptions(t: TFunction): Array<{ value: DispatchPriorityKey | 'all'; label: string }> {
  return [
    { value: 'all', label: t('dispatchScheduling.selectPriority') },
    ...DISPATCH_PRIORITIES.map((key) => ({ value: key, label: t(`dispatchScheduling.priority.${key}`) })),
  ];
}

export function getStatusOptions(t: TFunction): Array<{ value: DispatchStatusKey | 'all'; label: string }> {
  return [
    { value: 'all', label: t('dispatchScheduling.selectStatus') },
    ...DISPATCH_STATUSES.map((key) => ({ value: key, label: t(`dispatchScheduling.status.${key}`) })),
  ];
}

export const DISPATCH_STATUS_TAG_STYLE: Record<DispatchStatusKey, StatusTagStyle> = {
  running: {
    container: 'bg-link-tonal',
    dot: 'bg-link-theme-filled',
  },
  pending: {
    container: 'bg-status-inactive-light',
    dot: 'bg-status-inactive',
  },
  pending_approval: {
    container: 'bg-status-warning-light',
    dot: 'bg-status-warning',
  },
  completed: {
    container: 'bg-status-success-light',
    dot: 'bg-status-success',
  },
  rejected: {
    container: 'bg-status-error-light',
    dot: 'bg-status-error',
  },
  withdrawn: {
    container: 'bg-status-inactive-light',
    dot: 'bg-status-inactive',
  },
};

export const PRIORITY_SORT_ORDER: Record<DispatchPriorityKey, number> = {
  emergency: 0,
  maintenance: 1,
  general: 2,
};

export const STATUS_SORT_ORDER: Record<DispatchStatusKey, number> = {
  running: 0,
  pending: 1,
  pending_approval: 2,
  completed: 3,
  rejected: 4,
  withdrawn: 5,
};

/** 可撤銷：待核准、待執行 */
export function isDispatchRevocable(status: DispatchStatusKey): boolean {
  return status === 'pending_approval' || status === 'pending';
}
