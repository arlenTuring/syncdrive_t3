import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Dialog } from '../../components/ui';
import { useTranslation } from 'react-i18next';
import { AlertTriangle, Battery, Gauge, MapPin } from 'lucide-react';
import { MapPlatformCanvas } from '../dashboard/elements/MapPlatformLayer';
import { MapViewport } from '../degraded-operation/MapViewport';
import { resolveParsedMapForPlatform } from '../map-editor/utils/mapLibraryStorage';
import type { AreaVehicleLive } from '../map-editor/vehicles/types';
import { useMapVehicleModel } from '../vehicle-editor/model/useMapVehicleModel';
import type { VehicleRealtimeItem } from './types';
import { vehiclePhaseLabel } from './vehiclePhaseLabel';
import { getSystemTimeZone } from '../../i18n/LocaleBootstrap';

type Parsed = Awaited<ReturnType<typeof resolveParsedMapForPlatform>>;

export function VehicleLocationDialog({ item, fleet, onClose }: { item: VehicleRealtimeItem; fleet: VehicleRealtimeItem[]; onClose: () => void }) {
  const { t, i18n } = useTranslation();
  const [map, setMap] = useState<Parsed>(null);
  const [mapErrorKey, setMapErrorKey] = useState<'noMap' | 'mapNotFound' | 'mapLoadFailed' | null>(null);
  const model = useMapVehicleModel(item.mapId);

  useEffect(() => {
    let cancelled = false;
    setMap(null);
    setMapErrorKey(null);
    if (!item.mapId) {
      setMapErrorKey('noMap');
      return;
    }
    void resolveParsedMapForPlatform(item.mapId)
      .then((parsed) => {
        if (cancelled) return;
        if (!parsed) setMapErrorKey('mapNotFound');
        else setMap(parsed);
      })
      .catch(() => { if (!cancelled) setMapErrorKey('mapLoadFailed'); });
    return () => { cancelled = true; };
  }, [item.mapId]);

  const vehicles = useMemo<AreaVehicleLive[]>(() => fleet
    .filter((candidate) => candidate.mapId === item.mapId && candidate.location)
    .map((candidate) => ({
      areaId: candidate.location!.objectId ?? '',
      vehicleId: candidate.vehicleCode,
      xM: candidate.location!.x,
      yM: candidate.location!.y,
      payload: {
        ...(candidate.telemetry?.payload ?? {}),
        vehicle_code: candidate.vehicleCode,
        segment_label: candidate.location!.label,
        // 後端對這筆遙測的位置判定（站點／設施／軌道）：圖台據此讓停在格位的車以車身中心對齊格位
        location_kind: candidate.location!.kind,
        location_object_id: candidate.location!.objectId,
        __selected: candidate.vehicleCode === item.vehicleCode,
        local_pose: {
          ...((candidate.telemetry?.payload.local_pose as Record<string, unknown> | undefined) ?? {}),
          heading: candidate.location!.headingRad,
          position: { x: candidate.location!.x, y: candidate.location!.y, z: candidate.location!.z },
        },
      },
      topic: `snapshot/${candidate.vehicleCode}`,
      updatedAt: candidate.telemetry?.receivedAt ?? 0,
    })), [fleet, item.mapId, item.vehicleCode]);

  const tasks = Array.isArray(item.operation?.payload.task_group)
    ? item.operation.payload.task_group as Array<Record<string, unknown>>
    : [];
  const activeTasks = tasks.filter((task) => ['PENDING', 'IN_PROGRESS', 'FAILED'].includes(String(task.status)));
  const phase = vehiclePhaseLabel(item.operation?.payload.vehicle_phase, i18n.language) ?? '—';
  const trip = String(item.operation?.payload.trip_code ?? item.contractOrder?.tripCode ?? '—');
  const lastAt = Math.max(item.telemetry?.receivedAt ?? 0, item.operation?.receivedAt ?? 0, item.health?.receivedAt ?? 0);

  return (
    <Dialog
      title={item.displayName}
      description={item.vehicleCode}
      onClose={onClose}
      padded={false}
      widthClassName="w-[min(1450px,96vw)] max-w-none"
      heightClassName="h-[min(820px,92vh)]"
    >
        <div className="min-h-0 flex-1 bg-surface-sub-background p-4">
          <div className="h-full overflow-hidden rounded-xl border border-border-quaternary">
            {map && item.location ? (
              <MapViewport storageKey={`vehicle-realtime:${item.vehicleCode}`}>
                <MapPlatformCanvas
                  map={{ areas: map.areas, routes: map.routes ?? [], pixelSize: map.pixelSize, pixelOrigin: map.pixelOrigin }}
                  vehicles={vehicles}
                  liveById={{}}
                  tweenMs={1200}
                  orderStationsById={{}}
                  vehicleTemplate={model.template}
                />
              </MapViewport>
            ) : (
              <div className="flex h-full items-center justify-center text-text-tertiary">
                <AlertTriangle className="mr-2 size-5 text-status-warning" />
                {mapErrorKey ? t(`vehicleRealtime.dialog.${mapErrorKey}`) : (!item.location ? t('vehicleRealtime.dialog.noValidLocation') : t('vehicleRealtime.dialog.mapLoading'))}
              </div>
            )}
          </div>
        </div>
        <div className="grid shrink-0 grid-cols-2 gap-x-8 gap-y-3 border-t border-border-quaternary px-7 py-5 text-body-s md:grid-cols-3">
          <Info icon={<MapPin />} label={t('vehicleRealtime.dialog.currentLocation')} value={item.location?.label ?? (item.location ? `${item.location.x.toFixed(2)}, ${item.location.y.toFixed(2)}` : t('vehicleRealtime.status.unknown'))} />
          <Info label={t('vehicleRealtime.dialog.vehiclePhase')} value={phase} />
          <Info label={t('vehicleRealtime.dialog.contractStatus')} value={item.contractOrder?.status ?? t('vehicleRealtime.dialog.noActiveTask')} />
          <Info label={t('vehicleRealtime.dialog.currentTask')} value={activeTasks.length ? activeTasks.map((task) => t('vehicleRealtime.dialog.taskWithStatus', { name: String(task.task_name ?? task.task_id ?? t('vehicleRealtime.dialog.taskFallback')), status: String(task.status) })).join(t('common.listSeparator')) : t('vehicleRealtime.dialog.noActiveTask')} />
          <Info label={t('vehicleRealtime.dialog.currentTrip')} value={trip} />
          <Info icon={<Battery />} label={t('vehicleRealtime.dialog.battery')} value={item.batteryLevel == null ? t('vehicleRealtime.status.unknown') : `${Math.round(item.batteryLevel)}%`} />
          <Info icon={<Gauge />} label={t('vehicleRealtime.dialog.speed')} value={item.speedKph == null ? t('vehicleRealtime.status.unknown') : `${item.speedKph.toFixed(1)} km/h`} />
          <Info label={t('vehicleRealtime.dialog.connection')} value={item.connectionStatus === 'ONLINE' ? t('vehicleRealtime.connection.online') : item.connectionStatus === 'NO_DATA' ? t('vehicleRealtime.connection.noData') : t('vehicleRealtime.connection.offlineLastData')} />
          <Info label={t('vehicleRealtime.dialog.lastUpdated')} value={lastAt ? new Date(lastAt).toLocaleString(i18n.language.startsWith('en') ? 'en-US' : 'zh-TW', { timeZone: getSystemTimeZone() }) : '—'} />
        </div>
    </Dialog>
  );
}

function Info({ icon, label, value }: { icon?: ReactNode; label: string; value: string }) {
  return <div className="min-w-0"><span className="flex items-center gap-1 text-body-xs text-text-quaternary">{icon ? <span className="[&>svg]:size-3.5">{icon}</span> : null}{label}</span><span className="mt-0.5 block truncate text-text-primary" title={value}>{value}</span></div>;
}
