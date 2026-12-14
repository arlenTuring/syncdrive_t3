import { ArrowLeft, SlidersHorizontal } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { VEHICLE_DOORS, type ControlMode } from '../constants';
import { fetchVehicleStopDwellSeconds } from '../fetchVehicleStopDwell';
import type { PsdDoorTile } from '../loadPsdSources';
import {
  leafByUiId,
  visualFromDoorMqtt,
  type PsdDoorMqttPayload,
  type VehicleDoorMqttPayload,
} from '../mapDoorMqtt';
import { DockTimeDialog } from './DockTimeDialog';
import { DoorMonitorCard, type DoorCommandFeedback, type DoorKind, type DoorMonitorState } from './DoorMonitorCard';
import { sendDoorCommand, waitDoorCommandAck } from '../doorCommandApi';
import { Button, IconButton } from '../../../components/ui';

function bodyVisualKey(
  visual: ReturnType<typeof visualFromDoorMqtt>['visual'],
): 'open' | 'closing' | 'opening' | 'alarm' | 'offline' | 'closed' {
  if (visual === 'open') return 'open';
  if (visual === 'closing') return 'closing';
  if (visual === 'opening') return 'opening';
  if (visual === 'alarm') return 'alarm';
  if (visual === 'offline') return 'offline';
  return 'closed';
}

export function DoorDetailPage({
  kind,
  title,
  vehicleCode,
  doors,
  liveVehicle,
  livePsd,
  onBack,
}: {
  kind: DoorKind;
  title: string;
  vehicleCode?: string;
  doors?: PsdDoorTile[];
  liveVehicle?: VehicleDoorMqttPayload;
  livePsd?: Map<string, PsdDoorMqttPayload>;
  onBack: () => void;
}) {
  const { t, i18n } = useTranslation();
  const [modes, setModes] = useState<Record<string, ControlMode>>({});
  const [latencies, setLatencies] = useState<Record<string, string>>({});
  const [arrivalSeconds, setArrivalSeconds] = useState<number | null>(null);
  const [dwellLoading, setDwellLoading] = useState(kind === 'vehicle');
  const [dockDialog, setDockDialog] = useState(false);

  useEffect(() => {
    if (kind !== 'vehicle') return;
    const code = vehicleCode ?? title;
    let cancelled = false;
    setDwellLoading(true);
    void fetchVehicleStopDwellSeconds(code)
      .then((result) => {
        if (cancelled) return;
        setArrivalSeconds(result.seconds);
      })
      .finally(() => {
        if (!cancelled) setDwellLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [kind, vehicleCode, title]);

  const items = useMemo<DoorMonitorState[]>(() => {
    if (kind === 'vehicle') {
      return VEHICLE_DOORS.map((door) => {
        const base: DoorMonitorState = {
          id: door.id,
          label: t(`psdControl.doors.${door.id}`),
          mode: modes[door.id] ?? 'auto',
          latency: latencies[door.id] ?? '—',
          bodyStatus: t('psdControl.status.noData'),
          connection: t('psdControl.notConnected'),
          opening: '—',
          autoLock: '—',
          antiPinch: '—',
          speed: '—',
          videoUrl: null,
        };
        if (!liveVehicle) return base;
        const leaf = leafByUiId(liveVehicle, door.id);
        const visual = visualFromDoorMqtt(leaf?.motion, leaf?.open_percent, {
          displayState: leaf?.display_state,
          connection: liveVehicle.connection,
          alarm: leaf?.alarm,
        });
        const pct = Number(leaf?.open_percent);
        return {
          ...base,
          bodyStatus: t(`psdControl.bodyVisual.${bodyVisualKey(visual.visual)}`),
          connection:
            String(liveVehicle.connection ?? '').toUpperCase() === 'OFFLINE'
              ? t('psdControl.status.disconnected')
              : t('psdControl.status.connected'),
          opening: Number.isFinite(pct) ? `${Math.round(pct)} %` : base.opening,
          autoLock: leaf?.locked ? t('psdControl.status.locked') : t('psdControl.status.normal'),
          antiPinch:
            leaf?.anti_pinch === 'FAULT'
              ? t('psdControl.status.abnormal')
              : t('psdControl.status.normal'),
          speed: `${(Number(liveVehicle.speed_mps ?? 0) * 3.6).toFixed(0)} km/h`,
        };
      });
    }
    return (doors ?? []).map((door) => {
      const label = door.customName ?? (door.id ? t('psdControl.gateWithId', { id: door.id }) : t('psdControl.tabPlatform'));
      const base: DoorMonitorState = {
        id: door.id,
        mqttId: door.mqttId,
        label,
        mode: modes[door.id] ?? 'auto',
        latency: latencies[door.id] ?? '—',
        bodyStatus: t('psdControl.status.noData'),
        connection: t('psdControl.notConnected'),
        opening: '—',
        autoLock: '—',
        antiPinch: '—',
        alignment: '—',
        videoUrl: null,
      };
      const live = livePsd?.get(door.id) ?? (door.mqttId ? livePsd?.get(door.mqttId) : undefined);
      if (!live) return base;
      const visual = visualFromDoorMqtt(live.motion, live.open_percent, {
        displayState: live.display_state,
        connection: live.connection,
        alignment: live.alignment,
        alarm: live.alarm,
      });
      const pct = Number(live.open_percent);
      return {
        ...base,
        bodyStatus: t(`psdControl.bodyVisual.${bodyVisualKey(visual.visual)}`),
        connection:
          String(live.connection ?? '').toUpperCase() === 'OFFLINE'
            ? t('psdControl.status.disconnected')
            : t('psdControl.status.connected'),
        opening: Number.isFinite(pct) ? `${Math.round(pct)} %` : base.opening,
        autoLock: live.locked ? t('psdControl.status.locked') : t('psdControl.status.normal'),
        antiPinch:
          live.anti_pinch === 'FAULT'
            ? t('psdControl.status.abnormal')
            : t('psdControl.status.normal'),
        alignment:
          live.alignment === 'MISALIGNED'
            ? t('psdControl.status.misaligned')
            : t('psdControl.status.aligned'),
      };
    });
  }, [kind, doors, liveVehicle, livePsd, modes, latencies, t]);

  const [feedback, setFeedback] = useState<Record<string, DoorCommandFeedback>>({});
  const [busyDoor, setBusyDoor] = useState<string | null>(null);

  const runDoorCommand = async (doorId: string, action: 'open' | 'close') => {
    const code = vehicleCode ?? title;
    setBusyDoor(doorId);
    setFeedback((prev) => ({ ...prev, [doorId]: { tone: 'pending', text: t('psdControl.command.sending') } }));
    try {
      const commandId = await sendDoorCommand(code, action === 'open' ? 'OPEN' : 'CLOSE', doorId.toUpperCase());
      const status = await waitDoorCommandAck(commandId);
      let next: DoorCommandFeedback;
      if (!status) next = { tone: 'error', text: t('psdControl.command.timeout') };
      else if (status.ack_status === 'REJECTED') {
        const reasonKey = `psdControl.command.reasons.${status.ack_reason ?? ''}`;
        const reason = i18n.exists(reasonKey) ? t(reasonKey) : status.ack_reason ?? '—';
        next = { tone: 'error', text: t('psdControl.command.rejected', { reason }) };
      } else next = { tone: 'success', text: t('psdControl.command.accepted') };
      setFeedback((prev) => ({ ...prev, [doorId]: next }));
      if (status?.latency_ms != null) {
        const latency = `${(status.latency_ms / 1000).toFixed(2)}s`;
        setLatencies((prev) => ({ ...prev, [doorId]: latency }));
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      setFeedback((prev) => ({ ...prev, [doorId]: { tone: 'error', text: t('psdControl.command.failed', { message }) } }));
    } finally {
      setBusyDoor(null);
    }
  };

  const setMode = (id: string, mode: ControlMode) => {
    setModes((prev) => ({ ...prev, [id]: mode }));
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col text-text-primary">
      <div className="flex h-11 shrink-0 items-center justify-between gap-4 px-4">
        {/* 返回與車號不縮；畫面窄時由右側的停靠時間文字截斷，避免左右疊在一起 */}
        <div className="flex shrink-0 items-center gap-2">
          <IconButton hierarchy="subordinate" variant="standard" onPress={onBack} label={t('psdControl.back')} icon={<ArrowLeft />} />
          <h2 className="truncate text-body-m font-normal tracking-[0.2px]">{title}</h2>
        </div>
        {kind === 'vehicle' ? (
          <div className="flex min-w-0 items-center gap-3">
            <p className="hidden min-w-0 truncate text-body-s text-text-primary sm:block">
              {dwellLoading
                ? t('psdControl.dwellLoading')
                : arrivalSeconds == null
                  ? t('psdControl.dwellNone')
                  : t('psdControl.dwellSeconds', { seconds: arrivalSeconds })}
            </p>
            <Button hierarchy="superior" variant="outlined" onPress={() => setDockDialog(true)} leadingIcon={<SlidersHorizontal />} className="shrink-0 whitespace-nowrap">{t('psdControl.editDockTime')}</Button>
          </div>
        ) : null}
      </div>

      {/* 照設計稿：兩欄，每張卡照內容長高（影像固定比例），不為了塞進一個畫面把影像壓扁；畫面矮時往下捲 */}
      <div className="grid min-h-0 flex-1 grid-cols-1 content-start gap-x-5 gap-y-8 overflow-auto px-4 pb-4 pt-2 md:grid-cols-2">
        {items.map((door) => (
          <DoorMonitorCard
            key={door.id}
            kind={kind}
            door={door}
            dwellSeconds={arrivalSeconds}
            onModeChange={(mode) => setMode(door.id, mode)}
            onAction={kind === 'vehicle' ? (action) => void runDoorCommand(door.id, action) : undefined}
            feedback={feedback[door.id] ?? null}
            busy={busyDoor === door.id}
          />
        ))}
      </div>

      {dockDialog ? (
        <DockTimeDialog
          vehicleCode={vehicleCode ?? title}
          onClose={() => setDockDialog(false)}
          onApply={(next) => {
            setArrivalSeconds(next);
            setDockDialog(false);
          }}
        />
      ) : null}
    </div>
  );
}
