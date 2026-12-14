import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Battery, ChevronDown, ChevronUp, LocateFixed, RefreshCw, Search } from 'lucide-react';
import type { VehicleSnapshotQuery } from './api';
import { resolveConnectionStatus } from './mergeVehicleState';
import { VehicleLocationDialog } from './VehicleLocationDialog';
import type { VehicleRealtimeItem } from './types';
import { useVehicleRealtime } from './useVehicleRealtime';
import { vehiclePhaseLabel } from './vehiclePhaseLabel';
import { Button, IconButton, Pagination, cn, fieldClass } from '../../components/ui';

const PAGE_SIZE = 10;

export function VehicleRealtimePage() {
  const { t, i18n } = useTranslation();
  const [draft, setDraft] = useState('');
  const [keyword, setKeyword] = useState('');
  const [page, setPage] = useState(1);
  const [sortBy, setSortBy] = useState<VehicleSnapshotQuery['sortBy']>('name');
  const [sortDirection, setSortDirection] = useState<'asc' | 'desc'>('asc');
  const [selectedCode, setSelectedCode] = useState<string | null>(null);
  const [now, setNow] = useState(Date.now);
  const query = useMemo(() => ({ keyword, page, pageSize: PAGE_SIZE, sortBy, sortDirection }), [keyword, page, sortBy, sortDirection]);
  const { response, fleet, loading, error, retry } = useVehicleRealtime(query);
  const selected = fleet?.items.find((item) => item.vehicleCode === selectedCode) ?? response?.items.find((item) => item.vehicleCode === selectedCode) ?? null;
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1_000);
    return () => window.clearInterval(timer);
  }, []);

  const search = () => { setKeyword(draft.trim()); setPage(1); };
  const reset = () => { setDraft(''); setKeyword(''); setPage(1); setSortBy('name'); setSortDirection('asc'); };
  const sort = (column: VehicleSnapshotQuery['sortBy']) => {
    if (sortBy === column) setSortDirection((value) => value === 'asc' ? 'desc' : 'asc');
    else { setSortBy(column); setSortDirection('asc'); }
    setPage(1);
  };

  return (
    <div className="flex h-full min-h-0 flex-col px-6 py-5 text-text-primary">
      <div className="flex shrink-0 flex-wrap items-center gap-3">
        <div className={cn(fieldClass({ fullWidth: false }), 'flex w-[280px] items-center text-text-tertiary')}>
          <Search className="mr-2 size-4" /><input value={draft} onChange={(e) => setDraft(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') search(); }} placeholder={t('vehicleRealtime.searchPlaceholder')} className={cn(fieldClass({ size: 'md', fullWidth: false }), 'min-w-0 flex-1')} />
        </div>
        <IconButton label={t('common.search')} hierarchy="subordinate" variant="tonal" icon={<Search />} onPress={search} />
        <Button hierarchy="subordinate" variant="outlined" leadingIcon={<RefreshCw />} onPress={reset}>{t('vehicleRealtime.reset')}</Button>
      </div>

      {error ? <div className="mt-5 flex items-center justify-between rounded-lg border border-border-danger-light bg-status-error-light px-4 py-3 text-body-s text-status-error-emphasis"><span>{error}</span><Button hierarchy="danger" variant="outlined" onPress={() => retry()}>{t('common.retry')}</Button></div> : null}

      <div className="mt-6 min-h-0 flex-1 overflow-auto">
        <table className="t3-table w-full min-w-[1050px] table-fixed text-left text-body-s">
          <thead className="sticky top-0 z-10 bg-surface-primary text-text-quaternary">
            <tr className="border-b border-border-quaternary">
              <Sortable label={t('vehicleRealtime.columns.name')} active={sortBy === 'name'} direction={sortDirection} onClick={() => sort('name')} />
              <Sortable label={t('vehicleRealtime.columns.speed')} active={sortBy === 'speed'} direction={sortDirection} onClick={() => sort('speed')} />
              <Sortable label={t('vehicleRealtime.columns.battery')} active={sortBy === 'battery'} direction={sortDirection} onClick={() => sort('battery')} />
              <Sortable label={t('vehicleRealtime.columns.connection')} active={sortBy === 'connection'} direction={sortDirection} onClick={() => sort('connection')} />
              <Sortable label={t('vehicleRealtime.columns.gear')} active={sortBy === 'gear'} direction={sortDirection} onClick={() => sort('gear')} />
              <th className="px-4 py-4 font-normal">{t('vehicleRealtime.columns.motion')}</th>
              <th className="w-20 px-4 py-4 text-center font-normal">{t('vehicleRealtime.columns.locate')}</th>
            </tr>
          </thead>
          <tbody>
            {response?.items.map((item) => {
              const connection = resolveConnectionStatus(item, now, response.offlineAfterMs);
              const phase = vehiclePhaseLabel(item.operation?.payload.vehicle_phase, i18n.language);
              /*
               * 離線的車不顯示即時速度、檔位、運動狀態（BUG-051：模擬器停了，清單仍寫「行駛中」）；
               * 電量是最後一次回報的值，標成最後回報、用次要顏色。
               */
              const offline = connection !== 'ONLINE';
              return <tr key={item.id} className="border-b border-border-quaternary hover:bg-link-standard">
                <td className="px-4 py-4 font-medium text-text-primary">{item.displayName}</td>
                <td className="px-4 py-4">{offline || item.speedKph == null ? '—' : `${item.speedKph.toFixed(1)} km/h`}</td>
                <td className="px-4 py-4">{offline
                  ? <span className="text-text-tertiary" title={t('vehicleRealtime.lastReportedHint')}>{item.batteryLevel == null ? '—' : t('vehicleRealtime.batteryLastReported', { pct: Math.round(item.batteryLevel) })}</span>
                  : <span className="inline-flex items-center gap-2"><Battery className={`size-4 ${item.batteryLevel != null && item.batteryLevel < 20 ? 'text-status-warning' : 'text-status-success'}`} />{item.batteryLevel == null ? '—' : `${Math.round(item.batteryLevel)}%`}</span>}</td>
                <td className="px-4 py-4"><Connection status={connection} /></td>
                <td className="px-4 py-4">{offline ? '—' : (item.gear ?? '—')}</td>
                <td className="px-4 py-4">{offline ? t('vehicleRealtime.status.offline') : (phase ?? (item.speedKph == null ? t('vehicleRealtime.motion.unknown') : item.speedKph === 0 ? t('vehicleRealtime.motion.stopped') : t('vehicleRealtime.motion.moving')))}</td>
                <td className="px-4 py-4 text-center"><IconButton label={t('vehicleRealtime.locateAria', { name: item.displayName })} hierarchy="subordinate" variant="standard" icon={<LocateFixed />} onPress={() => setSelectedCode(item.vehicleCode)} /></td>
              </tr>;
            })}
          </tbody>
        </table>
        {loading && !response ? <div className="flex h-48 items-center justify-center text-text-quaternary">{t('vehicleRealtime.loading')}</div> : null}
        {!loading && !error && response?.items.length === 0 ? <div className="flex h-48 items-center justify-center text-text-quaternary">{t('vehicleRealtime.empty')}</div> : null}
      </div>

      {response ? <div className="flex shrink-0 items-center justify-center gap-3 border-t border-border-quaternary pt-4 text-body-s text-text-tertiary"><Pagination page={response.pagination.page} total={response.pagination.total} pageSize={PAGE_SIZE} onChange={setPage} /><span>{t('vehicleRealtime.totalCount', { count: response.pagination.total })}</span></div> : null}

      {selected ? <VehicleLocationDialog item={{ ...selected, connectionStatus: resolveConnectionStatus(selected, now, fleet?.offlineAfterMs ?? response?.offlineAfterMs ?? 5000) }} fleet={fleet?.items ?? response?.items ?? []} onClose={() => setSelectedCode(null)} /> : null}
    </div>
  );
}

function Sortable({ label, active, direction, onClick }: { label: string; active: boolean; direction: 'asc' | 'desc'; onClick: () => void }) {
  return <th className="px-4 py-4 font-normal"><Button hierarchy="subordinate" variant="text" onPress={onClick} trailingIcon={active ? direction === 'asc' ? <ChevronUp /> : <ChevronDown /> : undefined}>{label}</Button></th>;
}

function Connection({ status }: { status: VehicleRealtimeItem['connectionStatus'] }) {
  const { t } = useTranslation();
  const text = status === 'ONLINE' ? t('vehicleRealtime.connection.online') : status === 'NO_DATA' ? t('vehicleRealtime.connection.noData') : t('vehicleRealtime.connection.offline');
  const classes = status === 'ONLINE' ? 'bg-status-success-light text-status-success' : status === 'NO_DATA' ? 'bg-surface-secondary text-text-tertiary' : 'bg-surface-secondary text-text-secondary';
  return <span className={`inline-flex items-center gap-2 rounded-lg px-3 py-1.5 ${classes}`}><span className={`size-1.5 rounded-full ${status === 'ONLINE' ? 'bg-status-success' : 'bg-status-inactive'}`} />{text}</span>;
}
