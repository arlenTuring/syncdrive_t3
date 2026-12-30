import { SiteSelect } from '../../components/SiteSelect';
import { ArrowUpDown, Plus, RotateCcw } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StatusTag } from '../../components/StatusTag';
import {
  EXECUTION_TAG_STYLE,
  translateExecutionStatusLabel,
  translateRouteLabel,
  type ExecutionStatusKey,
} from '../shift-records/types';
import { fetchDispatchDay, type DispatchBusinessKind, type DispatchDayItem } from './dispatchDayApi';
import { Button, DatePicker, Pagination } from '../../components/ui';
import { useAuth } from '../access-control/AuthContext';
import { openScheduledOrderCreate } from '../scheduled-orders/open-link';

const PAGE_SIZE = 20;
/** 看今天時每 30 秒重新讀一次，狀態跟著車端回報更新 */
const REFRESH_MS = 30_000;
const SELECT =
  'rounded-lg border border-border-quaternary bg-surface-primary px-3 py-2 text-body-s text-text-primary';

const BUSINESS_KINDS: DispatchBusinessKind[] = ['MAINLINE', 'TRANSITION', 'MAINTENANCE', 'TEST'];
const STATUS_KEYS: ExecutionStatusKey[] = [
  'pending',
  'running',
  'delayed',
  'fault_pending',
  'faulted',
  'cancelled',
  'completed',
];
const STATUS_ORDER: Record<ExecutionStatusKey, number> = {
  running: 0,
  delayed: 1,
  fault_pending: 2,
  pending: 3,
  faulted: 4,
  cancelled: 5,
  completed: 6,
};

type SortKey = 'planned_start' | 'vehicle_code' | 'status';
type SortDir = 'asc' | 'desc';

function ymdToDate(day: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day);
  return match ? new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3])) : null;
}

function dateToYmd(date: Date): string {
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${m}-${d}`;
}

/** 「HH:mm:ss – HH:mm:ss」；不在所選營運日的那一端加上月日（跨午夜的班次） */
function formatPlannedRange(depart: string | null, end: string | null, day: string | null): string {
  const part = (value: string) => {
    const [date, time] = value.split(' ');
    return date && date !== day ? `${date.slice(5)} ${time ?? ''}`.trim() : time ?? value;
  };
  if (!depart) return '—';
  return end ? `${part(depart)} – ${part(end)}` : part(depart);
}

function compareRows(a: DispatchDayItem, b: DispatchDayItem, key: SortKey, dir: SortDir): number {
  const sign = dir === 'asc' ? 1 : -1;
  if (key === 'status') return (STATUS_ORDER[a.execution_status] - STATUS_ORDER[b.execution_status]) * sign;
  if (key === 'vehicle_code') return a.vehicle_code.localeCompare(b.vehicle_code) * sign;
  return (Number(a.planned_start ?? 0) - Number(b.planned_start ?? 0)) * sign;
}

/**
 * 派遣調度管理（BUG-003）。
 *
 * 原本整頁是前端寫死的範例資料（D0954、2027.05.01…），建立、核准也只改瀏覽器裡的清單，
 * 不會派出任何車。現在列出營運日實際派出的訂單（調度引擎、人工下單都算），狀態跟著車端回報。
 * 人工派車照原本設計（排程訂單管理實作指示：不加核准主管）走排程訂單：「建立派遣」帶到排程訂單管理並打開建立表單。
 * 舊的建立、核准對話框（CreateDispatchDialog、DispatchReviewDialog）只改瀏覽器清單，沒有接上，保留程式不使用。
 */
export function DispatchSchedulingPage() {
  const { t, i18n } = useTranslation();
  // 人工派車照原本設計走排程訂單管理，不加主管核准（BUG-003）；兩種建立權限都能建排程
  const auth = useAuth();
  const canCreate =
    auth.can('service.scheduled-orders.view')
    && (auth.can('operations.dispatch.create') || auth.can('service.scheduled-orders.create'));
  const [day, setDay] = useState<string | null>(null);
  const [today, setToday] = useState<string | null>(null);
  const [rows, setRows] = useState<DispatchDayItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [kind, setKind] = useState<DispatchBusinessKind | 'all'>('all');
  const [status, setStatus] = useState<ExecutionStatusKey | 'all'>('all');
  const [vehicleCode, setVehicleCode] = useState('all');
  const [location, setLocation] = useState('all');
  const [page, setPage] = useState(1);
  const [sortKey, setSortKey] = useState<SortKey>('planned_start');
  const [sortDir, setSortDir] = useState<SortDir>('asc');

  const load = useCallback(async (target: string | null, quiet = false) => {
    if (!quiet) setLoading(true);
    try {
      const result = await fetchDispatchDay(target ?? undefined);
      setRows(result.items);
      setDay(result.day);
      setToday(result.today);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      if (!quiet) setRows([]);
    } finally {
      if (!quiet) setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load(null);
  }, [load]);

  const viewingToday = day != null && day === today;
  useEffect(() => {
    if (!viewingToday) return undefined;
    const timer = window.setInterval(() => void load(day, true), REFRESH_MS);
    return () => window.clearInterval(timer);
  }, [viewingToday, day, load]);

  const vehicles = useMemo(() => Array.from(new Set(rows.map((r) => r.vehicle_code))).sort(), [rows]);
  const locations = useMemo(
    () => Array.from(new Set(rows.map((r) => r.origin_name).filter((v): v is string => Boolean(v)))).sort(),
    [rows],
  );

  const filtered = useMemo(() => {
    const next = rows.filter((row) => {
      if (kind !== 'all' && row.business_kind !== kind) return false;
      if (status !== 'all' && row.execution_status !== status) return false;
      if (vehicleCode !== 'all' && row.vehicle_code !== vehicleCode) return false;
      if (location !== 'all' && row.origin_name !== location) return false;
      return true;
    });
    next.sort((a, b) => compareRows(a, b, sortKey, sortDir));
    return next;
  }, [rows, kind, status, vehicleCode, location, sortKey, sortDir]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const pageItems = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  useEffect(() => {
    if (page > totalPages) setPage(totalPages);
  }, [page, totalPages]);

  const toggleSort = (key: SortKey) => {
    if (sortKey === key) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
      return;
    }
    setSortKey(key);
    setSortDir('asc');
  };

  /** 營運日也是篩選條件，回到今天並重新讀取 */
  const resetFilters = () => {
    setKind('all');
    setStatus('all');
    setVehicleCode('all');
    setLocation('all');
    setPage(1);
    void load(null);
  };

  const setFilter = <T,>(setter: (value: T) => void) => (value: T) => {
    setter(value);
    setPage(1);
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col text-text-primary">
      <div className="flex flex-wrap items-center gap-3 border-b border-border-quaternary px-6 py-4">
        <div className="w-44">
          <DatePicker
            mode="date"
            ariaLabel={t('dispatchScheduling.operatingDay')}
            value={day ? ymdToDate(day) : null}
            onChange={(next) => {
              if (!(next instanceof Date)) return;
              setPage(1);
              void load(dateToYmd(next));
            }}
          />
        </div>
        <SiteSelect
          value={kind}
          onChange={(e) => setFilter(setKind)(e.target.value as DispatchBusinessKind | 'all')}
          className={SELECT}
          aria-label={t('dispatchScheduling.selectKind')}
        >
          <option value="all">{t('dispatchScheduling.selectKind')}</option>
          {BUSINESS_KINDS.map((key) => (
            <option key={key} value={key}>
              {t(`dispatchScheduling.kind.${key}`)}
            </option>
          ))}
        </SiteSelect>
        <SiteSelect
          value={status}
          onChange={(e) => setFilter(setStatus)(e.target.value as ExecutionStatusKey | 'all')}
          className={SELECT}
          aria-label={t('dispatchScheduling.selectStatus')}
        >
          <option value="all">{t('dispatchScheduling.selectStatus')}</option>
          {STATUS_KEYS.map((key) => (
            <option key={key} value={key}>
              {t(`dispatchScheduling.execStatus.${key}`)}
            </option>
          ))}
        </SiteSelect>
        <SiteSelect
          value={vehicleCode}
          onChange={(e) => setFilter(setVehicleCode)(e.target.value)}
          className={SELECT}
          aria-label={t('dispatchScheduling.selectVehicle')}
        >
          <option value="all">{t('dispatchScheduling.selectVehicle')}</option>
          {vehicles.map((code) => (
            <option key={code} value={code}>
              {code}
            </option>
          ))}
        </SiteSelect>
        <SiteSelect
          value={location}
          onChange={(e) => setFilter(setLocation)(e.target.value)}
          className={SELECT}
          aria-label={t('dispatchScheduling.selectLocation')}
        >
          <option value="all">{t('dispatchScheduling.selectLocation')}</option>
          {locations.map((loc) => (
            <option key={loc} value={loc}>
              {loc}
            </option>
          ))}
        </SiteSelect>
        <Button hierarchy="subordinate" variant="outlined" leadingIcon={<RotateCcw />} onPress={resetFilters} title={t('common.resetFiltersTitle')}>{t('common.resetFilters')}</Button>
        <p className="text-body-xs text-text-quaternary">
          {t('dispatchScheduling.count', { count: filtered.length, total: rows.length })}
        </p>
        {canCreate ? (
          <span className="ml-auto" title={t('dispatchScheduling.createViaScheduledOrders')}>
            <Button className="w-fit shrink-0" leadingIcon={<Plus />} onPress={openScheduledOrderCreate}>
              {t('dispatchScheduling.create')}
            </Button>
          </span>
        ) : null}
      </div>

      <div className="min-h-0 flex-1 overflow-auto px-6 py-2">
        <table className="t3-table w-full min-w-[960px] border-collapse text-body-s">
          <thead>
            <tr className="border-b border-border-quaternary text-left text-text-quaternary">
              <th className="py-3 pr-4 font-medium">{t('dispatchScheduling.columns.tripCode')}</th>
              <th className="py-3 pr-4 font-medium">{t('dispatchScheduling.columns.kind')}</th>
              <th className="py-3 pr-4 font-medium">{t('dispatchScheduling.columns.route')}</th>
              <SortHeader
                label={t('dispatchScheduling.columns.vehicle')}
                active={sortKey === 'vehicle_code'}
                onClick={() => toggleSort('vehicle_code')}
              />
              <SortHeader
                label={t('dispatchScheduling.columns.status')}
                active={sortKey === 'status'}
                onClick={() => toggleSort('status')}
              />
              <SortHeader
                label={t('dispatchScheduling.columns.plannedTime')}
                active={sortKey === 'planned_start'}
                onClick={() => toggleSort('planned_start')}
              />
            </tr>
          </thead>
          <tbody>
            {loading || error || pageItems.length === 0 ? (
              <tr>
                <td
                  colSpan={6}
                  className={`py-16 text-center ${error ? 'text-status-error-emphasis' : 'text-text-quaternary'}`}
                >
                  {loading
                    ? t('dispatchScheduling.loading')
                    : error
                      ? t('dispatchScheduling.loadFailed', { message: error })
                      : rows.length === 0
                        ? t('dispatchScheduling.emptyDay', { day: day ?? '' })
                        : t('dispatchScheduling.empty')}
                </td>
              </tr>
            ) : (
              pageItems.map((row) => (
                <tr key={row.order_id} className="border-b border-border-quaternary hover:bg-surface-primary">
                  <td className="py-3 pr-4 font-medium text-text-primary">{row.trip_code}</td>
                  <td className="py-3 pr-4 text-text-primary">
                    {row.business_kind ? t(`dispatchScheduling.kind.${row.business_kind}`) : '—'}
                  </td>
                  <td className="py-3 pr-4 text-text-secondary">
                    {translateRouteLabel(row.route_label, t, i18n.language) || row.origin_name || '—'}
                  </td>
                  <td className="py-3 pr-4 text-text-primary">{row.vehicle_code}</td>
                  <td className="py-3 pr-4">
                    <StatusTag
                      label={translateExecutionStatusLabel(row.execution_status, row.execution_status_label, t)}
                      style={EXECUTION_TAG_STYLE[row.execution_status]}
                    />
                  </td>
                  <td className="py-3 pr-4 font-mono text-text-tertiary">
                    {formatPlannedRange(row.depart_time, row.end_time, day)}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <footer className="flex items-center justify-center border-t border-border-quaternary px-6 py-4">
        <Pagination page={page} total={filtered.length} pageSize={PAGE_SIZE} onChange={setPage} />
      </footer>
    </div>
  );
}

function SortHeader({
  label,
  active,
  onClick,
}: {
  label: string;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <th className="py-3 pr-4 font-medium">
      <button
        type="button"
        onClick={onClick}
        className={`inline-flex items-center gap-1 ${
          active ? 'text-text-secondary' : 'text-text-quaternary hover:text-text-secondary'
        }`}
      >
        {label}
        <ArrowUpDown className="size-3.5 opacity-70" />
      </button>
    </th>
  );
}
