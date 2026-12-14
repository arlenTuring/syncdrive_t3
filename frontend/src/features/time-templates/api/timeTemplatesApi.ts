import i18n from '../../../i18n';
import { getDataSourceById } from '../../dashboard/store/useDataSourceStore';
import { resolveBrowserApiBaseUrl } from '../../../lib/browserApiBase';
import type { TimeTemplateListItem } from '../types';

export function resolveTimeTemplatesBackendUrl(): string {
  return resolveBrowserApiBaseUrl(getDataSourceById('default-internal')?.backendUrl);
}

export type TimeTemplateListQuery = {
  keyword?: string;
  page?: number;
  page_size?: number;
};

export type TimeTemplateListResponse = {
  items: TimeTemplateListItem[];
  total: number;
  page: number;
  page_size: number;
};

function buildQuery(params: Record<string, string | number | undefined>): string {
  const qs = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === '') continue;
    qs.set(key, String(value));
  }
  return qs.toString();
}

export async function fetchTimeTemplateList(
  query: TimeTemplateListQuery,
  backendUrl = resolveTimeTemplatesBackendUrl(),
): Promise<TimeTemplateListResponse> {
  const qs = buildQuery({
    keyword: query.keyword,
    page: query.page ?? 1,
    page_size: query.page_size ?? 20,
  });
  const res = await fetch(`${backendUrl}/syncdrive-api/time-template/list?${qs}`);
  if (!res.ok) {
    throw new Error(i18n.t('wizardsExt.timeTemplates.loadListFailed', { status: res.status }));
  }
  return res.json() as Promise<TimeTemplateListResponse>;
}

export type TimeTemplateDetail = {
  template_id: string;
  name: string;
  usage_status: string;
  body: Record<string, unknown>;
  created_at: string;
  updated_at: string;
  /** 版本比對用；儲存時帶回 expected_revision（BUG-075） */
  revision?: string;
};

export async function fetchTimeTemplateDetail(
  templateId: string,
  backendUrl = resolveTimeTemplatesBackendUrl(),
): Promise<TimeTemplateDetail> {
  const res = await fetch(
    `${backendUrl}/syncdrive-api/time-template/detail/${encodeURIComponent(templateId)}`,
  );
  if (!res.ok) {
    throw new Error(i18n.t('wizardsExt.timeTemplates.loadDetailFailed', { status: res.status }));
  }
  return res.json() as Promise<TimeTemplateDetail>;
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

export async function createTimeTemplateDraft(
  payload: { name: string; body: Record<string, unknown> },
  backendUrl = resolveTimeTemplatesBackendUrl(),
): Promise<TimeTemplateListItem> {
  const res = await fetch(`${backendUrl}/syncdrive-api/time-template/draft`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    throw new Error(await readApiError(res, i18n.t('wizardsExt.timeTemplates.saveDraftFailed')));
  }
  return res.json() as Promise<TimeTemplateListItem>;
}

export async function updateTimeTemplateDraft(
  templateId: string,
  payload: { name: string; body: Record<string, unknown>; expected_revision?: string },
  backendUrl = resolveTimeTemplatesBackendUrl(),
): Promise<TimeTemplateListItem> {
  const res = await fetch(
    `${backendUrl}/syncdrive-api/time-template/detail/${encodeURIComponent(templateId)}`,
    {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    },
  );
  if (!res.ok) {
    throw new Error(await readApiError(res, i18n.t('wizardsExt.timeTemplates.updateFailed')));
  }
  return res.json() as Promise<TimeTemplateListItem>;
}

export async function deleteTimeTemplate(
  templateId: string,
  backendUrl = resolveTimeTemplatesBackendUrl(),
): Promise<void> {
  const res = await fetch(
    `${backendUrl}/syncdrive-api/time-template/detail/${encodeURIComponent(templateId)}`,
    { method: 'DELETE' },
  );
  if (!res.ok) {
    throw new Error(await readApiError(res, i18n.t('wizardsExt.timeTemplates.deleteFailed')));
  }
}

export async function duplicateTimeTemplateDraft(
  templateId: string,
  backendUrl = resolveTimeTemplatesBackendUrl(),
): Promise<TimeTemplateListItem> {
  const res = await fetch(
    `${backendUrl}/syncdrive-api/time-template/detail/${encodeURIComponent(templateId)}/duplicate`,
    { method: 'POST' },
  );
  if (!res.ok) {
    throw new Error(await readApiError(res, i18n.t('wizardsExt.timeTemplates.duplicateFailed')));
  }
  return res.json() as Promise<TimeTemplateListItem>;
}

export async function exportTimeTemplates(
  ids: string[],
  backendUrl = resolveTimeTemplatesBackendUrl(),
): Promise<unknown[]> {
  const res = await fetch(`${backendUrl}/syncdrive-api/time-template/export`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ids }),
  });
  if (!res.ok) {
    throw new Error(i18n.t('wizardsExt.timeTemplates.exportFailed', { status: res.status }));
  }
  return res.json() as Promise<unknown[]>;
}

export function downloadTimeTemplatesJson(data: unknown[], filename = 'time-templates.json'): void {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}
