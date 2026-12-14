import i18n from '../../../i18n';
import { getDataSourceById } from '../../dashboard/store/useDataSourceStore';
import { resolveBrowserApiBaseUrl } from '../../../lib/browserApiBase';
import type { MaintenanceTaskListItem, UsageStatusKey } from '../types';

export function resolveMaintenanceTasksBackendUrl(): string {
  return resolveBrowserApiBaseUrl(getDataSourceById('default-internal')?.backendUrl);
}

export type MaintenanceTaskListQuery = {
  keyword?: string;
  usage_status?: UsageStatusKey | 'all';
  page?: number;
  page_size?: number;
};

export type MaintenanceTaskListResponse = {
  items: MaintenanceTaskListItem[];
  total: number;
  page: number;
  page_size: number;
};

export type MaintenanceTaskDetail = {
  task_id: string;
  name: string;
  usage_status: UsageStatusKey;
  body: Record<string, unknown>;
  created_at: string;
  updated_at: string;
  /** 版本比對用；儲存時帶回 expected_revision（BUG-075） */
  revision?: string;
};

function buildQuery(params: Record<string, string | number | undefined>): string {
  const qs = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === '') continue;
    qs.set(key, String(value));
  }
  return qs.toString();
}

async function readApiError(res: Response, fallback: string): Promise<string> {
  const text = await res.text().catch(() => '');
  if (!text) return `${fallback} (${res.status})`;
  try {
    const json = JSON.parse(text) as { message?: string | string[] };
    if (Array.isArray(json.message)) return json.message.join(i18n.t('common.listSeparator'));
    if (typeof json.message === 'string') return json.message;
  } catch {
    // not json
  }
  return text;
}

export async function fetchMaintenanceTaskList(
  query: MaintenanceTaskListQuery,
  backendUrl = resolveMaintenanceTasksBackendUrl(),
): Promise<MaintenanceTaskListResponse> {
  const qs = buildQuery({
    keyword: query.keyword,
    usage_status: query.usage_status ?? 'all',
    page: query.page ?? 1,
    page_size: query.page_size ?? 20,
  });
  const res = await fetch(`${backendUrl}/syncdrive-api/maintenance-task/list?${qs}`);
  if (!res.ok) {
    throw new Error(i18n.t('wizardsExt.maintenanceTasks.loadListFailed', { status: res.status }));
  }
  return res.json() as Promise<MaintenanceTaskListResponse>;
}

export async function fetchMaintenanceTaskDetail(
  taskId: string,
  backendUrl = resolveMaintenanceTasksBackendUrl(),
): Promise<MaintenanceTaskDetail> {
  const res = await fetch(
    `${backendUrl}/syncdrive-api/maintenance-task/detail/${encodeURIComponent(taskId)}`,
  );
  if (!res.ok) {
    throw new Error(i18n.t('wizardsExt.maintenanceTasks.loadDetailFailed', { status: res.status }));
  }
  return res.json() as Promise<MaintenanceTaskDetail>;
}

export async function createMaintenanceTaskDraft(
  payload: { name: string; body: Record<string, unknown> },
  backendUrl = resolveMaintenanceTasksBackendUrl(),
): Promise<MaintenanceTaskListItem> {
  const res = await fetch(`${backendUrl}/syncdrive-api/maintenance-task/draft`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    throw new Error(await readApiError(res, i18n.t('wizardsExt.maintenanceTasks.saveDraftFailed')));
  }
  return res.json() as Promise<MaintenanceTaskListItem>;
}

export async function updateMaintenanceTaskDraft(
  taskId: string,
  payload: { name: string; body: Record<string, unknown>; expected_revision?: string },
  backendUrl = resolveMaintenanceTasksBackendUrl(),
): Promise<MaintenanceTaskListItem> {
  const res = await fetch(
    `${backendUrl}/syncdrive-api/maintenance-task/detail/${encodeURIComponent(taskId)}`,
    {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    },
  );
  if (!res.ok) {
    throw new Error(await readApiError(res, i18n.t('wizardsExt.maintenanceTasks.updateDraftFailed')));
  }
  return res.json() as Promise<MaintenanceTaskListItem>;
}

export async function deleteMaintenanceTask(
  taskId: string,
  backendUrl = resolveMaintenanceTasksBackendUrl(),
): Promise<void> {
  const res = await fetch(
    `${backendUrl}/syncdrive-api/maintenance-task/detail/${encodeURIComponent(taskId)}`,
    { method: 'DELETE' },
  );
  if (!res.ok) {
    throw new Error(await readApiError(res, i18n.t('wizardsExt.maintenanceTasks.deleteFailed')));
  }
}

export async function checkMaintenanceTaskNameUnique(
  name: string,
  excludeTaskId?: string,
  backendUrl = resolveMaintenanceTasksBackendUrl(),
): Promise<boolean> {
  const qs = buildQuery({ name, exclude_id: excludeTaskId });
  const res = await fetch(`${backendUrl}/syncdrive-api/maintenance-task/check-name?${qs}`);
  if (!res.ok) {
    throw new Error(i18n.t('wizardsExt.maintenanceTasks.checkNameFailed', { status: res.status }));
  }
  const payload = (await res.json()) as { unique?: boolean };
  return Boolean(payload.unique);
}
