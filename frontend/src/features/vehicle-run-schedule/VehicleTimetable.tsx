import { memo, useLayoutEffect, useMemo, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { wallClock } from '../../lib/systemTime';
import type { VehicleOnlineMap } from '../vehicle-realtime/vehicleConnection';
import { DEVIATIONS, type RunCard } from './runScheduleData';
import { columnsFor, LANE_TEXT, type Arrival } from './vehicleArrivals';

const HOUR_MS = 3_600_000;
const VEHICLE_WIDTH = 104;
const ITEM_WIDTH = 46;

const pad2 = (value: number) => String(value).padStart(2, '0');

type RowProps = {
  code: string;
  offline: boolean;
  /** 每小時一格，順序同表頭 */
  hours: readonly (readonly Arrival[])[];
  columns: number;
  nowHour: number;
  now: number;
  describe: (card: RunCard) => string;
  onOpen: (card: RunCard) => void;
};

const VehicleRow = memo(function VehicleRow({ code, offline, hours, columns, nowHour, now, describe, onOpen }: RowProps) {
  const { t } = useTranslation();
  const next = nowHour < 0 ? undefined : hours.flat().find((item) => !item.cancelled && item.at >= now);
  return (
    <tr className="group">
      <th scope="row" className="sticky left-0 z-10 border-b border-r border-border-quaternary bg-surface-primary px-3 py-2.5 text-left align-top">
        <span className="block text-body-s-bold text-text-primary">{code}</span>
        {offline ? <span className="block text-body-xs text-status-warning-emphasis">{t('common.commLost')}</span> : null}
      </th>
      {hours.map((items, hour) => (
        <td
          key={hour}
          className={`border-b border-r border-border-quaternary p-2 align-top group-hover:bg-surface-gray-light ${hour === nowHour ? 'bg-surface-theme-light' : ''}`}
        >
          <div className="grid gap-y-1" style={{ gridTemplateColumns: `repeat(${columns}, ${ITEM_WIDTH}px)` }}>
            {items.map((item) => {
              const { card, at, lane, place, cancelled } = item;
              const abnormal = !cancelled && card.flags.some((flag) => DEVIATIONS.has(flag));
              const past = nowHour >= 0 && at < now;
              return (
                // 一頁上千格，高度不到 34，不用 Button 元件
                <button
                  key={card.id}
                  type="button"
                  title={describe(card)}
                  onClick={() => onOpen(card)}
                  className={[
                    'flex flex-col items-center rounded-md py-0.5 hover:bg-surface-secondary',
                    item === next ? 'bg-surface-secondary ring-1 ring-border-theme' : '',
                    cancelled ? 'line-through' : '',
                    cancelled || (past && !abnormal) ? 'opacity-50' : '',
                  ].join(' ')}
                >
                  <span className={`text-body-m-bold tabular-nums ${abnormal ? 'text-status-error-emphasis' : 'text-text-primary'}`}>
                    {pad2(wallClock(at).getMinutes())}
                  </span>
                  <span className={`text-body-xs ${LANE_TEXT[lane]}`}>{place ?? '—'}</span>
                </button>
              );
            })}
          </div>
        </td>
      ))}
    </tr>
  );
});

/** 以車為主的清單：直的是車、橫的是小時，格子裡是幾分到哪一點 */
export function VehicleTimetable(props: {
  start: number;
  end: number;
  now: number;
  vehicles: readonly string[];
  arrivals: readonly Arrival[];
  online: VehicleOnlineMap | null;
  describe: (card: RunCard) => string;
  onOpen: (card: RunCard) => void;
}) {
  const { t } = useTranslation();
  const { start, end, now, vehicles, arrivals } = props;
  const scrollRef = useRef<HTMLDivElement>(null);
  const hourCount = Math.ceil((end - start) / HOUR_MS);
  const nowHour = now >= start && now < end ? Math.floor((now - start) / HOUR_MS) : -1;

  const { rows, columns } = useMemo(() => {
    const byVehicle = new Map(vehicles.map((code) => [code, Array.from({ length: hourCount }, (): Arrival[] => [])]));
    for (const item of arrivals) byVehicle.get(item.card.vehicle)?.[Math.floor((item.at - start) / HOUR_MS)]?.push(item);
    const most = Math.max(0, ...[...byVehicle.values()].flat().map((items) => items.length));
    return { rows: byVehicle, columns: columnsFor(most) };
  }, [vehicles, arrivals, start, hourCount]);

  // 打開、換班表、改勾選（欄寬會變）時，把現在這一小時放到最左邊；時間往前走不打斷正在看的位置
  const nowHourRef = useRef(nowHour);
  useLayoutEffect(() => {
    nowHourRef.current = nowHour;
  }, [nowHour]);
  useLayoutEffect(() => {
    const box = scrollRef.current;
    const head = box?.querySelector<HTMLElement>(`[data-hour="${nowHourRef.current}"]`);
    if (box && head) box.scrollLeft = head.offsetLeft - VEHICLE_WIDTH;
  }, [columns]);

  return (
    <div ref={scrollRef} className="relative min-h-0 flex-1 overflow-auto rounded-lg border border-border-quaternary bg-surface-primary">
      <table className="border-separate border-spacing-0">
        <thead>
          <tr className="text-left text-body-s-bold tabular-nums text-text-secondary">
            <th scope="col" className="sticky left-0 top-0 z-30 border-b border-r border-border-quaternary bg-surface-primary px-3 py-2" style={{ minWidth: VEHICLE_WIDTH }}>
              {t('vehicleRunSchedule.list.vehicleHeader')}
            </th>
            {Array.from({ length: hourCount }, (_, hour) => {
              const local = wallClock(start + hour * HOUR_MS);
              const dated = hour === 0 || local.getHours() === 0;
              return (
                <th
                  key={hour}
                  scope="col"
                  data-hour={hour}
                  aria-current={hour === nowHour ? 'time' : undefined}
                  className={`sticky top-0 z-20 whitespace-nowrap border-b border-r border-border-quaternary bg-surface-primary px-3 py-2 ${hour === nowHour ? 'text-text-theme' : ''}`}
                >
                  {pad2(local.getHours())}
                  {dated ? <span className="ml-2 text-body-xs text-text-tertiary">{`${local.getMonth() + 1}/${local.getDate()}`}</span> : null}
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody>
          {vehicles.map((code) => (
            <VehicleRow
              key={code}
              code={code}
              offline={props.online?.get(code) === false}
              hours={rows.get(code)!}
              columns={columns}
              nowHour={nowHour}
              now={now}
              describe={props.describe}
              onOpen={props.onOpen}
            />
          ))}
        </tbody>
      </table>
    </div>
  );
}
