import { ChevronDown, ChevronUp, ChevronsUpDown, RefreshCw, Search, SlidersHorizontal } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import '../../components/ensureAuthLogsI18n';
import { SiteSelect } from '../../components/SiteSelect';
import { useAuth } from '../access-control/AuthContext';
import { Toast } from '../media-groups/dialogs';
import { Pagination } from '../media-groups/widgets';
import { formatDateTime } from '../event-log-shared/time';
import { fetchEventOptions, fetchLiveEvents, type EventItem, type EventOptions, type LiveEvents, type LiveQuery, type LiveSort } from './api';
import { EventDetailDialog } from './EventDetailDialog';
import { EventReplayDialog } from './EventReplayDialog';
import { EventTypesDialog } from './EventTypesDialog';
import { ReportStatusBadge, SeverityBadge } from './eventBadges';
import { ReportFlow } from './ReportDialogs';
import { Button, IconButton, fieldClass } from '../../components/ui';
import { translateEventError, translateEventSummary, translateEventTypeName, translateSourceName } from './translateEventDisplay';

/** 第一次點欄位時的排序方向：時間新到舊、最嚴重在上、尚未回報在上 */
const FIRST_DIRECTION: Record<LiveSort, 'asc' | 'desc'> = { occurred_at: 'desc', severity: 'desc', status: 'asc' };
const DEFAULT_QUERY: LiveQuery = { page: 1, sortBy: 'occurred_at', direction: 'desc' };

const control = fieldClass({ size: 'md' });

type Props = { refreshSignal: number; onChanged: () => void };

/**
 * 即時事件清單（依設計稿）：尚未回報與已回報同一張表，預設發生時間新到舊，頁碼分頁。
 * 有新事件或別人回報時只重查目前這一頁，不跳頁、不清掉篩選。
 */
export function LiveEventsPage({ refreshSignal, onChanged }: Props) {
  const { t, i18n } = useTranslation();
  const auth = useAuth();
  const [query, setQuery] = useState<LiveQuery>(DEFAULT_QUERY);
  const [keyword, setKeyword] = useState('');
  const [vehicle, setVehicle] = useState('');
  const [eventCode, setEventCode] = useState('');
  const [options, setOptions] = useState<EventOptions | null>(null);
  const [data, setData] = useState<LiveEvents | null>(null);
  const [error, setError] = useState('');
  const [detailId, setDetailId] = useState<string | null>(null);
  const [replayId, setReplayId] = useState<string | null>(null);
  const [reporting, setReporting] = useState<EventItem | null>(null);
  const [typesOpen, setTypesOpen] = useState(false);
  const [typesVersion, setTypesVersion] = useState(0);
  const [notice, setNotice] = useState<{ text: string; tone: 'success' | 'error'; id: number } | null>(null);
  const requestSeq = useRef(0);
  const tz = data?.timeZone ?? options?.timeZone ?? 'Asia/Taipei';

  useEffect(() => {
    const controller = new AbortController();
    void fetchEventOptions(controller.signal).then(setOptions).catch(() => undefined);
    return () => controller.abort();
  }, [typesVersion]);

  const load = useCallback(async () => {
    const seq = ++requestSeq.current;
    try {
      const page = await fetchLiveEvents(query);
      if (seq !== requestSeq.current) return;
      const last = Math.max(1, Math.ceil(page.total / page.pageSize));
      if (query.page > last) {
        setQuery((value) => ({ ...value, page: last }));
        return;
      }
      setData(page);
      setError('');
    } catch (reason) {
      if (seq === requestSeq.current) setError((reason as Error).message);
    }
  }, [query]);

  useEffect(() => {
    // 只在請求回來後才 setState（非同步），不會連鎖重繪
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load, refreshSignal, typesVersion]);

  useEffect(() => () => { requestSeq.current += 1; }, []);

  useEffect(() => {
    if (!notice) return undefined;
    const id = window.setTimeout(() => setNotice(null), 3200);
    return () => window.clearTimeout(id);
  }, [notice]);

  const search = () => setQuery((value) => ({ ...value, page: 1, keyword: keyword.trim() || undefined, vehicleCode: vehicle || undefined, eventCode: eventCode || undefined }));
  const reset = () => {
    setKeyword('');
    setVehicle('');
    setEventCode('');
    setQuery(DEFAULT_QUERY);
  };
  const sortBy = (column: LiveSort) => setQuery((value) => ({
    ...value,
    page: 1,
    sortBy: column,
    direction: value.sortBy === column ? (value.direction === 'asc' ? 'desc' : 'asc') : FIRST_DIRECTION[column],
  }));

  const sortHeader = (column: LiveSort, label: string) => {
    const active = query.sortBy === column;
    const Icon = !active ? ChevronsUpDown : query.direction === 'asc' ? ChevronUp : ChevronDown;
    return (
      <Button hierarchy="subordinate" variant="text" className="w-full justify-between" aria-label={t('eventLog.live.sortByAria', { label })} onPress={() => sortBy(column)} trailingIcon={<Icon className={active ? 'text-text-primary' : 'text-text-quaternary'} />}>
        {label}
      </Button>
    );
  };
  const ariaSort = (column: LiveSort) => (query.sortBy === column ? (query.direction === 'asc' ? 'ascending' : 'descending') : 'none');

  const localizedEventCodeOptions = useMemo(
    () => (options?.eventCodes ?? []).map((item) => ({
      value: item.value,
      label: translateEventTypeName(item.label, item.value, i18n.language),
    })),
    [options?.eventCodes, i18n.language],
  );

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex flex-wrap items-center gap-3">
        <label className="relative block w-full max-w-[15rem]">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-text-tertiary" />
          <input value={keyword} maxLength={64} onChange={(event) => setKeyword(event.target.value)} onKeyDown={(event) => event.key === 'Enter' && search()} placeholder={t('eventLog.live.keywordPlaceholder')} aria-label={t('eventLog.live.keywordAria')} className={`${control} w-full pl-9`} />
        </label>
        <SiteSelect aria-label={t('eventLog.live.selectVehicle')} value={vehicle} placeholder={t('eventLog.live.selectVehicle')} options={(options?.vehicles ?? []).map((item) => ({ value: item.vehicleCode, label: item.vehicleCode }))} onChange={(event) => setVehicle(event.target.value)} size="md" className="w-44" />
        <SiteSelect aria-label={t('eventLog.live.selectType')} value={eventCode} placeholder={t('eventLog.live.selectType')} options={localizedEventCodeOptions} onChange={(event) => setEventCode(event.target.value)} size="md" className="w-44" />
        <IconButton label={t('eventLog.live.searchAria')} hierarchy="subordinate" variant="tonal" icon={<Search />} onPress={search} />
        <Button hierarchy="subordinate" variant="outlined" onPress={reset} leadingIcon={<RefreshCw />}>{t('eventLog.shared.reset')}</Button>
        <Button variant="outlined" className="ml-auto" onPress={() => setTypesOpen(true)} leadingIcon={<SlidersHorizontal />}>{t('eventLog.live.manageTypes')}</Button>
      </div>

      {error ? <div className="mt-4 flex items-center justify-between rounded-xl bg-status-error-light px-4 py-2 text-body-s text-status-error-emphasis" role="alert"><span>{t('eventLog.live.updateFailed', { error: translateEventError(error, i18n.language) })}</span><Button hierarchy="danger" variant="outlined" onPress={() => void load()}>{t('eventLog.shared.retry')}</Button></div> : null}

      <div className="mt-4 min-h-0 flex-1 overflow-auto">
        <table className="t3-table w-full min-w-[64rem] table-fixed text-left text-body-s">
          <thead className="sticky top-0 z-10 bg-surface-primary text-text-tertiary">
            <tr className="border-b border-border-quaternary">
              <th className="w-48 px-4 py-3" aria-sort={ariaSort('occurred_at')}>{sortHeader('occurred_at', t('eventLog.live.colOccurredAt'))}</th>
              <th className="w-48 px-4 py-3 font-normal">{t('eventLog.live.colEventNo')}</th>
              <th className="w-32 px-4 py-3 font-normal">{t('eventLog.live.colVehicleName')}</th>
              <th className="px-4 py-3 font-normal">{t('eventLog.live.colEventType')}</th>
              <th className="w-40 px-4 py-3" aria-sort={ariaSort('severity')}>{sortHeader('severity', t('eventLog.live.colSeverity'))}</th>
              <th className="w-40 px-4 py-3" aria-sort={ariaSort('status')}>{sortHeader('status', t('eventLog.live.colReportStatus'))}</th>
              <th className="w-48 px-4 py-3 font-normal">{t('eventLog.live.colActions')}</th>
            </tr>
          </thead>
          <tbody>
            {(data?.items ?? []).map((row) => {
              const eventTypeDisplay = translateEventTypeName(row.eventLabel, row.eventCode, i18n.language);
              const summaryDisplay = translateEventSummary(row.summary, i18n.language);
              const sourceDisplay = translateSourceName(row.sourceName, i18n.language);
              return (
                <tr key={row.id} data-event-id={row.id} className="border-b border-border-quaternary">
                  <td className="px-4 py-4 whitespace-nowrap tabular-nums">{formatDateTime(row.occurredAt, tz)}</td>
                  <td className="truncate px-4 py-4 tabular-nums" title={t('eventLog.live.centerSerialTitle', { id: row.id })}>{row.eventId || row.id}</td>
                  <td className="truncate px-4 py-4" title={sourceDisplay ?? undefined}>{row.vehicleCode ?? sourceDisplay ?? row.sourceId ?? '—'}</td>
                  <td className="truncate px-4 py-4" title={summaryDisplay || eventTypeDisplay}>{eventTypeDisplay}</td>
                  <td className="px-4 py-4"><SeverityBadge severity={row.severity} /></td>
                  <td className="px-4 py-4"><ReportStatusBadge reported={row.acknowledged} /></td>
                  <td className="px-4 py-4 whitespace-nowrap">
                    <Button variant="text" onPress={() => setDetailId(row.id)}>{t('eventLog.shared.viewDetail')}</Button>
                    {!row.acknowledged && auth.can('events.events.manage') ? (
                      <>
                        <span className="mx-2 text-text-disabled" aria-hidden>|</span>
                        <Button variant="text" aria-label={t('eventLog.live.reportEventAria', { id: row.id })} onPress={() => { if (auth.require('events.events.manage')) setReporting(row); }}>{t('eventLog.live.reportAction')}</Button>
                      </>
                    ) : null}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {!data && !error ? <div className="py-14 text-center text-text-quaternary">{t('eventLog.shared.loading')}</div> : null}
        {data && !data.items.length && !error ? <div className="py-14 text-center text-text-quaternary">{query.keyword || query.vehicleCode || query.eventCode ? t('eventLog.live.emptyFiltered') : t('eventLog.live.emptyAll')}</div> : null}
      </div>
      <Pagination page={query.page} total={data?.total ?? 0} pageSize={data?.pageSize ?? 10} onChange={(page) => setQuery((value) => ({ ...value, page }))} />

      {detailId ? <EventDetailDialog id={detailId} timeZone={tz} onClose={() => setDetailId(null)} refreshSignal={refreshSignal} onReplay={(id) => { setDetailId(null); setReplayId(id); }} /> : null}
      {replayId ? <EventReplayDialog id={replayId} onClose={() => setReplayId(null)} /> : null}
      {reporting ? (
        <ReportFlow
          event={reporting}
          timeZone={tz}
          onClose={() => setReporting(null)}
          onReported={(result) => {
            setReporting(null);
            setData((value) => value && { ...value, items: value.items.map((item) => (item.id === result.id ? { ...item, ...result } : item)) });
            setNotice({
              tone: 'success',
              id: Date.now(),
              text: result.alreadyAcknowledged
                ? t('eventLog.live.alreadyReportedBy', { name: result.acknowledgedByName ?? t('eventLog.live.someoneElse') })
                : t('eventLog.live.eventReported'),
            });
            onChanged();
          }}
        />
      ) : null}
      {typesOpen ? (
        <EventTypesDialog
          onClose={() => setTypesOpen(false)}
          onSaved={() => {
            setTypesOpen(false);
            setTypesVersion((value) => value + 1);
            setNotice({ tone: 'success', id: Date.now(), text: t('eventLog.live.typesSaved') });
          }}
        />
      ) : null}
      {notice ? <Toast key={notice.id} text={notice.text} tone={notice.tone} /> : null}
    </div>
  );
}
