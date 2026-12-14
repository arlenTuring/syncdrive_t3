import i18n from '../../i18n';
import { resolveBrowserApiBaseUrl } from '../../lib/browserApiBase';
import { ensureMediaVideoLocales, type MediaType } from '../media-content/api';

ensureMediaVideoLocales();

/** 媒體分組清單 API（後端 syncdrive-api/media-groups）。CSRF 由 AuthContext 的全域 fetch 帶上 */
export type GroupMember = {
  id: string;
  name: string | null;
  media_type: MediaType | null;
  description: string;
  text_excerpt: string | null;
  original_name: string | null;
  available: boolean;
  unavailable_reason: string | null;
  unavailable_label: string | null;
  missing: boolean;
};

export type MediaGroup = {
  id: string;
  name: string;
  version: number;
  updated_at: string;
  member_count: number;
  members: GroupMember[];
  playable: boolean;
  unavailable_reason: 'empty' | 'missing_member' | 'member_unavailable' | null;
  unavailable_label: string | null;
};

export type GroupList = { items: MediaGroup[]; total: number; page: number; page_size: number };

export type Candidate = Omit<GroupMember, 'missing'> & { in_group: boolean };
export type CandidateList = {
  group: { id: string; version: number; member_count: number };
  items: Candidate[];
  total: number;
  page: number;
  page_size: number;
  limits: { member_max: number; add_max: number };
};

export type GroupDeleteImpact = {
  id: string;
  name: string;
  version: number;
  member_count: number;
  references: Array<{ kind: string; kind_label: string; id: string; name: string }>;
  allowed: boolean;
};

/** 後端回應的錯誤：帶狀態碼，畫面依 409（版本衝突）、403（權限）顯示不同提示 */
export class ApiError extends Error {
  readonly status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

const base = () => `${resolveBrowserApiBaseUrl()}/syncdrive-api/media-groups`;
export const GROUP_NAME_MAX = 60;
export const GROUPS_PAGE_SIZE = 10;
export const CANDIDATES_PAGE_SIZE = 6;

async function json<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, {
    ...init,
    headers: { Accept: 'application/json', ...(init?.body ? { 'Content-Type': 'application/json' } : {}), ...init?.headers },
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) {
    const message = Array.isArray(body.message) ? body.message.join(i18n.t('common.listSeparator')) : body.message;
    throw new ApiError(response.status === 403 ? i18n.t('mediaGroups.forbidden') : message || `HTTP ${response.status}`, response.status);
  }
  return body as T;
}

export function formatMemberUnavailable(item: { unavailable_reason?: string | null; unavailable_label?: string | null }): string {
  const reason = item.unavailable_reason;
  if (reason === 'missing_type' || reason === 'empty_text' || reason === 'missing_file' || reason === 'file_not_ready' || reason === 'missing') {
    return i18n.t(`mediaGroups.unavailableReason.${reason}`);
  }
  switch (item.unavailable_label) {
    case '未設定檔案類型': return i18n.t('mediaGroups.unavailableReason.missing_type');
    case '文字內容為空': return i18n.t('mediaGroups.unavailableReason.empty_text');
    case '缺少檔案': return i18n.t('mediaGroups.unavailableReason.missing_file');
    case '檔案處理未完成或失敗': return i18n.t('mediaGroups.unavailableReason.file_not_ready');
    case '媒體已不存在': return i18n.t('mediaGroups.unavailableReason.missing');
    default: return item.unavailable_label ?? '';
  }
}

export function formatGroupUnavailable(group: Pick<MediaGroup, 'unavailable_reason' | 'unavailable_label' | 'members'>): string {
  if (group.unavailable_reason === 'empty') return i18n.t('mediaGroups.unavailableReason.empty');
  if (group.unavailable_reason === 'missing_member') {
    const count = group.members.filter((m) => m.missing).length || 1;
    return i18n.t('mediaGroups.unavailableReason.missing_member', { count });
  }
  if (group.unavailable_reason === 'member_unavailable') {
    const count = group.members.filter((m) => !m.missing && !m.available).length || 1;
    return i18n.t('mediaGroups.unavailableReason.member_unavailable', { count });
  }
  if (group.unavailable_label === '空分組') return i18n.t('mediaGroups.unavailableReason.empty');
  if (group.unavailable_label === '成員無法播放') return i18n.t('mediaGroups.unavailableReason.member_unavailable_generic');
  return group.unavailable_label ?? '';
}

export function formatReferenceKind(ref: { kind: string; kind_label: string }): string {
  if (ref.kind === 'schedule') return i18n.t('mediaGroups.referenceKind.schedule');
  return ref.kind_label;
}

/** 其他頁面（媒體內容、班表選項）一起刷新 */
function notifyChanged() {
  window.dispatchEvent(new Event('media-library:changed'));
}

export function listGroups(query: { keyword: string; page: number; direction: 'asc' | 'desc' }, signal?: AbortSignal) {
  const params = new URLSearchParams({ keyword: query.keyword, page: String(query.page), page_size: String(GROUPS_PAGE_SIZE), sort_direction: query.direction });
  return json<GroupList>(`${base()}?${params}`, { signal });
}

export function getGroup(id: string) {
  return json<MediaGroup>(`${base()}/${encodeURIComponent(id)}`);
}

export function listCandidates(query: { groupId: string; keyword: string; page: number }, signal?: AbortSignal) {
  const params = new URLSearchParams({ group_id: query.groupId, keyword: query.keyword, page: String(query.page), page_size: String(CANDIDATES_PAGE_SIZE) });
  return json<CandidateList>(`${base()}/candidates?${params}`, { signal });
}

export async function createGroup(name: string) {
  const result = await json<MediaGroup>(base(), { method: 'POST', body: JSON.stringify({ name }) });
  notifyChanged();
  return result;
}

export async function renameGroup(id: string, name: string, version: number) {
  const result = await json<MediaGroup>(`${base()}/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify({ name, expected_version: version }) });
  notifyChanged();
  return result;
}

export async function addMembers(id: string, mediaIds: string[], version: number) {
  const result = await json<MediaGroup>(`${base()}/${encodeURIComponent(id)}/members`, { method: 'POST', body: JSON.stringify({ media_ids: mediaIds, expected_version: version }) });
  notifyChanged();
  return result;
}

export async function reorderMembers(id: string, mediaIds: string[], version: number) {
  const result = await json<MediaGroup>(`${base()}/${encodeURIComponent(id)}/members/order`, { method: 'PUT', body: JSON.stringify({ media_ids: mediaIds, expected_version: version }) });
  notifyChanged();
  return result;
}

export async function removeMember(id: string, mediaId: string, version: number) {
  const result = await json<MediaGroup>(`${base()}/${encodeURIComponent(id)}/members/${encodeURIComponent(mediaId)}?expected_version=${version}`, { method: 'DELETE' });
  notifyChanged();
  return result;
}

export function getGroupDeleteImpact(id: string) {
  return json<GroupDeleteImpact>(`${base()}/${encodeURIComponent(id)}/delete-impact`);
}

export async function deleteGroup(id: string, version: number) {
  const result = await json<{ deleted: boolean }>(`${base()}/${encodeURIComponent(id)}?expected_version=${version}`, { method: 'DELETE' });
  notifyChanged();
  return result;
}
