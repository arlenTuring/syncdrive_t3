import { SiteSelect } from '../../../components/SiteSelect';
import {
  Copy,
  Loader2,
  MoreHorizontal,
  Pencil,
  Plus,
  Search,
  Trash2,
  Wrench } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { BackToHomeButton } from '../../../components/BackToHomeButton';
import { StatusTag } from '../../../components/StatusTag';
import {
  checkMaintenanceTaskNameUnique,
  createMaintenanceTaskDraft,
  deleteMaintenanceTask,
  fetchMaintenanceTaskDetail,
  fetchMaintenanceTaskList,
} from '../api/maintenanceTasksApi';
import {
  USAGE_STATUS_OPTIONS,
  USAGE_TAG_TONE,
  type MaintenanceTaskListItem,
  type UsageStatusKey,
} from '../types';
import { MAINTENANCE_TASK_UNTITLED_NAME } from '../types/create';
import { systemAlert, systemConfirm } from '../../../lib/systemDialog';
import { useAuth } from '../../access-control/AuthContext';
import { Button, IconButton, Pagination, Header, fieldClass, cn } from '../../../components/ui';

type MaintenanceTaskListPageProps = {
  onBackToHome?: () => void;
  /** 嵌在模組外框裡時不顯示頁內標題（外框頂欄已有） */
  embedded?: boolean;
  onCreateClick?: () => void;
  onEditClick?: (taskId: string) => void;
  /** 開啟整備任務第七步「任務檢視」 */
  onPreviewClick?: (taskId: string) => void;
};

const PAGE_SIZE = 20;

export function MaintenanceTaskListPage({
  embedded = false,
  onBackToHome,
  onCreateClick,
  onEditClick,
  onPreviewClick,
}: MaintenanceTaskListPageProps) {
  const { t } = useTranslation();
  // 沒有權限的動作不顯示（BUG-083：檢視人員看得到建立、編輯、刪除，按下才回權限不足）
  const { can } = useAuth();
  const canCreate = can('schedule.maintenance.create');
  const canEdit = can('schedule.maintenance.edit');
  const canDuplicate = can('schedule.maintenance.duplicate');
  const canDelete = can('schedule.maintenance.delete');
  const [keywordDraft, setKeywordDraft] = useState('');
  const [keyword, setKeyword] = useState('');
  const [usageStatus, setUsageStatus] = useState<UsageStatusKey | 'all'>('all');
  const [page, setPage] = useState(1);
  const [items, setItems] = useState<MaintenanceTaskListItem[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [duplicatingId, setDuplicatingId] = useState<string | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  const canSearch = keywordDraft.trim().length > 0;

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetchMaintenanceTaskList({
        keyword,
        usage_status: usageStatus,
        page,
        page_size: PAGE_SIZE,
      });
      setItems(res.items);
      setTotal(res.total);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setItems([]);
      setTotal(0);
    } finally {
      setLoading(false);
    }
  }, [keyword, usageStatus, page]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (!openMenuId) return;
    const onDocClick = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setOpenMenuId(null);
      }
    };
    // Esc 也要能關掉選單（BUG-023）
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpenMenuId(null);
    };
    document.addEventListener('mousedown', onDocClick);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      document.removeEventListener('keydown', onKey);
    };
  }, [openMenuId]);


  const applySearch = () => {
    setPage(1);
    setKeyword(keywordDraft.trim());
  };

  /**
   * 找一個還沒被用掉的複製名稱。
   *
   * 名稱在後端是唯一的（`check-name`），連按兩次複製就會撞名。先試
   * 「原名（複製）」，被佔走就往後接編號——不預先假設只會複製一次。
   * 查不動（後端掛了）就直接回傳當前候選，讓後續的建立請求去回報真正的錯誤，
   * 不要在這裡自己吞掉。
   */
  const resolveDuplicateName = async (baseName: string): Promise<string> => {
    // 全系統同一套複製命名：「原名（複製）」，撞名就「原名（複製 2）」…（BUG-022）
    const first = `${baseName}${t('maintenanceTasks.copyNameSuffix')}`;
    for (let attempt = 0; attempt < 50; attempt += 1) {
      const candidate = attempt === 0 ? first : `${baseName}${t('maintenanceTasks.copyNameSuffixN', { n: attempt + 1 })}`;
      try {
        if (await checkMaintenanceTaskNameUnique(candidate)) return candidate;
      } catch {
        return candidate;
      }
    }
    return `${first}${Date.now()}`;
  };

  const handleDuplicate = async (row: MaintenanceTaskListItem) => {
    setDuplicatingId(row.task_id);
    setOpenMenuId(null);
    try {
      // 複製的是完整內容，不是只有名字——設施、觸發條件、各步驟參數都要跟著走
      const detail = await fetchMaintenanceTaskDetail(row.task_id);
      const name = await resolveDuplicateName(row.name);
      await createMaintenanceTaskDraft({ name, body: detail.body ?? {} });
      // 複製出來的是新的一份規劃，不繼承原本的使用狀態
      setPage(1);
      await load();
    } catch (e) {
      void systemAlert(e instanceof Error ? e.message : String(e));
    } finally {
      setDuplicatingId(null);
    }
  };

  const handleDelete = async (row: MaintenanceTaskListItem) => {
    if (row.usage_status === 'in_use') return;
    const confirmed = (await systemConfirm(t('common.confirmDelete', { name: row.name }), { tone: 'danger' }));
    if (!confirmed) return;

    setDeletingId(row.task_id);
    setOpenMenuId(null);
    try {
      await deleteMaintenanceTask(row.task_id);
      await load();
    } catch (e) {
      void systemAlert(e instanceof Error ? e.message : String(e));
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col text-text-primary">
      {!embedded ? (
        <header className="px-6 py-4">
          {/* Header 規格 Sub Header：圖示 24、text-primary，標題 18/24/500，間距 8 */}
          <div className="flex items-center gap-2">
            {onBackToHome && <BackToHomeButton onClick={onBackToHome} />}
            <Header type="subheader" as="h1" icon={<Wrench />} title={t('maintenanceTasks.title')} />
          </div>
        </header>
      ) : null}

      <div className="flex flex-wrap items-center gap-3 px-6 py-4">
        <div className="relative w-60 shrink-0">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-text-quaternary" />
          <input
            type="search"
            placeholder={t('common.keywordPlaceholder')}
            value={keywordDraft}
            onChange={(e) => setKeywordDraft(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && canSearch && applySearch()}
            className={cn(fieldClass({ size: 'md', fullWidth: true }), 'pl-9 pr-3')}
          />
        </div>
        <SiteSelect
          value={usageStatus}
          onChange={(e) => {
            setUsageStatus(e.target.value as UsageStatusKey | 'all');
            setPage(1);
          }}
          size="md"
        >
          {USAGE_STATUS_OPTIONS.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.value === 'all'
                ? t('common.selectUsageStatus')
                : t(`common.usageStatus.${opt.value}`)}
            </option>
          ))}
        </SiteSelect>
        <IconButton hierarchy="subordinate" variant="tonal" onPress={applySearch} disabled={!canSearch} title={t('common.search')} label={t('common.search')} icon={<Search />} />
        {canCreate ? <Button className="ml-auto w-fit shrink-0" onPress={() => onCreateClick?.()} leadingIcon={<Plus />}>{t('maintenanceTasks.create')}</Button> : null}
      </div>

      <div className="min-h-0 flex-1 overflow-auto px-6 py-2">
        {error && (
          <div className="mb-3 rounded-lg border border-border-danger-light bg-status-error-light px-4 py-3 text-body-s text-status-error-emphasis">
            {error}
          </div>
        )}
        <table className="t3-table w-full min-w-[960px] border-collapse text-body-s">
          <thead>
            <tr className="border-b border-border-quaternary text-left text-text-quaternary">
              <th className="py-3 pr-4 font-medium">{t('maintenanceTasks.columns.name')}</th>
              <th className="py-3 pr-4 font-medium">{t('maintenanceTasks.columns.preview')}</th>
              <th className="py-3 pr-4 font-medium">{t('maintenanceTasks.columns.usageStatus')}</th>
              <th className="py-3 pr-4 font-medium">{t('maintenanceTasks.columns.createdAt')}</th>
              <th className="py-3 pr-4 font-medium">{t('maintenanceTasks.columns.updatedAt')}</th>
              <th className="w-10 py-3" />
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td colSpan={6} className="py-16 text-center text-text-quaternary">
                  <Loader2 className="mx-auto mb-2 size-6 animate-spin" />
                  {t('common.loading')}
                </td>
              </tr>
            ) : items.length === 0 ? (
              <tr>
                <td colSpan={6} className="py-16 text-center text-text-quaternary">
                  {error ? t('common.listUnavailable') : t('maintenanceTasks.empty')}
                </td>
              </tr>
            ) : (
              items.map((row) => (
                <tr
                  key={row.task_id}
                  className="border-b border-border-quaternary hover:bg-surface-primary"
                >
                  <td className="py-3 pr-4 font-medium text-text-primary">
                    {row.name === MAINTENANCE_TASK_UNTITLED_NAME
                      ? t('wizardsExt.maintenanceTasks.untitledName')
                      : row.name}
                  </td>
                  <td className="py-3 pr-4">
                    <Button variant="text" onPress={() => onPreviewClick?.(row.task_id)}>{t('maintenanceTasks.preview')}</Button>
                  </td>
                  <td className="py-3 pr-4">
                    <StatusTag
                      label={t(`common.usageStatus.${row.usage_status}`)}
                      tone={USAGE_TAG_TONE[row.usage_status]}
                    />
                  </td>
                  <td className="py-3 pr-4 font-mono text-text-tertiary">{row.created_at}</td>
                  <td className="py-3 pr-4 font-mono text-text-tertiary">{row.updated_at}</td>
                  <td className="relative py-3">
                    {canEdit || canDuplicate || canDelete ? <IconButton size="small" hierarchy="subordinate" variant="standard" onPress={() =>
            setOpenMenuId((prev) => (prev === row.task_id ? null : row.task_id))
           } title={t('common.moreActions')} label={t('common.moreActions')} icon={<MoreHorizontal />} /> : null}
                    {openMenuId === row.task_id && (
                      <div
                        ref={menuRef}
                        className="absolute right-0 top-full z-20 mt-1 min-w-[120px] overflow-hidden rounded-lg border border-border-quaternary bg-surface-primary py-1 shadow-xl"
                      >
                        {canEdit ? <Button hierarchy="subordinate" variant="standard" className="w-full" leadingIcon={<Pencil />} onPress={() => {
                            setOpenMenuId(null);
                            onEditClick?.(row.task_id);
                          }}>{t('common.edit')}</Button> : null}
                        {canDuplicate ? <Button hierarchy="subordinate" variant="standard" className="w-full" onPress={() => void handleDuplicate(row)} disabled={duplicatingId === row.task_id} title={t('maintenanceTasks.copyAsDraftTitle', { name: row.name })}>{duplicatingId === row.task_id ? (
                            <Loader2 className="size-4 animate-spin text-text-tertiary" />
                          ) : (
                            <Copy className="size-4 text-text-tertiary" />
                          )}
                          {t('common.duplicate')}</Button> : null}
                        {canDelete ? <button
                          type="button"
                          onClick={() => void handleDelete(row)}
                          disabled={row.usage_status === 'in_use' || deletingId === row.task_id}
                          className={`flex w-full items-center gap-2 px-3 py-2 text-left text-body-s ${
                            row.usage_status === 'in_use'
                              ? 'cursor-not-allowed text-text-disabled'
                              : 'text-status-error-emphasis hover:bg-link-standard-hover hover:text-status-error-emphasis'
                          }`}
                          title={
                            row.usage_status === 'in_use'
                              ? t('maintenanceTasks.cannotDeleteInUse')
                              : undefined
                          }
                        >
                          {deletingId === row.task_id ? (
                            <Loader2 className="size-4 animate-spin text-text-tertiary" />
                          ) : (
                            <Trash2 className="size-4 text-status-error-emphasis" />
                          )}
                          {t('common.delete')}
                        </button> : null}
                      </div>
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <footer className="flex items-center justify-center px-6 py-4">
        <Pagination page={page} total={total} pageSize={PAGE_SIZE} onChange={setPage} />
      </footer>
    </div>
  );
}
