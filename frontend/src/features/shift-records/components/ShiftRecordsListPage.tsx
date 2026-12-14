import { SiteSelect } from '../../../components/SiteSelect';
import {
  ClipboardList,
  Download,
  Loader2,
  MoreHorizontal,
  RotateCcw,
  Search } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useCoalescedQuery } from '../../../lib/useCoalescedQuery';
import { useTranslation } from 'react-i18next';
import { BackToHomeButton } from '../../../components/BackToHomeButton';
import { StatusTag } from '../../../components/StatusTag';
import { subscribeDatasourceInvalidation } from '../../dashboard/utils/datasourceInvalidationBus';
import { fetchRegistry, type VehicleRegistration } from '../../vehicle-registry/api';
import {
  exportShiftRecordsCsv,
  fetchShiftRecordList,
  resolveShiftRecordsBackendUrl,
  type ShiftRecordListQuery,
} from '../api/shiftRecordsApi';
import {
  DateTimeRangePicker,
  dateToPlannedStartMs,
  hasDateTimeRangeFilter,
  type DateTimeRange,
} from './DateTimeRangePicker';
import {
  EXECUTION_STATUS_VALUES,
  executionLabelKey,
  EXECUTION_TAG_STYLE,
  executionDisplayKey,
  translateRouteLabel,
  type ExecutionStatusKey,
  type ShiftTab,
} from '../types';
import { Button, Checkbox, IconButton, Pagination, Tabs, Header, tabPanelProps, fieldClass, cn } from '../../../components/ui';

type ShiftRecordsListPageProps = {
  onBackToHome?: () => void;
  onOpenDetail: (orderId: string) => void;
  /** 殼層已有外框標題時隱藏本頁頂欄 */
  embedded?: boolean;
};

const PAGE_SIZE = 20;

/**
 * 會改變班次清單內容的失效標籤。只認這幾個，不再用「名稱含 operation」一網打盡——
 * 那會讓不相干的操作紀錄通知也觸發重查。
 */
const SHIFT_LIST_TAGS = new Set(['table:operation_orders', 'domain:mainline_shifts', 'domain:maintenance_shifts']);

/** 日期、時間排同一行（設計稿 T3 System 班次運行紀錄：「2027-05-01 06:00:00」單行） */
function DateTimeCell({ value }: { value: string | null }) {
  if (!value) return <>—</>;
  return <span className="whitespace-nowrap">{value}</span>;
}

export function ShiftRecordsListPage({
  onBackToHome,
  onOpenDetail,
  embedded = false,
}: ShiftRecordsListPageProps) {
  const { t, i18n } = useTranslation();
  const [tab, setTab] = useState<ShiftTab>('mainline');
  const [keywordDraft, setKeywordDraft] = useState('');
  const [keyword, setKeyword] = useState('');
  const [executionStatus, setExecutionStatus] = useState<ExecutionStatusKey | 'all'>('all');
  const [vehicleCode, setVehicleCode] = useState('');
  const [dateRange, setDateRange] = useState<DateTimeRange>({ start: null, end: null });
  const [appliedDateRange, setAppliedDateRange] = useState<DateTimeRange>({ start: null, end: null });
  const [page, setPage] = useState(1);
  const [actionError, setActionError] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);
  const [vehicles, setVehicles] = useState<VehicleRegistration[]>([]);

  /**
   * 清單查詢走 useCoalescedQuery：分頁、篩選、失效通知共用同一套生命週期。
   *
   * 車隊在跑時，中心端每有訂單進度就發 table:operation_orders 失效通知，好幾台車交錯一秒
   * 可能好幾則。以前每則都直接重打一支、回應誰先到誰寫，快速切篩選時舊條件的回應還會
   * 蓋掉新條件。現在同條件同時最多一支、期間的通知合併成一次補查（至少隔 500ms、失敗退避），
   * 換條件中止舊請求、舊回應不寫回；背景更新保留目前的列，不閃 Loading。
   */
  const backendUrl = resolveShiftRecordsBackendUrl();
  const query = useMemo<ShiftRecordListQuery>(() => ({
    tab,
    keyword,
    execution_status: executionStatus,
    vehicle_code: vehicleCode || undefined,
    planned_start_from: dateToPlannedStartMs(appliedDateRange.start),
    planned_start_to: dateToPlannedStartMs(appliedDateRange.end),
    page,
    page_size: PAGE_SIZE,
  }), [tab, keyword, executionStatus, vehicleCode, appliedDateRange, page]);
  const queryKey = JSON.stringify([backendUrl, query]);
  const loadList = useCallback(
    (signal: AbortSignal) => fetchShiftRecordList(query, backendUrl, signal),
    [query, backendUrl],
  );
  const list = useCoalescedQuery({ enabled: true, queryKey, load: loadList });
  const items = useMemo(() => list.data?.items ?? [], [list.data]);
  const total = list.data?.total ?? 0;
  const timeZone = list.data?.time_zone || 'Asia/Taipei';
  const loading = list.initialLoading;
  const error = actionError ?? (list.initialError || list.backgroundError || null);


  /**
   * 勾選跟著查詢條件走：換條件就清空；同條件背景更新只保留還在這頁的列
   * （以前每次背景重整都清空勾選，車隊在跑時勾不住）。
   */
  const [selection, setSelection] = useState<{ key: string; ids: Set<string> }>({ key: '', ids: new Set() });
  const selected = useMemo(() => {
    if (selection.key !== queryKey) return new Set<string>();
    const onPage = new Set(items.map((row) => row.order_id));
    return new Set([...selection.ids].filter((id) => onPage.has(id)));
  }, [selection, queryKey, items]);
  const setSelected = (update: (prev: Set<string>) => Set<string>) => {
    setSelection({ key: queryKey, ids: update(selected) });
  };

  useEffect(() => {
    let cancelled = false;
    void fetchRegistry({ keyword: '', page: 1, pageSize: 100, sortBy: 'name', sortDirection: 'asc' })
      .then((response) => { if (!cancelled) setVehicles(response.items.filter((item) => item.vehicleCode)); })
      .catch(() => undefined);
    return () => { cancelled = true; };
  }, []);

  const refreshList = list.backgroundRefresh;
  useEffect(() => {
    return subscribeDatasourceInvalidation((payload) => {
      if (payload.tags.some((tag) => SHIFT_LIST_TAGS.has(tag))) refreshList();
    });
  }, [refreshList]);


  const toggleRow = (orderId: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(orderId)) next.delete(orderId);
      else next.add(orderId);
      return next;
    });
  };

  const toggleAll = () => {
    if (selected.size === items.length) {
      setSelected(() => new Set());
    } else {
      setSelected(() => new Set(items.map((r) => r.order_id)));
    }
  };

  /** 起訖顛倒時提示並不能查詢（BUG-042：原本只顯示「尚無符合條件的班次紀錄」） */
  const rangeInverted = Boolean(dateRange.start && dateRange.end && dateRange.start.getTime() > dateRange.end.getTime());
  const canSearch = !rangeInverted && (hasDateTimeRangeFilter(dateRange) || keywordDraft.trim().length > 0);

  const applySearch = () => {
    setPage(1);
    setKeyword(keywordDraft.trim());
    setAppliedDateRange(dateRange);
  };

  const resetFilters = () => {
    setKeywordDraft('');
    setKeyword('');
    setExecutionStatus('all');
    setVehicleCode('');
    setDateRange({ start: null, end: null });
    setAppliedDateRange({ start: null, end: null });
    setPage(1);
  };

  const handleDownload = async () => {
    setExporting(true);
    setActionError(null);
    try {
      const res = await fetchShiftRecordList({
        tab,
        keyword,
        execution_status: executionStatus,
        vehicle_code: vehicleCode || undefined,
        planned_start_from: dateToPlannedStartMs(appliedDateRange.start),
        planned_start_to: dateToPlannedStartMs(appliedDateRange.end),
        page: 1,
        page_size: 5000,
      });
      const tabLabel = tab === 'mainline' ? 'mainline' : 'maintenance';
      exportShiftRecordsCsv(res.items, `shift-records-${tabLabel}.csv`, res.time_zone || timeZone);
    } catch (e) {
      setActionError(e instanceof Error ? e.message : String(e));
    } finally {
      setExporting(false);
    }
  };

  return (
    /*
     * 版面照設計稿（Figma T3 System「班表管理-班次運行紀錄-Tab正線班次」）：內容卡片內距 12、
     * 各區塊間距 12；頁籤區高 40；篩選列自成一塊（內距 12、圓角 Large）；表格左右內距 12。
     */
    <div className="flex min-h-0 flex-1 flex-col gap-3 px-3 pb-3 text-text-primary">
      {!embedded ? (
        <header className="px-6 py-4">
          {/* Header 規格 Sub Header：圖示 24、text-primary，標題 18/24/500，間距 8 */}
          <div className="flex items-center gap-2">
            {onBackToHome && <BackToHomeButton onClick={onBackToHome} />}
            <Header type="subheader" as="h1" icon={<ClipboardList />} title={t('shiftRecords.title')} />
          </div>
        </header>
      ) : null}

      <div className="flex h-10 shrink-0 items-center">
        <Tabs
          idBase="shift-records"
          label={t('shiftRecordsExt.tabsLabel')}
          value={tab}
          onChange={(key) => {
            setTab(key);
            setPage(1);
          }}
          items={[
            { id: 'mainline', label: t('shiftRecords.tabMainline') },
            { id: 'maintenance', label: t('shiftRecords.tabMaintenance') },
          ]}
        />
      </div>

      <div {...tabPanelProps('shift-records', tab)} className="contents">
      <div className="flex flex-wrap items-center gap-3 rounded-xl p-3">
        <div className="relative w-60 shrink-0">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-text-quaternary" />
          <input
            type="search"
            placeholder={t('shiftRecords.keywordPlaceholder')}
            value={keywordDraft}
            onChange={(e) => setKeywordDraft(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && canSearch && applySearch()}
            className={cn(fieldClass({ size: 'md', fullWidth: true }), 'pl-9 pr-3')}
          />
        </div>
        <SiteSelect
          value={executionStatus}
          onChange={(e) => {
            setExecutionStatus(e.target.value as ExecutionStatusKey | 'all');
            setPage(1);
          }}
          size="md" className="shrink-0"
        >
          {EXECUTION_STATUS_VALUES.map((val) => (
            <option key={val} value={val}>
              {val === 'all'
                ? t('shiftRecords.selectExecutionStatus')
                : t(`shiftRecords.executionStatus.${val === 'cancelled' ? 'cancelledAll' : val}`)}
            </option>
          ))}
        </SiteSelect>
        <SiteSelect
          value={vehicleCode}
          onChange={(e) => {
            setVehicleCode(e.target.value);
            setPage(1);
          }}
          size="md" className="shrink-0"
        >
          <option value="">{t('shiftRecords.selectVehicle')}</option>
          {vehicles.map((vehicle) => (
            <option key={vehicle.id} value={vehicle.vehicleCode}>
              {vehicle.displayName === vehicle.vehicleCode
                ? vehicle.vehicleCode
                : `${vehicle.displayName} (${vehicle.vehicleCode})`}
            </option>
          ))}
        </SiteSelect>
        <div className="min-w-[240px] max-w-[400px] flex-1">
          <DateTimeRangePicker value={dateRange} onChange={setDateRange} />
          {rangeInverted ? (
            <p role="alert" className="mt-1 text-body-xs text-status-error-emphasis">{t('shiftRecords.rangeInverted')}</p>
          ) : null}
        </div>
        <IconButton hierarchy="subordinate" variant="tonal" onPress={applySearch} disabled={!canSearch} title={t('common.search')} label={t('common.search')} icon={<Search />} />
        <Button hierarchy="subordinate" variant="outlined" onPress={resetFilters} title={t('common.resetFiltersTitle')} leadingIcon={<RotateCcw />}>{t('common.resetFilters')}</Button>
        <Button hierarchy="subordinate" variant="outlined" className="ml-auto shrink-0" leadingIcon={exporting ? <Loader2 className="animate-spin" /> : <Download />} onPress={() => void handleDownload()} disabled={exporting}>{t('common.download')}</Button>
      </div>

      <div className="min-h-0 flex-1 overflow-auto px-3">
        {error && (
          <div className="mb-3 rounded-lg border border-border-danger-light bg-status-error-light px-4 py-3 text-body-s text-status-error-emphasis">
            {error}
          </div>
        )}
        <table className="t3-table w-full min-w-[900px] border-collapse text-body-s">
          <thead>
            <tr className="border-b border-border-quaternary text-left text-text-quaternary">
              <th className="w-10 py-3 pr-2">
                <Checkbox checked={items.length > 0 && selected.size === items.length} onCheckedChange={toggleAll} />
              </th>
              <th className="py-3 pr-4 font-medium">{t('shiftRecords.columns.tripCode')}</th>
              <th className="py-3 pr-4 font-medium">{t('shiftRecords.columns.executionStatus')}</th>
              <th className="py-3 pr-4 font-medium">{t('shiftRecords.columns.route')}</th>
              <th className="py-3 pr-4 font-medium">{t('shiftRecords.columns.vehicle')}</th>
              <th className="py-3 pr-4 font-medium">{t('shiftRecords.columns.departTime')}</th>
              <th className="py-3 pr-4 font-medium">{t('shiftRecords.columns.endTime')}</th>
              <th className="w-10 py-3" />
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td colSpan={8} className="py-16 text-center text-text-quaternary">
                  <Loader2 className="mx-auto mb-2 size-6 animate-spin" />
                  {t('common.loading')}
                </td>
              </tr>
            ) : items.length === 0 ? (
              <tr>
                <td colSpan={8} className="py-16 text-center text-text-quaternary">
                  {error ? t('common.listUnavailable') : t('shiftRecords.empty')}
                </td>
              </tr>
            ) : (
              items.map((row) => (
                <tr
                  key={row.order_id}
                  data-selected={selected.has(row.order_id) ? 'true' : undefined}
                  className="border-b border-border-quaternary"
                >
                  <td className="py-3 pr-2">
                    <Checkbox checked={selected.has(row.order_id)} onCheckedChange={() => toggleRow(row.order_id)} />
                  </td>
                  <td className="py-3 pr-4 font-medium text-text-primary">{row.trip_code}</td>
                  <td className="py-3 pr-4">
                    <StatusTag
                      label={t(`shiftRecords.executionStatus.${executionLabelKey(row)}`)}
                      style={EXECUTION_TAG_STYLE[executionDisplayKey(row)]}
                    />
                  </td>
                  <td className="py-3 pr-4 text-text-secondary">{translateRouteLabel(row.route_label, t, i18n.language)}</td>
                  <td className="py-3 pr-4 text-text-secondary">{row.vehicle_code}</td>
                  <td className="py-3 pr-4 font-mono text-text-tertiary"><DateTimeCell value={row.depart_time} /></td>
                  <td className="py-3 pr-4 font-mono text-text-tertiary"><DateTimeCell value={row.end_time} /></td>
                  <td className="py-3">
                    <IconButton size="small" hierarchy="subordinate" variant="standard" onPress={() => onOpenDetail(row.order_id)} title={t('shiftRecords.drivingCapability')} label={t('shiftRecords.drivingCapability')} icon={<MoreHorizontal />} />
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <footer className="flex shrink-0 items-center justify-center">
        <Pagination page={page} total={total} pageSize={PAGE_SIZE} onChange={setPage} />
      </footer>
      </div>
    </div>
  );
}
