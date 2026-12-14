import { ChevronDown, ChevronUp, ChevronsUpDown, Pencil, Plus, RotateCw, Save, Search, Trash2 } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../access-control/AuthContext';
import { subscribeDatasourceInvalidation } from '../dashboard/utils/datasourceInvalidationBus';
import { SiteMultiSelect } from '../../components/SiteMultiSelect';
import { Toast } from '../media-groups/dialogs';
import { translateVideoBackendText, videoApi, type SourceOption, type SourceSort, type StorageStatus, type VideoSourceItem } from './api';
import { SourceDialog } from './SourceDialog';
import { onlineBadge, recordingBadge } from './status';
import { StorageDialog } from './StorageDialog';
import { useCoalescedQuery } from '../../lib/useCoalescedQuery';
import { Badge, Button, Dialog, IconButton, Pagination, cn, type BadgeTone } from '../../components/ui';

const PAGE_SIZE = 20;
const ONLINE_TONE: Record<ReturnType<typeof onlineBadge>['tone'], BadgeTone> = { green: 'success', red: 'error', amber: 'warning', sky: 'info', zinc: 'neutral' };
/** 篩選用的來源名稱、新增對話框用的既有標籤；任一個失敗不影響另一個 */
const loadOptions = () => Promise.all([videoApi.sourceOptions().catch(() => null), videoApi.sourceTags().catch(() => null)]);
const sameIds = (a: string[], b: string[]) => a.length === b.length && a.every((id) => b.includes(id));

type SortKey = 'name' | 'status';

/** 可排序的表頭：未排序時上下箭頭、排序中顯示方向（設計稿 2026-11-20） */
function SortHeader({ label, active, desc, onSort }: { label: string; active: boolean; desc: boolean; onSort: () => void }) {
  const Icon = !active ? ChevronsUpDown : desc ? ChevronDown : ChevronUp;
  return (
    <button type="button" onClick={onSort} className="flex w-full items-center justify-between gap-2 text-left hover:text-text-primary">
      {label}
      <Icon className={cn('size-4 shrink-0', active ? 'text-text-theme' : 'text-text-tertiary')} aria-hidden />
    </button>
  );
}

/**
 * 影像來源管理（設計稿 2026-11-20）：上方選擇影像來源＋搜尋／重置、右上錄影儲存狀態與新增來源；
 * 清單欄位為影像名稱、來源標籤、載具/位置、啟用狀態、連線狀態、操作（編輯、刪除），名稱與連線狀態可排序（伺服器排序，跨分頁正確）。
 *
 * - 清單不播放影片、不建立任何播放 session、不載入縮圖；歷史錄影由獨立「歷史影像紀錄」頁查詢。
 * - 「啟用」是使用者指令、「上線」是實際探測結果，分開顯示；錄影狀態放在連線狀態的滑鼠提示。啟停在編輯對話框裡切換。
 * - 來源連線逐筆設定；攝影機允許網段是部署設定，不在此頁修改。
 */
export function VideoResourcesPage() {
  const { t } = useTranslation();
  const auth = useAuth();
  const canConfigure = auth.can('events.video.configure');
  const canManageRecording = auth.can('events.video.recording-manage');
  const canList = canConfigure || canManageRecording;

  const [draftIds, setDraftIds] = useState<string[]>([]);
  const [appliedIds, setAppliedIds] = useState<string[]>([]);
  const [sort, setSort] = useState<{ key: SortKey; desc: boolean }>({ key: 'name', desc: false });
  const [page, setPage] = useState(1);
  const [sourceOptions, setSourceOptions] = useState<SourceOption[]>([]);
  const [tagOptions, setTagOptions] = useState<Array<{ tag: string; count: number }>>([]);
  const [highlight, setHighlight] = useState<string | null>(null);
  const [dialog, setDialog] = useState<{ source: VideoSourceItem | null } | null>(null);
  const [deleting, setDeleting] = useState<{ source: VideoSourceItem; impact: { tabs: number; tiles: number; stopsRecording: boolean } } | null>(null);
  const [storageOpen, setStorageOpen] = useState(false);
  const [storage, setStorage] = useState<StorageStatus | null>(null);
  const [notice, setNotice] = useState<{ text: string; tone: 'success' | 'error'; id: number } | null>(null);
  const notify = useCallback((text: string, tone: 'success' | 'error') => setNotice((n) => ({ text, tone, id: (n?.id ?? 0) + 1 })), [setNotice]);

  // reload 不是資料身分；帳號切換時也不能沿用前一位使用者的列。
  const sortParam: SourceSort = sort.desc ? `${sort.key}_desc` : sort.key;
  const queryKey = JSON.stringify({ ids: [...appliedIds].sort(), sort: sortParam, page, accountId: auth.user?.id ?? '', canList });
  const loadSources = useCallback(
    (signal: AbortSignal) => videoApi.sources({ ids: appliedIds, sort: sortParam, page, pageSize: PAGE_SIZE }, signal),
    [appliedIds, sortParam, page],
  );
  const sourceQuery = useCoalescedQuery({ enabled: canList, queryKey, load: loadSources });
  const items = sourceQuery.data?.items ?? [];
  const total = sourceQuery.data?.total ?? 0;
  const refresh = sourceQuery.refresh;
  const backgroundRefresh = sourceQuery.backgroundRefresh;
  const setSourceData = sourceQuery.setData;
  const setItems = useCallback((update: VideoSourceItem[] | ((current: VideoSourceItem[]) => VideoSourceItem[])) => {
    setSourceData((current) => ({
      ...current,
      items: typeof update === 'function' ? update(current.items) : update,
    }));
  }, [setSourceData]);
  const setTotal = useCallback((update: number | ((current: number) => number)) => {
    setSourceData((current) => ({
      ...current,
      total: typeof update === 'function' ? update(current.total) : update,
    }));
  }, [setSourceData]);

  // 選項：篩選用的來源名稱、對話框用的既有標籤；來源被刪掉時把它從選擇裡拿掉
  const applyOptions = useCallback(([opts, tags]: Awaited<ReturnType<typeof loadOptions>>) => {
    if (opts) {
      const valid = new Set(opts.items.map((o) => o.id));
      const keep = (current: string[]) => (current.every((id) => valid.has(id)) ? current : current.filter((id) => valid.has(id)));
      setSourceOptions(opts.items);
      setDraftIds(keep);
      setAppliedIds(keep);
    }
    if (tags) setTagOptions(tags);
  }, [setSourceOptions, setDraftIds, setAppliedIds, setTagOptions]);
  const refreshOptions = useCallback(() => loadOptions().then(applyOptions), [applyOptions]);
  useEffect(() => {
    if (canList) void loadOptions().then(applyOptions);
    if (canList) void videoApi.storageStatus().then(setStorage, () => undefined);
  }, [applyOptions, canList]);
  // 狀態變化（worker 探測、其他人修改）：有界地重新取得目前這一頁，不建立任何播放
  useEffect(() => {
    if (!canList) return undefined;
    return subscribeDatasourceInvalidation((payload) => {
      if (payload.tags.includes('table:video_sources')) {
        backgroundRefresh();
        void refreshOptions();
      }
    });
  }, [canList, backgroundRefresh, refreshOptions]);
  useEffect(() => {
    if (!canList) return undefined;
    const timer = window.setInterval(backgroundRefresh, 30_000);
    return () => window.clearInterval(timer);
  }, [canList, backgroundRefresh]);
  useEffect(() => {
    if (!notice) return undefined;
    const timer = window.setTimeout(() => setNotice(null), 3600);
    return () => window.clearTimeout(timer);
  }, [notice]);

  const replaceItem = (next: VideoSourceItem) => setItems((list) => list.map((s) => (s.id === next.id ? next : s)));

  const search = () => {
    setAppliedIds(draftIds);
    setPage(1);
  };
  const reset = () => {
    setDraftIds([]);
    setAppliedIds([]);
    setPage(1);
  };
  const toggleSort = (key: SortKey) => {
    setSort((current) => (current.key === key ? { key, desc: !current.desc } : { key, desc: false }));
    setPage(1);
  };

  const askDelete = async (s: VideoSourceItem) => {
    if (!auth.require('events.video.configure')) return;
    try {
      const impact = await videoApi.deleteImpact(s.id);
      setDeleting({ source: s, impact });
    } catch (reason) {
      notify((reason as Error).message, 'error');
    }
  };

  const openStorage = async () => {
    try {
      setStorage(await videoApi.storageStatus());
      setStorageOpen(true);
    } catch (reason) {
      notify((reason as Error).message, 'error');
    }
  };

  const tagSuggestions = useMemo(() => tagOptions.map((t) => t.tag), [tagOptions]);
  const filterOptions = useMemo(() => sourceOptions.map((o) => ({ value: o.id, label: o.name })), [sourceOptions]);
  const draftNames = draftIds.map((id) => sourceOptions.find((o) => o.id === id)?.name ?? id);
  const filtered = appliedIds.length > 0;
  const th = 'px-5 py-4 font-normal';

  return (
    <div className="flex h-full min-h-0 flex-col gap-5 p-4 text-text-primary">
      <div className="flex flex-wrap items-center gap-3">
        <SiteMultiSelect
          ariaLabel={t('video.resources.selectSourceLabel')}
          allLabel={t('video.resources.selectSourceLabel')}
          values={draftIds}
          options={filterOptions}
          onChange={setDraftIds}
          hideAllOption
          maxSelections={200}
          filterPlaceholder={t('video.resources.searchSourcesPlaceholder')}
          emptyLabel={t('video.resources.noVideoSources')}
          triggerLabel={draftNames.length ? draftNames.join(t('common.listSeparator')) : undefined}
          className="w-[15.5rem]"
        />
        <IconButton label={t('video.resources.searchLabel')} icon={<Search />} disabled={sameIds(draftIds, appliedIds)} onPress={search} />
        <Button variant="outlined" leadingIcon={<RotateCw />} disabled={!draftIds.length && !appliedIds.length} onPress={reset}>{t('video.resources.reset')}</Button>
        <div className="ml-auto flex flex-wrap items-center gap-3">
          <Button hierarchy={storage?.paused ? 'danger' : 'superior'} variant="outlined" leadingIcon={<Save />} onPress={() => void openStorage()}>
            {storage?.paused ? t('video.resources.recordingPausedBtn', { reason: translateVideoBackendText(storage.paused.reason) }) : t('video.resources.recordingStorageStatusBtn')}
          </Button>
          <Button leadingIcon={<Plus />} onPress={() => auth.require('events.video.configure') && setDialog({ source: null })}>
            {t('video.resources.addSourceBtn')}
          </Button>
        </div>
      </div>
      {!canList ? (
        <div className="flex flex-1 items-center justify-center text-body-s text-text-tertiary">{t('video.forbidden')}</div>
      ) : (
        <>
          {sourceQuery.refreshing ? <div role="status" className="text-body-xs text-text-theme">{t('video.resources.backgroundRefreshing')}</div> : null}
          {sourceQuery.backgroundError ? (
            <div role="alert" className="rounded-lg border border-status-warning-light bg-status-warning-light px-3 py-2 text-body-xs text-status-warning">
              {t('video.resources.backgroundRefreshFailed', { error: sourceQuery.backgroundError })}
              <Button variant="text" className="ml-2" onPress={refresh}>{t('video.resources.retry')}</Button>
            </div>
          ) : null}
          <div className="flex min-h-0 flex-1 flex-col overflow-auto">
            <table className="t3-table w-full min-w-[56rem] table-fixed text-left text-body-m">
              <colgroup>
                <col className="w-[18%]" />
                <col className="w-[18%]" />
                <col className="w-[18%]" />
                <col className="w-[18%]" />
                <col className="w-[18%]" />
                <col className="w-[10%]" />
              </colgroup>
              <thead className="sticky top-0 z-10 bg-surface-sub-background text-text-tertiary">
                <tr className="border-b border-border-quaternary">
                  <th className={th} aria-sort={sort.key === 'name' ? (sort.desc ? 'descending' : 'ascending') : undefined}><SortHeader label={t('video.resources.columns.name')} active={sort.key === 'name'} desc={sort.desc} onSort={() => toggleSort('name')} /></th>
                  <th className={th}>{t('video.resources.columns.tags')}</th>
                  <th className={th}>{t('video.resources.columns.vehicleLocation')}</th>
                  <th className={th}>{t('video.resources.columns.enabled')}</th>
                  <th className={th} aria-sort={sort.key === 'status' ? (sort.desc ? 'descending' : 'ascending') : undefined}><SortHeader label={t('video.resources.columns.connection')} active={sort.key === 'status'} desc={sort.desc} onSort={() => toggleSort('status')} /></th>
                  <th className={th}>{t('video.resources.columns.actions')}</th>
                </tr>
              </thead>
              <tbody>
                {items.map((s) => {
                  const online = onlineBadge(s);
                  const rec = recordingBadge(s);
                  const listSep = t('common.listSeparator');
                  const statusTip = [s.actualStatus.reason ? translateVideoBackendText(s.actualStatus.reason) : '', t('video.resources.recordingTipPrefix', { status: rec.text }), s.connection?.maskedUrl].filter(Boolean).join('\n');
                  return (
                    <tr key={s.id} className={cn('border-b border-border-quaternary', highlight === s.id && 'bg-surface-theme-light')}>
                      <td className="px-5 py-3"><span className="block truncate" title={s.name}>{s.name}</span></td>
                      <td className="px-5 py-3"><span className="block truncate" title={s.tags.join(listSep)}>{s.tags.length ? s.tags.join(listSep) : <span className="text-text-disabled">—</span>}</span></td>
                      <td className="px-5 py-3"><span className="block truncate">{[s.vehicleCode, s.location].filter(Boolean).join('・') || <span className="text-text-disabled">—</span>}</span></td>
                      <td className="px-5 py-3"><Badge size="md" tone={s.enabled ? 'theme' : 'neutral'}>{s.enabled ? t('video.resources.enabledBadge') : t('video.resources.disabledBadge')}</Badge></td>
                      <td className="px-5 py-3"><span title={statusTip}><Badge size="md" tone={ONLINE_TONE[online.tone]}>{online.text}</Badge></span></td>
                      <td className="px-5 py-2">
                        <div className="flex items-center gap-1">
                          <IconButton size="small" hierarchy="subordinate" variant="standard" label={t('video.resources.editSourceAria', { name: s.name })} icon={<Pencil />} onPress={() => auth.require('events.video.configure') && setDialog({ source: s })} />
                          <IconButton size="small" hierarchy="subordinate" variant="standard" label={t('video.resources.deleteSourceAria', { name: s.name })} icon={<Trash2 />} onPress={() => void askDelete(s)} />
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {sourceQuery.initialError ? (
              <div role="alert" className="py-14 text-center text-body-s text-status-error-emphasis">
                {sourceQuery.initialError}
                <Button variant="text" className="ml-3" onPress={refresh}>{t('video.resources.retry')}</Button>
              </div>
            ) : !items.length && sourceQuery.initialLoading ? (
              <div className="py-14 text-center text-body-s text-text-quaternary">{t('video.resources.loading')}</div>
            ) : !items.length ? (
              <div className="flex flex-1 flex-col items-center justify-center gap-2 py-14 text-center text-text-secondary">
                <p className="text-headline-4">( ¯ㄴ¯ )ง</p>
                <p className="text-body-m">{filtered ? t('video.resources.noMatchingSources') : t('video.resources.emptySources')}</p>
              </div>
            ) : null}
          </div>
          {total > PAGE_SIZE ? <Pagination page={page} total={total} pageSize={PAGE_SIZE} onChange={setPage} className="justify-center" /> : null}
        </>
      )}

      {dialog ? (
        <SourceDialog
          source={dialog.source}
          tagSuggestions={tagSuggestions}
          onClose={() => setDialog(null)}
          onSaved={(saved) => {
            const isNew = !dialog.source;
            setDialog(null);
            if (isNew) {
              setItems((list) => [saved, ...list.filter((x) => x.id !== saved.id)]);
              setTotal((prev) => prev + 1);
              setHighlight(saved.id);
            } else replaceItem(saved);
            void refreshOptions();
            notify(
              isNew
                ? (saved.recordingEnabled ? t('video.resources.addedSourceRecordingNotice', { name: saved.name }) : t('video.resources.addedSourceNotice', { name: saved.name }))
                : t('video.resources.savedSourceNotice', { name: saved.name }),
              'success',
            );
          }}
        />
      ) : null}
      {deleting ? (
        <Dialog
          title={t('video.resources.deleteSourceTitle')}
          onClose={() => setDeleting(null)}
          footer={
            <>
              <Button hierarchy="subordinate" variant="standard" onPress={() => setDeleting(null)}>{t('video.resources.cancel')}</Button>
              <Button
                hierarchy="danger"
                onPress={() => {
                  const d = deleting;
                  setDeleting(null);
                  void videoApi.deleteSource(d.source.id, d.source.version).then(
                    () => { notify(t('video.resources.deletedSourceNotice', { name: d.source.name }), 'success'); refresh(); void refreshOptions(); },
                    (reason: Error) => notify(reason.message, 'error'),
                  );
                }}
              >
                {t('video.resources.delete')}
              </Button>
            </>
          }
        >
          <div className="space-y-2 text-body-s text-text-secondary">
            <p>{t('video.resources.deleteSourceConfirm', { name: deleting.source.name })}</p>
            <ul className="list-disc space-y-1 pl-5 text-text-tertiary">
              <li>{deleting.impact.tabs ? t('video.resources.deleteImpactTabsUsed', { tabs: deleting.impact.tabs, tiles: deleting.impact.tiles }) : t('video.resources.deleteImpactNoTabs')}</li>
              <li>{deleting.impact.stopsRecording ? t('video.resources.deleteImpactStopsRecording') : t('video.resources.deleteImpactNotRecording')}</li>
              <li>{t('video.resources.deleteImpactHistoryKept')}</li>
            </ul>
          </div>
        </Dialog>
      ) : null}
      {storageOpen && storage ? (
        <StorageDialog status={storage} timeZone="Asia/Taipei" onClose={() => setStorageOpen(false)} onChanged={(next) => { setStorage(next); notify(t('video.resources.savedRecordingSettingsNotice'), 'success'); }} />
      ) : null}
      {notice ? <Toast key={notice.id} text={notice.text} tone={notice.tone} /> : null}
    </div>
  );
}
