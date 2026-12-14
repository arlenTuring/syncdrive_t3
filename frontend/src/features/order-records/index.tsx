import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import '../../i18n';
import { zhOperations } from '../../i18n/locales/sections/operations.zh';
import { Dialog, GhostButton } from '../media-groups/dialogs';
import { Badge, DataTable, DetailRow, ListFooter, ListState, QueryActions, RangeFilter, SelectFilter, TextFilter, type Column } from '../event-log-shared/ui';
import { formatDateTime, rangeToQuery, recentRange, type RangeDraft } from '../event-log-shared/time';
import { translateOrderBackendText } from '../scheduled-orders/api';
import { translateRouteLabel } from '../shift-records/types';
import { fetchOrderRecordDetail, fetchOrderRecordOptions, fetchOrderRecords, type OrderCategory, type OrderRecord, type OrderRecordOptions, type OrderRecordPage } from './api';

const DAY = 86_400_000;
type Draft = { keyword: string; range: RangeDraft; vehicleCode: string; category: string };
type Applied = Omit<Draft, 'range'> & { from: number; to: number; sortBy: string; direction: 'asc' | 'desc' };
const emptyDraft = (tz: string): Draft => ({ keyword: '', range: recentRange(30 * DAY, tz), vehicleCode: '', category: '' });
const TONES: Record<OrderCategory, 'sky' | 'green' | 'red' | 'zinc' | 'amber'> = { running: 'sky', pending: 'green', fault: 'red', completed: 'zinc', cancelled: 'amber' };
const KNOWN_CATEGORIES = new Set<string>(['pending', 'running', 'fault', 'completed', 'cancelled']);
const RANGE_ERROR_KEY_BY_ZH = new Map<string, string>(
  Object.entries(zhOperations.orderRecords.rangeErrors).map(([key, zh]) => [zh, `orderRecords.rangeErrors.${key}`]),
);

function Detail({ id, timeZone, categoryLabel, onClose }: { id: string; timeZone: string; categoryLabel: Map<string, string>; onClose: () => void }) {
  const { t, i18n } = useTranslation();
  const [row, setRow] = useState<OrderRecord | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    const controller = new AbortController();
    void fetchOrderRecordDetail(id, controller.signal).then(setRow, (reason: Error) => !controller.signal.aborted && setError(reason.message));
    return () => controller.abort();
  }, [id]);
  const hint = row?.status_hint ? translateOrderBackendText(row.status_hint, t, i18n.language) : '';
  const reason = row?.reason ? translateOrderBackendText(row.reason, t, i18n.language) : '';
  const route = row?.route_name ? translateRouteLabel(row.route_name, t, i18n.language) : '';
  return (
    <Dialog title={row?.order_id ?? t('orderRecords.detailTitleFallback')} onClose={onClose} footer={<GhostButton onClick={onClose}>{t('common.close')}</GhostButton>}>
      {error ? <p role="alert" className="text-body-s text-status-error-emphasis">{error}</p> : null}
      {!row && !error ? <p className="text-body-s text-text-quaternary">{t('common.loading')}</p> : null}
      {row ? <dl>
        <DetailRow label={t('orderRecords.detail.orderName')}>{row.display_name}</DetailRow>
        <DetailRow label={t('orderRecords.detail.orderStatus')}>{categoryLabel.get(row.category) ?? row.category}{hint ? `${t('orderRecords.detail.statusHintSep')}${hint}` : ''}</DetailRow>
        <DetailRow label={t('orderRecords.detail.vehicle')}>{translateOrderBackendText(row.vehicle_code, t, i18n.language)}</DetailRow>
        <DetailRow label={t('orderRecords.detail.route')}>{route || '—'}</DetailRow>
        <DetailRow label={t('orderRecords.detail.plannedStart')}>{formatDateTime(row.planned_start, timeZone)}</DetailRow>
        <DetailRow label={t('orderRecords.detail.plannedEnd')}>{formatDateTime(row.planned_end, timeZone)}</DetailRow>
        <DetailRow label={t('orderRecords.detail.actualStart')}>{formatDateTime(row.actual_start, timeZone)}</DetailRow>
        <DetailRow label={t('orderRecords.detail.actualEnd')}>{formatDateTime(row.actual_end, timeZone)}</DetailRow>
        {row.delay_minutes ? <DetailRow label={t('orderRecords.detail.delay')}>{t('orderRecords.detail.lateByMinutes', { minutes: row.delay_minutes })}</DetailRow> : null}
        <DetailRow label={t('orderRecords.detail.reason')}>{reason || '—'}</DetailRow>
        <DetailRow label={t('orderRecords.detail.stations')}>{row.stations.length ? row.stations.map((station) => station.station_name).join(' → ') : '—'}</DetailRow>
      </dl> : null}
    </Dialog>
  );
}

export default function OrderRecordsPage() {
  const { t, i18n } = useTranslation();
  const [options, setOptions] = useState<OrderRecordOptions | null>(null);
  const timeZone = options?.time_zone ?? 'Asia/Taipei';
  const [draft, setDraft] = useState<Draft>(() => emptyDraft('Asia/Taipei'));
  const [applied, setApplied] = useState<Applied | null>(null);
  const [rangeErrorKey, setRangeErrorKey] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const [snapshot, setSnapshot] = useState<number | undefined>(undefined);
  const [data, setData] = useState<OrderRecordPage | null>(null);
  const [settled, setSettled] = useState({ key: '', error: '' });
  const [retry, setRetry] = useState(0);
  const [detailId, setDetailId] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    void fetchOrderRecordOptions(controller.signal).then((next) => {
      setOptions(next);
      setDraft(emptyDraft(next.time_zone));
    }, (reason: Error) => !controller.signal.aborted && setSettled({ key: 'options', error: reason.message }));
    return () => controller.abort();
  }, []);

  const requestSnapshot = page === 1 ? undefined : snapshot;
  const requestKey = applied ? `${JSON.stringify(applied)}|${page}|${requestSnapshot ?? ''}|${retry}` : '';
  const loading = Boolean(applied) && settled.key !== requestKey;
  const error = settled.key === requestKey || settled.key === 'options' ? settled.error : '';
  useEffect(() => {
    if (!applied) return undefined;
    const controller = new AbortController();
    void fetchOrderRecords({
      keyword: applied.keyword.trim() || undefined,
      from: applied.from,
      to: applied.to,
      vehicle_code: applied.vehicleCode || undefined,
      category: applied.category || undefined,
      page,
      page_size: options?.page_size ?? 20,
      sort_by: applied.sortBy,
      direction: applied.direction,
      snapshot: requestSnapshot,
    }, controller.signal).then((next) => {
      if (controller.signal.aborted) return;
      const last = Math.max(1, Math.ceil(next.total / next.page_size));
      if (page > last) return setPage(last);
      setData(next);
      if (page === 1) setSnapshot(next.snapshot);
      setSettled({ key: requestKey, error: '' });
    }, (reason: Error) => !controller.signal.aborted && setSettled({ key: requestKey, error: reason.message }));
    return () => controller.abort();
  }, [applied, options?.page_size, page, requestKey, requestSnapshot]);

  const search = () => {
    const parsed = rangeToQuery(draft.range, timeZone);
    if ('error' in parsed) {
      return setRangeErrorKey(RANGE_ERROR_KEY_BY_ZH.get(parsed.error) ?? parsed.error);
    }
    if (parsed.to - parsed.from > 366 * DAY) return setRangeErrorKey('orderRecords.rangeMaxError');
    setRangeErrorKey(null);
    setData(null);
    setSnapshot(undefined);
    setPage(1);
    setApplied({ keyword: draft.keyword, vehicleCode: draft.vehicleCode, category: draft.category, ...parsed, sortBy: applied?.sortBy ?? 'planned_start', direction: applied?.direction ?? 'desc' });
  };
  const reset = () => {
    setDraft(emptyDraft(timeZone));
    setApplied(null);
    setData(null);
    setSnapshot(undefined);
    setPage(1);
    setRangeErrorKey(null);
    setSettled({ key: '', error: '' });
  };
  const sort = (sortBy: string) => {
    if (!applied) return;
    setApplied({ ...applied, sortBy, direction: applied.sortBy === sortBy && applied.direction === 'desc' ? 'asc' : 'desc' });
    setSnapshot(undefined);
    setPage(1);
  };
  const categoryOptions = useMemo(
    () =>
      (options?.categories ?? []).map((item) => ({
        value: item.value,
        label: KNOWN_CATEGORIES.has(item.value) ? t(`orderRecords.categories.${item.value}`) : item.label,
      })),
    [options, t],
  );
  const categoryLabel = useMemo(() => new Map(categoryOptions.map((item) => [item.value, item.label])), [categoryOptions]);
  const rangeError = rangeErrorKey ? (rangeErrorKey.startsWith('orderRecords.') ? t(rangeErrorKey) : rangeErrorKey) : null;
  const columns: Column<OrderRecord & { id: string }>[] = [
    { key: 'id', header: t('orderRecords.columns.orderId'), sortKey: 'order_id', className: 'w-44', render: (row) => <span className="break-all">{row.order_id}</span> },
    { key: 'name', header: t('orderRecords.columns.orderName'), render: (row) => <span className="line-clamp-2">{row.display_name}</span> },
    { key: 'vehicle', header: t('orderRecords.columns.vehicleName'), sortKey: 'vehicle_code', className: 'w-32', render: (row) => translateOrderBackendText(row.vehicle_code, t, i18n.language) },
    { key: 'status', header: t('orderRecords.columns.status'), className: 'w-28', render: (row) => <Badge tone={TONES[row.category]}>{categoryLabel.get(row.category) ?? row.category}</Badge> },
    { key: 'start', header: t('orderRecords.columns.startTime'), sortKey: 'planned_start', className: 'w-44 tabular-nums', render: (row) => formatDateTime(row.planned_start, timeZone) },
    { key: 'end', header: t('orderRecords.columns.endTime'), sortKey: 'planned_end', className: 'w-44 tabular-nums', render: (row) => formatDateTime(row.planned_end, timeZone) },
  ];
  const rows = (data?.items ?? []).map((row) => ({ ...row, id: row.order_id }));
  return (
    <div className="flex h-full min-h-0 flex-col gap-4 p-5 text-text-primary">
      <div className="flex flex-wrap items-end gap-3" onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); search(); } }}>
        <TextFilter label={t('orderRecords.keywordLabel')} value={draft.keyword} onChange={(keyword) => setDraft({ ...draft, keyword })} onEnter={search} placeholder={t('orderRecords.keywordPlaceholder')} />
        <RangeFilter value={draft.range} onChange={(range) => setDraft({ ...draft, range })} timeZone={timeZone} error={rangeError} />
        <SelectFilter
          label={t('orderRecords.vehicleLabel')}
          allLabel={t('orderRecords.all')}
          value={draft.vehicleCode}
          onChange={(vehicleCode) => setDraft({ ...draft, vehicleCode })}
          options={(options?.vehicles ?? []).map((vehicle) => ({
            value: vehicle.vehicle_code,
            label: `${vehicle.display_name}${vehicle.display_name === vehicle.vehicle_code ? '' : ` (${vehicle.vehicle_code})`}${vehicle.active ? '' : t('orderRecords.removedSuffix')}`,
          }))}
        />
        <SelectFilter label={t('orderRecords.statusLabel')} allLabel={t('orderRecords.all')} value={draft.category} onChange={(category) => setDraft({ ...draft, category })} options={categoryOptions} />
        <QueryActions onSearch={search} onReset={reset} searchLabel={t('common.search')} />
      </div>
      {!applied ? <div className="flex min-h-56 flex-1 items-center justify-center rounded-2xl border border-border-quaternary text-body-s text-text-quaternary">{t('orderRecords.promptSearch')}</div> : <>
        <DataTable columns={columns} rows={rows} sort={{ by: applied.sortBy, direction: applied.direction }} onSort={sort} onDetail={(row) => setDetailId(row.order_id)} state={<ListState loading={loading} error={error} empty={!rows.length} emptyText={t('orderRecords.emptyRange')} onRetry={() => setRetry(Date.now())} />} />
        <ListFooter page={page} total={data?.total ?? 0} pageSize={data?.page_size ?? options?.page_size ?? 20} onPage={setPage} summary={data ? t('orderRecords.footerSummary', { total: data.total }) : ''} />
      </>}
      {detailId ? <Detail id={detailId} timeZone={timeZone} categoryLabel={categoryLabel} onClose={() => setDetailId(null)} /> : null}
    </div>
  );
}
