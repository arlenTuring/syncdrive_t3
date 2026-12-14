import { downloadCsv, getJson, postJson, putJson } from '../event-log-shared/api';

export type EventItem = {
  id: string;
  eventId: string;
  sourceType: 'VEHICLE' | 'FACILITY' | 'SYSTEM';
  sourceId: string | null;
  sourceName: string | null;
  origin: 'REPORTED' | 'CENTER';
  vehicleCode: string | null;
  eventCode: string;
  eventLabel: string;
  severity: 'INFO' | 'WARNING' | 'CRITICAL';
  occurredAt: number;
  occurredAtValid: boolean | null;
  receivedAt: number | null;
  summary: string;
  acknowledged: boolean;
  acknowledgedAt: number | null;
  acknowledgedByName: string | null;
  acknowledgementNote: string | null;
};

export type EventDetail = EventItem & {
  /** 事件之後這台車有沒有再正常跑完訂單（BUG-068） */
  recoveryStatus?: 'RECOVERED' | 'NOT_RECOVERED' | 'NOT_APPLICABLE';
  recoveredAt?: number | null;
  location: unknown;
  params: unknown;
  detail: string | null;
  acknowledgementNote: string | null;
  /** 事件類型管理設定的建議處置 SOP；沒設定為 null */
  sop: { text: string | null; url: string | null } | null;
  trail: Array<{ id: string; action: string; operatorName: string | null; sourceIp: string | null; result: string; failureReason: string | null; note: string | null; at: number }>;
  alreadyAcknowledged?: boolean;
};

export type EventList = { items: EventItem[]; total: number; page: number; pageSize: number; snapshot: string; range: { from: number; to: number } | null; timeZone: string };

export type LiveSort = 'occurred_at' | 'severity' | 'status';

export type LiveQuery = {
  page: number;
  keyword?: string;
  vehicleCode?: string;
  eventCode?: string;
  sortBy: LiveSort;
  direction: 'asc' | 'desc';
};

export type LiveEvents = {
  items: EventItem[];
  total: number;
  page: number;
  pageSize: number;
  pendingTotal: number;
  confirmedTotal: number;
  serverTime: number;
  timeZone: string;
};

export type EventType = {
  code: string;
  name: string;
  severity: 'INFO' | 'WARNING' | 'CRITICAL';
  sopText: string | null;
  sopUrl: string | null;
};

export type EventOptions = {
  vehicles: Array<{ vehicleCode: string; displayName: string; active: boolean }>;
  eventCodes: Array<{ value: string; label: string }>;
  severities: Array<{ value: string; label: string }>;
  sourceTypes: Array<{ value: string; label: string }>;
  timeZone: string;
  pageSize: number;
  exportLimit: number;
};

export type EventQuery = {
  from?: number;
  to?: number;
  eventRecordId?: string;
  vehicleCode?: string;
  eventCode?: string;
  severity?: string;
  sourceType?: string;
  sortBy: string;
  direction: 'asc' | 'desc';
};

export type Playback = {
  event: { id: string; eventCode: string; eventLabel: string; occurredAt: number; occurredAtValid: boolean | null; vehicleCode: string | null };
  window: { from: number; to: number; beforeMs: number; afterMs: number };
  vehicle: { id: string; vehicleCode: string; displayName: string; active: boolean } | null;
  trajectoryAvailable: boolean;
  timeZone: string;
  permissions: { trajectory: boolean; video: boolean };
};

export const fetchEventOptions = (signal?: AbortSignal) => getJson<EventOptions>('/events/options', undefined, signal);
export const fetchEvents = (query: EventQuery & { page: number; snapshot?: string }, signal?: AbortSignal) => getJson<EventList>('/events', query, signal);
export const fetchLiveEvents = (params: LiveQuery, signal?: AbortSignal) => getJson<LiveEvents>('/events/live', params, signal);
export const fetchEvent = (id: string, signal?: AbortSignal) => getJson<EventDetail>(`/events/${encodeURIComponent(id)}`, undefined, signal);
export const acknowledgeEvent = (id: string, note: string) => postJson<EventDetail>(`/events/${encodeURIComponent(id)}/acknowledgement`, { note });
export const fetchPlayback = (id: string, signal?: AbortSignal) => getJson<Playback>(`/events/${encodeURIComponent(id)}/playback`, undefined, signal);
export const exportEvents = (query: EventQuery) => downloadCsv('/events/export', query);
export const fetchEventTypes = (signal?: AbortSignal) => getJson<{ items: EventType[] }>('/event-types', undefined, signal);
export const saveEventTypes = (items: EventType[]) => putJson<{ items: EventType[] }>('/event-types', { items });
