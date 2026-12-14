import { fieldClass, cn } from '../../components/ui';
import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import '../../components/ensureAuthLogsI18n';
import { useAuth } from '../access-control/AuthContext';
import { getSeverityStyle } from '../dashboard/constants/severityTheme';
import { Toast } from '../media-groups/dialogs';
import { DataTable, FilterField, ListFooter, ListState, QueryActions, RangeFilter, SelectFilter, type Column } from '../event-log-shared/ui';
import { formatDateTime, rangeToQuery, recentRange, timeZoneLabel, type RangeDraft } from '../event-log-shared/time';
import { exportEvents, fetchEventOptions, fetchEvents, type EventItem, type EventList, type EventOptions, type EventQuery } from './api';
import { EventDetailDialog } from './EventDetailDialog';
import { EventReplayDialog } from './EventReplayDialog';
import {
  translateEventError,
  translateEventSummary,
  translateEventTypeName,
  translateSeverityLabel,
  translateSourceName,
} from './translateEventDisplay';

const DAY = 86_400_000;
type Draft = { range: RangeDraft; eventRecordId: string; vehicleCode: string; eventCode: string };
type Applied = Omit<Draft, 'range'> & { from?: number; to?: number; sortBy: string; direction: 'asc' | 'desc' };

function filtersOf(draft: Draft): Omit<Draft, 'range'> {
  return { eventRecordId: draft.eventRecordId, vehicleCode: draft.vehicleCode, eventCode: draft.eventCode };
}

function emptyDraft(tz: string): Draft {
  return { range: recentRange(7 * DAY, tz), eventRecordId: '', vehicleCode: '', eventCode: '' };
}

/**
 * 事件管理模組 → 歷史事件檢視（唯讀查詢）。
 *
 * - 可用事件 ID 精確查詢，或以日期起訖、載具、事件類型查詢；按搜尋／Enter 才套用並回第 1 頁。
 * - 查詢有固定上界（snapshot）：翻頁與詳情期間新事件不插隊，結果不隨新事件跳動。
 * - 這頁只查不處置：沒有處理狀態欄、確認狀態篩選或確認按鈕；處理紀錄在唯讀詳情最上方與 CSV。
 */
export function HistoryEventsPage() {
  const { t, i18n } = useTranslation();
  const auth = useAuth();
  const [options, setOptions] = useState<EventOptions | null>(null);
  const tz = options?.timeZone ?? 'Asia/Taipei';
  const [draft, setDraft] = useState<Draft>(() => emptyDraft('Asia/Taipei'));
  const [rangeError, setRangeError] = useState<string | null>(null);
  const [applied, setApplied] = useState<Applied | null>(null);
  const [page, setPage] = useState(1);
  const [snapshot, setSnapshot] = useState<string | undefined>(undefined);
  const [data, setData] = useState<EventList | null>(null);
  const [settled, setSettled] = useState({ key: '', error: '' });
  const [retryAt, setRetryAt] = useState(0);
  const [detailId, setDetailId] = useState<string | null>(null);
  const [replayId, setReplayId] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);
  const [notice, setNotice] = useState<{ text: string; tone: 'success' | 'error'; id: number } | null>(null);

  // 只載入選項與網站時區；不得因此查詢事件清單。
  useEffect(() => {
    const controller = new AbortController();
    void fetchEventOptions(controller.signal)
      .then((next) => {
        setOptions(next);
        const initial = emptyDraft(next.timeZone);
        setDraft(initial);
      })
      .catch((reason: Error) => !controller.signal.aborted && setSettled({ key: 'options', error: reason.message }));
    return () => controller.abort();
  }, []);

  const query = useMemo<EventQuery | null>(() => {
    if (!applied) return null;
    return {
      from: applied.from,
      to: applied.to,
      eventRecordId: applied.eventRecordId || undefined,
      vehicleCode: applied.vehicleCode || undefined,
      eventCode: applied.eventCode || undefined,
      sortBy: applied.sortBy,
      direction: applied.direction,
    };
  }, [applied]);

  const requestSnapshot = page === 1 ? undefined : snapshot;
  const requestKey = query ? `${JSON.stringify(query)}|${page}|${requestSnapshot ?? ''}|${retryAt}` : '';
  const loading = Boolean(query) && settled.key !== requestKey;
  const error = settled.key === requestKey || settled.key === 'options' ? settled.error : '';

  useEffect(() => {
    if (!query) return undefined;
    const controller = new AbortController();
    void fetchEvents({ ...query, page, snapshot: requestSnapshot }, controller.signal)
      .then((next) => {
        if (controller.signal.aborted) return;
        // 條件變更讓頁碼超出：退回最後一頁
        const last = Math.max(1, Math.ceil(next.total / next.pageSize));
        if (page > last) return setPage(last);
        setData(next);
        if (page === 1) setSnapshot(next.snapshot);
        setSettled({ key: requestKey, error: '' });
      })
      .catch((reason: Error) => !controller.signal.aborted && setSettled({ key: requestKey, error: reason.message }));
    return () => controller.abort();
  }, [query, page, requestSnapshot, requestKey]);

  useEffect(() => {
    if (!notice) return undefined;
    const timer = window.setTimeout(() => setNotice(null), 3200);
    return () => window.clearTimeout(timer);
  }, [notice]);

  const search = () => {
    const eventRecordId = draft.eventRecordId.trim();
    if (eventRecordId) {
      if (!/^[1-9]\d{0,18}$/.test(eventRecordId) || (eventRecordId.length === 19 && eventRecordId > '9223372036854775807')) {
        return setRangeError(t('eventLog.history.invalidEventId'));
      }
      setRangeError(null);
      setApplied({ ...filtersOf({ ...draft, eventRecordId }), from: undefined, to: undefined, sortBy: applied?.sortBy ?? 'occurred_at', direction: applied?.direction ?? 'desc' });
      setSnapshot(undefined);
      setPage(1);
      return;
    }
    const range = rangeToQuery(draft.range, tz);
    if ('error' in range) return setRangeError(range.error);
    setRangeError(null);
    setApplied({ ...filtersOf(draft), ...range, sortBy: applied?.sortBy ?? 'occurred_at', direction: applied?.direction ?? 'desc' });
    setSnapshot(undefined);
    setPage(1);
  };
  const reset = () => {
    const initial = emptyDraft(tz);
    setDraft(initial);
    setRangeError(null);
    setApplied(null);
    setData(null);
    setSettled({ key: '', error: '' });
    setSnapshot(undefined);
    setPage(1);
  };
  const sortBy = (key: string) => {
    if (!applied) return;
    setApplied({ ...applied, sortBy: key, direction: applied.sortBy === key && applied.direction === 'desc' ? 'asc' : 'desc' });
    setPage(1);
  };
  const doExport = async () => {
    if (!query || exporting || !auth.require('events.events.export')) return;
    setExporting(true);
    try {
      const result = await exportEvents(query);
      setNotice({
        tone: 'success',
        id: Date.now(),
        text: result.total > result.exported
          ? t('eventLog.history.exportedTruncated', { total: result.total, exported: result.exported })
          : t('eventLog.history.exportedCount', { count: result.exported }),
      });
    } catch (reason) {
      setNotice({ tone: 'error', id: Date.now(), text: t('eventLog.history.exportFailed', { error: translateEventError((reason as Error).message, i18n.language) }) });
    } finally {
      setExporting(false);
    }
  };

  const columns: Column<EventItem>[] = [
    { key: 'id', header: t('eventLog.history.colEventId'), className: 'w-32 font-mono tabular-nums', render: (row) => <span className="select-all">{row.id}</span> },
    {
      key: 'time',
      header: t('eventLog.history.colOccurredAt'),
      sortKey: 'occurred_at',
      className: 'w-44',
      render: (row) => (
        <div>
          <div className="tabular-nums">{formatDateTime(row.occurredAt, tz)}</div>
          {row.occurredAtValid === false ? <div className="text-body-xs text-status-warning">{t('eventLog.history.fallbackReceivedTimeHint')}</div> : null}
        </div>
      ),
    },
    {
      key: 'vehicle',
      header: t('eventLog.history.colVehicleId'),
      sortKey: 'vehicle_code',
      className: 'w-36',
      render: (row) =>
        row.vehicleCode ? (
          <div>
            <div>{row.vehicleCode}</div>
            {row.sourceName && row.sourceName !== row.vehicleCode ? <div className="text-body-xs text-text-quaternary">{translateSourceName(row.sourceName, i18n.language)}</div> : null}
          </div>
        ) : (
          <div>
            <div className="text-text-quaternary">{t('eventLog.shared.notApplicable')}</div>
            <div className="text-body-xs text-text-tertiary">{translateSourceName(row.sourceName, i18n.language) ?? row.sourceId}</div>
          </div>
        ),
    },
    {
      key: 'type',
      header: t('eventLog.history.colEventType'),
      sortKey: 'event_code',
      className: 'w-40',
      render: (row) => (
        <div>
          <div>{translateEventTypeName(row.eventLabel, row.eventCode, i18n.language)}</div>
          <div className="text-body-xs text-text-quaternary">{row.eventCode}{row.origin === 'CENTER' ? t('eventLog.history.centerDerivedSuffix') : ''}</div>
        </div>
      ),
    },
    {
      key: 'severity',
      header: t('eventLog.history.colSeverity'),
      sortKey: 'severity',
      className: 'w-24',
      render: (row) => {
        const style = getSeverityStyle(row.severity);
        return <span className="inline-flex rounded-md px-2 py-0.5 text-body-xs-bold" style={{ background: style.stripBg, color: style.stripText }}>{translateSeverityLabel(options?.severities.find((s) => s.value === row.severity)?.label ?? row.severity, i18n.language)}</span>;
      },
    },
    {
      key: 'summary',
      header: t('eventLog.history.colSummary'),
      render: (row) => {
        const summary = translateEventSummary(row.summary, i18n.language);
        return <div className="line-clamp-2 text-text-secondary" title={summary}>{summary || '—'}</div>;
      },
    },
  ];

  const filters = options;
  const localizedEventCodeOptions = (filters?.eventCodes ?? []).map((item) => ({
    value: item.value,
    label: translateEventTypeName(item.label, item.value, i18n.language),
  }));
  return (
    <div className="flex h-full min-h-0 flex-col gap-4 p-5 text-text-primary">
      <div className="flex flex-wrap items-end gap-3" onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); search(); } }}>
        <RangeFilter compact value={draft.range} onChange={(range) => setDraft({ ...draft, range })} timeZone={tz} error={!draft.eventRecordId.trim() ? rangeError : null} />
        <FilterField label={t('eventLog.history.colEventId')}>
          <input type="text" inputMode="numeric" aria-label={t('eventLog.history.colEventId')} placeholder={t('eventLog.history.eventIdPlaceholder')} maxLength={19} value={draft.eventRecordId} onChange={(event) => { setDraft({ ...draft, eventRecordId: event.target.value }); setRangeError(null); }} className={cn(fieldClass({ size: 'md', fullWidth: false }), 'w-44 font-mono')} />
          {draft.eventRecordId.trim() && rangeError ? <span role="alert" className="text-body-xs text-status-error-emphasis">{rangeError}</span> : null}
        </FilterField>
        <SelectFilter label={t('eventLog.history.filterVehicle')} value={draft.vehicleCode} onChange={(v) => setDraft({ ...draft, vehicleCode: v })}
          options={(filters?.vehicles ?? []).map((v) => ({ value: v.vehicleCode, label: `${v.vehicleCode}${v.displayName !== v.vehicleCode ? ` ${v.displayName}` : ''}${v.active ? '' : t('eventLog.history.vehicleRemovedSuffix')}` }))} />
        <SelectFilter label={t('eventLog.history.filterEventType')} value={draft.eventCode} onChange={(v) => setDraft({ ...draft, eventCode: v })} options={localizedEventCodeOptions} />
        <QueryActions searchLabel={t('eventLog.shared.query')} onSearch={search} onReset={reset} onExport={() => void doExport()} exporting={exporting} canExport={auth.can('events.events.export')} />
      </div>

      <div className="flex flex-wrap items-center gap-3 text-body-xs text-text-tertiary">
        <span>
          {data?.range
            ? t('eventLog.history.queryRange', { from: formatDateTime(data.range.from, tz), to: formatDateTime(data.range.to - 1, tz), tz: timeZoneLabel(tz) })
            : applied?.eventRecordId
              ? <>{t('eventLog.history.exactEventId')}<span className="select-all font-mono">{applied.eventRecordId}</span></>
              : t('eventLog.history.queryRangeIdle', { tz: timeZoneLabel(tz) })}
        </span>
      </div>

      {!applied ? (
        <div className="flex min-h-56 flex-1 items-center justify-center rounded-2xl border border-border-quaternary text-body-s text-text-quaternary">{t('eventLog.history.idlePrompt')}</div>
      ) : (
        <>
          <DataTable
            columns={columns}
            rows={data?.items ?? []}
            sort={{ by: applied.sortBy, direction: applied.direction }}
            onSort={sortBy}
            onDetail={(row) => setDetailId(row.id)}
            state={<ListState loading={loading} error={error ? translateEventError(error, i18n.language) : ''} empty={!data?.items.length} emptyText={applied.eventRecordId ? t('eventLog.history.emptyById') : t('eventLog.history.emptyByRange')} onRetry={() => setRetryAt(Date.now())} />}
          />
          <ListFooter
            page={page}
            total={data?.total ?? 0}
            pageSize={data?.pageSize ?? options?.pageSize ?? 8}
            onPage={setPage}
            summary={data ? t('eventLog.history.footerSummary', { total: data.total, pageSize: data.pageSize }) : ''}
          />
        </>
      )}

      {detailId ? (
        <EventDetailDialog
          id={detailId}
          timeZone={tz}
          refreshSignal={0}
          onClose={() => setDetailId(null)}
          onReplay={(id) => {
            setDetailId(null);
            setReplayId(id);
          }}
        />
      ) : null}
      {replayId ? <EventReplayDialog id={replayId} onClose={() => setReplayId(null)} /> : null}
      {notice ? <Toast key={notice.id} text={notice.text} tone={notice.tone} /> : null}
    </div>
  );
}
