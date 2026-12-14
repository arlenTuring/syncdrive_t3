import { ArrowDownUp, History, Pencil, Plus, RefreshCw, Search, Trash2 } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../access-control/AuthContext';
import { subscribeDatasourceInvalidation } from '../dashboard/utils/datasourceInvalidationBus';
import { Toast } from '../media-groups/dialogs';
import { clampPage } from '../media-groups/selection';
import { Pagination } from '../media-groups/widgets';
import { listSchedules, MEDIA_SCHEDULE_TAG, SCHEDULES_PAGE_SIZE, type MediaSchedule, type ScheduleList, type SortKey } from './api';
import { DeleteScheduleDialog, ScheduleResultsDialog } from './dialogs';
import { formatInZone, formatScheduleSummary, modeLabel } from './draft';
import { ScheduleEditorDialog } from './ScheduleEditorDialog';
import { useCoalescedQuery } from '../../lib/useCoalescedQuery';
import { Button, IconButton, cn, fieldClass } from '../../components/ui';

type Notice = { text: string; tone: 'success' | 'error'; id: number };

/**
 * 媒體管理模組 → 媒體排程設定（預約播放、定時播放）。
 * 排序依原始欄位或下一次時點（後端），同值依 ID 穩定排序；長摘要截斷，點一下展開完整內容。
 */
export function MediaSchedulesPage() {
  const { t } = useTranslation();
  const auth = useAuth();
  const [draft, setDraft] = useState('');
  const [keyword, setKeyword] = useState('');
  const [page, setPage] = useState(1);
  const [sort, setSort] = useState<{ by: SortKey; direction: 'asc' | 'desc' }>({ by: 'created_at', direction: 'desc' });
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set());
  const [editing, setEditing] = useState<{ id?: string } | null>(null);
  const [deleting, setDeleting] = useState<MediaSchedule | null>(null);
  const [viewing, setViewing] = useState<MediaSchedule | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const notify = useCallback((text: string, tone: Notice['tone'] = 'success') => setNotice({ text, tone, id: Date.now() }), []);
  const queryKey = `${keyword}|${page}|${sort.by}|${sort.direction}|${auth.user?.id ?? ''}`;
  const loadSchedules = useCallback((signal: AbortSignal) => listSchedules({ keyword, page, sortBy: sort.by, direction: sort.direction }, signal), [keyword, page, sort]);
  const query = useCoalescedQuery<ScheduleList>({ enabled: true, queryKey, load: loadSchedules });
  const data = query.data;
  const reload = query.refresh;
  const backgroundReload = query.backgroundRefresh;
  useEffect(() => {
    if (!data) return;
    const fixed = clampPage(page, data.total, SCHEDULES_PAGE_SIZE);
    // 刪除最後一頁資料後，以後端回傳的總數修正頁碼。
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (fixed !== page) setPage(fixed);
  }, [data, page]);

  // 到期處理、其他使用者修改、媒體被改：沿用既有失效通知重新取得
  useEffect(() => {
    const onLocal = () => reload();
    window.addEventListener('media-library:changed', onLocal);
    const unsubscribe = subscribeDatasourceInvalidation((payload) => {
      if (payload.tags.includes(MEDIA_SCHEDULE_TAG) || payload.tags.includes('table:media_library_items')) backgroundReload();
    });
    return () => {
      window.removeEventListener('media-library:changed', onLocal);
      unsubscribe();
    };
  }, [reload, backgroundReload]);
  useEffect(() => {
    if (!notice) return undefined;
    const timer = window.setTimeout(() => setNotice(null), 2600);
    return () => window.clearTimeout(timer);
  }, [notice]);

  const search = () => {
    setPage(1);
    setKeyword(draft.trim());
  };
  const sortBy = (by: SortKey) => {
    setPage(1);
    setSort((current) => ({ by, direction: current.by === by && current.direction === 'asc' ? 'desc' : 'asc' }));
  };
  const toggle = (id: string) =>
    setExpanded((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const header = (label: string, by: SortKey) => (
    <Button
      hierarchy="subordinate"
      variant="text"
      onPress={() => sortBy(by)}
      aria-label={sort.by === by ? t('mediaSchedules.sortByCurrent', { label, direction: sort.direction === 'asc' ? t('mediaSchedules.sortAsc') : t('mediaSchedules.sortDesc') }) : t('mediaSchedules.sortBy', { label })}
      trailingIcon={<ArrowDownUp className={sort.by === by ? 'text-text-theme' : 'text-text-disabled'} />}
    >
      {label}
    </Button>
  );

  return (
    <div className="flex h-full min-h-0 flex-col text-text-primary">
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-text-quaternary" />
          <input
            value={draft}
            maxLength={120}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={(event) => event.key === 'Enter' && search()}
            placeholder={t('mediaGroups.keywordPlaceholder')}
            aria-label={t('mediaSchedules.searchAria')}
            className={cn(fieldClass({ fullWidth: false }), 'w-64 pl-10')}
          />
        </div>
        <IconButton label={t('mediaGroups.searchLabel')} hierarchy="subordinate" variant="tonal" icon={<Search />} onPress={search} />
        <Button
          hierarchy="subordinate"
          variant="outlined"
          leadingIcon={<RefreshCw />}
          onPress={() => {
            setDraft('');
            setKeyword('');
            setPage(1);
            setSort({ by: 'created_at', direction: 'desc' });
          }}
        >
          {t('mediaGroups.reset')}
        </Button>
        {auth.can('media.schedule.create') ? (
          <Button className="ml-auto" leadingIcon={<Plus />} onPress={() => setEditing({})}>
            {t('mediaSchedules.createSchedule')}
          </Button>
        ) : null}
      </div>

      <div className="mt-6 min-h-0 flex-1 overflow-auto">
        <table className="t3-table w-full table-fixed text-left">
          <thead className="text-text-tertiary">
            <tr className="border-b border-border-quaternary">
              <th className="w-[22%] px-4 py-4 font-normal">{header(t('mediaSchedules.columns.name'), 'name')}</th>
              <th className="px-4 py-4 font-normal">{header(t('mediaSchedules.columns.playTime'), 'next_run_at')}</th>
              <th className="w-32 px-4 py-4 font-normal">{header(t('mediaSchedules.columns.mode'), 'mode')}</th>
              <th className="w-[20%] px-4 py-4 font-normal">{header(t('mediaSchedules.columns.target'), 'target')}</th>
              <th className="w-36 px-4 py-4 font-normal">
                <span className="sr-only">{t('mediaSchedules.columns.actions')}</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {data?.items.map((schedule) => {
              const open = expanded.has(schedule.id);
              const targets = schedule.target_scope === 'all'
                ? t('mediaSchedules.allVehicles')
                : schedule.vehicles.map((v) => (v.active === false ? t('mediaSchedules.vehicleRemovedSuffix', { name: v.display_name }) : v.display_name)).join(t('common.listSeparator'));
              const summaryText = formatScheduleSummary(schedule);
              return (
                <tr key={schedule.id} className="border-b border-border-quaternary align-top">
                  <td className="px-4 py-4">
                    <div className="truncate" title={schedule.name}>{schedule.name}</div>
                    <div className="text-body-xs text-text-quaternary">{t('mediaSchedules.mediaCount', { count: schedule.item_count })}</div>
                  </td>
                  <td className="px-4 py-4">
                    <button type="button" onClick={() => toggle(schedule.id)} aria-expanded={open} aria-label={open ? t('mediaSchedules.collapsePlayTimeAria', { name: schedule.name }) : t('mediaSchedules.expandPlayTimeAria', { name: schedule.name })} className={`block w-full text-left ${open ? 'break-words whitespace-normal' : 'truncate'}`} title={summaryText}>
                      {summaryText}
                    </button>
                    <div className="mt-1 text-body-xs text-text-quaternary">
                      {schedule.status === 'completed' ? t('mediaSchedules.completedNoMore') : schedule.next_run_at ? t('mediaSchedules.nextRun', { time: formatInZone(schedule.next_run_at, schedule.time_zone) }) : '—'}
                      <span className="ml-2">{schedule.time_zone}</span>
                    </div>
                  </td>
                  <td className="px-4 py-4">{modeLabel(schedule.mode)}</td>
                  <td className="px-4 py-4">
                    <button type="button" onClick={() => toggle(schedule.id)} className={`block w-full text-left ${open ? 'break-words whitespace-normal' : 'truncate'}`} title={targets} aria-label={open ? t('mediaSchedules.collapseTargetAria', { targets }) : t('mediaSchedules.expandTargetAria', { targets })}>
                      {targets}
                    </button>
                  </td>
                  <td className="px-4 py-4">
                    <div className="flex justify-end gap-1">
                      <IconButton label={t('mediaSchedules.resultsActionAria', { name: schedule.name })} hierarchy="subordinate" variant="standard" icon={<History />} onPress={() => setViewing(schedule)} />
                      {auth.can('media.schedule.edit') ? <IconButton label={t('mediaSchedules.editActionAria', { name: schedule.name })} hierarchy="subordinate" variant="standard" icon={<Pencil />} onPress={() => setEditing({ id: schedule.id })} /> : null}
                      {auth.can('media.schedule.delete') ? <IconButton label={t('mediaSchedules.deleteActionAria', { name: schedule.name })} hierarchy="danger" variant="standard" icon={<Trash2 />} onPress={() => setDeleting(schedule)} /> : null}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {query.backgroundError ? <State text={t('mediaGroups.backgroundError', { error: query.backgroundError })} retry={reload} compact /> : null}
        {query.initialLoading ? <State text={t('mediaGroups.loading')} /> : query.initialError ? <State text={t('mediaGroups.loadFailed', { error: query.initialError })} retry={reload} /> : data && !data.items.length ? <State text={keyword ? t('mediaSchedules.noMatch') : t('mediaSchedules.empty')} /> : null}
      </div>
      {data && data.total > SCHEDULES_PAGE_SIZE ? <Pagination page={page} total={data.total} pageSize={SCHEDULES_PAGE_SIZE} onChange={setPage} /> : null}

      {editing ? (
        <ScheduleEditorDialog
          scheduleId={editing.id}
          onClose={() => setEditing(null)}
          onSaved={(_, created) => {
            setEditing(null);
            notify(created ? t('mediaSchedules.createdNotice') : t('mediaSchedules.savedNotice'));
            reload();
          }}
        />
      ) : null}
      {deleting ? (
        <DeleteScheduleDialog
          schedule={deleting}
          onClose={() => setDeleting(null)}
          onDeleted={() => {
            setDeleting(null);
            notify(t('mediaSchedules.deletedNotice'));
            reload();
          }}
        />
      ) : null}
      {viewing ? <ScheduleResultsDialog schedule={viewing} onClose={() => setViewing(null)} /> : null}
      {notice ? <Toast key={notice.id} text={notice.text} tone={notice.tone} /> : null}
    </div>
  );
}

function State({ text, retry, compact = false }: { text: string; retry?: () => void; compact?: boolean }) {
  const { t } = useTranslation();
  return (
    <div className={`${compact ? 'py-2 text-status-warning' : 'py-16 text-text-quaternary'} text-center`}>
      {text}
      {retry ? (
        <Button variant="text" className="ml-3" onPress={retry}>
          {t('mediaGroups.retry')}
        </Button>
      ) : null}
    </div>
  );
}
