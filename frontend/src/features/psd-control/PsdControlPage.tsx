import { useEffect, useMemo, useState } from 'react';
import type { TFunction } from 'i18next';
import { useTranslation } from 'react-i18next';
import '../../i18n';
import { DoorLinkIndicator } from './components/DoorLinkIndicator';
import { DoorDetailPage } from './components/DoorDetailPage';
import type { DoorIndicatorModel } from './constants';
import { VEHICLE_DOORS } from './constants';
import {
  doorVisualStateFor,
  vehicleDoorStatesFromPayload,
  visualFromDoorMqtt,
} from './mapDoorMqtt';
import {
  listActiveMapPlatforms,
  listRegisteredVehicles,
  type PsdPlatformCard,
  type PsdVehicleCard,
} from './loadPsdSources';
import { useDoorBodyMqtt } from './useDoorBodyMqtt';
import { useVehicleOnline } from '../vehicle-realtime/vehicleConnection';
import { Tabs, tabPanelProps } from '../../components/ui';

type TabKey = 'vehicle' | 'platform';

type DetailView =
  | { kind: 'vehicle'; title: string; vehicleCode: string }
  | { kind: 'platform'; title: string; doors: PsdPlatformCard['doors'] };

function ControlCard({
  title,
  doors,
  doorStates,
  note,
  onOpen,
}: {
  title: string;
  doors: ReadonlyArray<{ id: string; label: string }>;
  doorStates?: Partial<Record<string, DoorIndicatorModel>>;
  /** 沒有任何回報時的說明（BUG-061：原本只列門名，看不出是沒資料） */
  note?: string;
  onOpen: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onOpen}
      className="w-full rounded-xl border border-border-quaternary bg-surface-popup px-6 py-5 text-left transition hover:border-border-tertiary hover:bg-surface-gray-light"
    >
      <p className="mb-5 text-center text-body-s-bold tracking-[0.5px] text-text-primary">{title}</p>
      <div className="flex items-start justify-between gap-3">
        {doors.map((door) => {
          const model = doorVisualStateFor(door.id, doorStates ?? {});
          return (
            <DoorLinkIndicator
              key={door.id}
              label={door.label}
              state={model.visual}
              openPercent={model.openPercent}
            />
          );
        })}
      </div>
      {note ? <p className="mt-4 text-center text-body-xs text-text-quaternary">{note}</p> : null}
    </button>
  );
}

function doorNote(isOnline: boolean | undefined, t: TFunction): string {
  if (isOnline === true) return t('psdControl.noReport.online');
  if (isOnline === false) return t('psdControl.noReport.offline');
  return t('psdControl.noReport.unknown');
}

export function PsdControlPage() {
  const { t } = useTranslation();
  const vehicleDoors = useMemo(
    () =>
      VEHICLE_DOORS.map((door) => ({
        id: door.id,
        label: t(`psdControl.doors.${door.id}`),
      })),
    [t],
  );
  const [tab, setTab] = useState<TabKey>('vehicle');
  const [vehicles, setVehicles] = useState<PsdVehicleCard[]>([]);
  const [vehicleLoading, setVehicleLoading] = useState(true);
  const [platforms, setPlatforms] = useState<PsdPlatformCard[]>([]);
  const [platformError, setPlatformError] = useState<string | null>(null);
  const [platformLoading, setPlatformLoading] = useState(true);
  const [detail, setDetail] = useState<DetailView | null>(null);
  const online = useVehicleOnline();

  useEffect(() => {
    let cancelled = false;
    setVehicleLoading(true);
    void listRegisteredVehicles()
      .then((items) => {
        if (!cancelled) setVehicles(items);
      })
      .finally(() => {
        if (!cancelled) setVehicleLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    setPlatformLoading(true);
    void listActiveMapPlatforms()
      .then((items) => {
        if (cancelled) return;
        setPlatforms(items);
        setPlatformError(null);
      })
      .catch((err) => {
        if (cancelled) return;
        setPlatforms([]);
        setPlatformError(err instanceof Error ? err.message : String(err));
      })
      .finally(() => {
        if (!cancelled) setPlatformLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const vehicleCodes = useMemo(() => vehicles.map((v) => v.label), [vehicles]);
  const psdIds = useMemo(() => {
    const ids = new Set<string>();
    for (const p of platforms) {
      for (const d of p.doors) {
        ids.add(d.id);
        if (d.mqttId) ids.add(d.mqttId);
      }
    }
    return [...ids];
  }, [platforms]);
  const { byVehicle, byPsd } = useDoorBodyMqtt(vehicleCodes, psdIds);

  if (detail?.kind === 'vehicle') {
    return (
      <DoorDetailPage
        kind="vehicle"
        title={detail.title}
        vehicleCode={detail.vehicleCode}
        liveVehicle={byVehicle.get(detail.vehicleCode)}
        onBack={() => setDetail(null)}
      />
    );
  }
  if (detail?.kind === 'platform') {
    return (
      <DoorDetailPage
        kind="platform"
        title={detail.title}
        doors={detail.doors}
        livePsd={byPsd}
        onBack={() => setDetail(null)}
      />
    );
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col text-text-primary">
      <Tabs idBase="psd-control" label={t('psdControl.tabsLabel')} className="shrink-0 border-b border-border-quaternary px-4" value={tab} onChange={setTab} items={[{ id: 'vehicle', label: t('psdControl.tabVehicle') }, { id: 'platform', label: t('psdControl.tabPlatform') }]} />

      <div {...tabPanelProps('psd-control', tab)} className="min-h-0 flex-1 overflow-auto px-6 py-5">
        {tab === 'vehicle' ? (
          vehicleLoading ? (
            <p className="py-16 text-center text-body-s text-text-quaternary">{t('psdControl.loadingVehicles')}</p>
          ) : vehicles.length === 0 ? (
            <p className="py-16 text-center text-body-s text-text-quaternary">{t('psdControl.emptyVehicles')}</p>
          ) : (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {vehicles.map((vehicle) => (
                <ControlCard
                  key={vehicle.id}
                  title={vehicle.label}
                  doors={vehicleDoors}
                  doorStates={vehicleDoorStatesFromPayload(byVehicle.get(vehicle.label))}
                  note={byVehicle.get(vehicle.label) ? undefined : doorNote(online?.get(vehicle.label), t)}
                  onOpen={() =>
                    setDetail({ kind: 'vehicle', title: vehicle.label, vehicleCode: vehicle.label })
                  }
                />
              ))}
            </div>
          )
        ) : platformLoading ? (
          <p className="py-16 text-center text-body-s text-text-quaternary">{t('psdControl.loadingPlatforms')}</p>
        ) : platformError ? (
          <p className="py-16 text-center text-body-s text-status-error-emphasis">{platformError}</p>
        ) : platforms.length === 0 ? (
          <p className="py-16 text-center text-body-s text-text-quaternary">{t('psdControl.emptyPlatforms')}</p>
        ) : (
          <div className="flex flex-col gap-4">
            {platforms.map((platform) => {
              const platformTitle = platform.rawName ?? t('psdControl.platformFallback');
              const localizedDoors = platform.doors.map((door) => ({
                ...door,
                label: door.customName ?? (door.id ? t('psdControl.gateWithId', { id: door.id }) : t('psdControl.tabPlatform')),
              }));
              return (
              <ControlCard
                key={platform.id}
                title={platformTitle}
                doors={localizedDoors}
                doorStates={Object.fromEntries(
                  platform.doors.map((door) => {
                    const live = byPsd.get(door.id) ?? (door.mqttId ? byPsd.get(door.mqttId) : undefined);
                    return [
                      door.id,
                      visualFromDoorMqtt(live?.motion, live?.open_percent, {
                        displayState: live?.display_state,
                        connection: live?.connection,
                        alignment: live?.alignment,
                        alarm: live?.alarm,
                      }),
                    ] as const;
                  }),
                )}
                note={platform.doors.some((door) => byPsd.get(door.id) ?? (door.mqttId ? byPsd.get(door.mqttId) : undefined)) ? undefined : t('psdControl.noReport.platform')}
                onOpen={() =>
                  setDetail({ kind: 'platform', title: platformTitle, doors: localizedDoors })
                }
              />
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
