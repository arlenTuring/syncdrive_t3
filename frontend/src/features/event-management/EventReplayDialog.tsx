import { Film } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import '../../components/ensureAuthLogsI18n';
import { isEnglishLocale } from '../access-control/translateAccessDisplay';
import { Dialog, ErrorLine, GhostButton } from '../media-groups/dialogs';
import { formatDateTime } from '../event-log-shared/time';
import { resolveRange } from '../vehicle-run-history/api';
import type { Resolved } from '../vehicle-run-history/queryConditions';
import { ReplayStage } from '../vehicle-run-history/RunHistoryPage';
import { videoApi, type Manifest } from '../video/api';
import { SegmentFollower } from '../video/SegmentFollower';
import { openVideoHistory } from '../video/history-link';
import { fetchPlayback, type Playback } from './api';
import { Button } from '../../components/ui';
import { translateEventError, translateEventTypeName } from './translateEventDisplay';

/**
 * 事件回放：固定該事件與該載具，事件前 30 秒到後 30 秒。
 *
 * 左側沿用運行管理紀錄的回放（地圖高亮該車、逐幀只走該車、不換車、不拿即時位置填補）。
 * 右側事件影像用歷史影像的同一套播放服務，跟著左側的時間游標對齊（同一絕對時間軸）；
 * 影像來源以「當時」綁定這台車的來源版本為準，不用現在的標籤位置推定。
 */
export function EventReplayDialog({ id, onClose, onOpenHistory }: { id: string; onClose: () => void; onOpenHistory?: () => void }) {
  const { t, i18n } = useTranslation();
  const [playback, setPlayback] = useState<Playback | null>(null);
  const [resolved, setResolved] = useState<Resolved | null>(null);
  const [error, setError] = useState('');
  const [panelSlot, setPanelSlot] = useState<HTMLDivElement | null>(null);
  const [manifests, setManifests] = useState<Manifest[] | null>(null);
  const [videoError, setVideoError] = useState('');
  const [clock, setClock] = useState<{ t: number | null; playing: boolean; speed: number }>({ t: null, playing: false, speed: 1 });
  const [drift, setDrift] = useState<number | null>(null);
  const onClock = useCallback((c: { t: number | null; playing: boolean; speed: number }) => setClock(c), []);

  useEffect(() => {
    const controller = new AbortController();
    void (async () => {
      try {
        const pb = await fetchPlayback(id, controller.signal);
        setPlayback(pb);
        if (pb.permissions.video && pb.event.vehicleCode) {
          // 以當時的來源版本找這台車的影像
          // 只用安全來源摘要（含已刪除但仍有錄影的來源），不需要來源連線權限
          void videoApi.sourceOptions(true).then(async ({ items: sources }) => {
            const ids = sources.map((s) => s.id).slice(0, 12);
            if (!ids.length) return setManifests([]);
            const avail = await videoApi.availability(ids, pb.window.from, pb.window.to);
            const matched = avail.sources.filter((s) => s.revisions.some((r) => r.vehicleCode === pb.event.vehicleCode)).map((s) => s.sourceId).slice(0, 4);
            if (!matched.length) return setManifests([]);
            const session = await videoApi.playback({ sourceIds: matched, from: pb.window.from, to: pb.window.to });
            setManifests(await Promise.all(session.sessions.map((s) => videoApi.manifest(s.manifestUrl))));
          }).catch((reason: Error) => !controller.signal.aborted && setVideoError(reason.message));
        }
        if (!pb.vehicle || !pb.permissions.trajectory) return;
        const value = await resolveRange(
          { vehicleId: pb.vehicle.id, from: new Date(pb.window.from).toISOString(), to: new Date(pb.window.to).toISOString(), tz: pb.timeZone },
          controller.signal,
        );
        setResolved({ id: `event:${id}`, kind: 'range', value });
      } catch (reason) {
        if (!controller.signal.aborted) setError((reason as Error).message);
      }
    })();
    return () => controller.abort();
  }, [id]);

  const tz = playback?.timeZone ?? 'Asia/Taipei';
  const dot = isEnglishLocale(i18n.language) ? ' · ' : '・';
  const openHistory = () => {
    if (!playback) return;
    openVideoHistory({ from: playback.window.from, to: playback.window.to, vehicleCode: playback.event.vehicleCode, sourceIds: manifests?.map((m) => m.sourceId), at: playback.window.from, eventId: playback.event.id });
    onOpenHistory?.();
    onClose();
  };
  return (
    <Dialog title={t('eventLog.replay.title')} width="max-w-[min(96vw,1600px)]" onClose={onClose} footer={<GhostButton onClick={onClose}>{t('eventLog.shared.close')}</GhostButton>}>
      {playback ? (
        <p className="mb-3 text-body-s text-text-secondary">
          {translateEventTypeName(playback.event.eventLabel, playback.event.eventCode, i18n.language)}
          {dot}
          {playback.vehicle?.displayName ?? playback.event.vehicleCode ?? t('eventLog.replay.nonVehicleEvent')}
          {dot}
          {t('eventLog.replay.eventTimePrefix', { time: formatDateTime(playback.event.occurredAt, tz) })}
          <span className="ml-2 text-text-quaternary">
            {t('eventLog.replay.windowSummary', {
              from: formatDateTime(playback.window.from, tz),
              to: formatDateTime(playback.window.to, tz),
              before: playback.window.beforeMs / 1000,
              after: playback.window.afterMs / 1000,
            })}
          </span>
          {playback.event.occurredAtValid === false ? <span className="ml-2 text-status-warning">{t('eventLog.replay.receivedTimeFallback')}</span> : null}
        </p>
      ) : null}
      {error ? <ErrorLine text={t('eventLog.replay.loadFailed', { error: translateEventError(error, i18n.language) })} /> : null}
      <div className="grid h-[70vh] min-h-0 gap-3 lg:grid-cols-[minmax(0,1.6fr)_minmax(320px,1fr)]">
        <section className="relative flex min-h-0 flex-col overflow-hidden rounded-xl border border-border-quaternary bg-surface-sub-background">
          {!playback ? (
            <p className="m-auto text-text-quaternary">{t('eventLog.shared.loading')}</p>
          ) : !playback.vehicle ? (
            <p className="m-auto text-text-tertiary">{t('eventLog.replay.noVehicleTrajectory')}</p>
          ) : !playback.permissions.trajectory ? (
            <p className="m-auto text-text-tertiary">{t('eventLog.replay.noTrajectoryPermission')}</p>
          ) : (
            <ReplayStage key={resolved?.id ?? 'pending'} resolved={resolved} panelSlot={panelSlot} onClock={onClock} />
          )}
        </section>
        <aside className="flex min-h-0 flex-col gap-3">
          <section className="rounded-xl border border-border-quaternary bg-surface-primary p-3">
            <div className="mb-2 flex items-center gap-2">
              <h3 className="text-body-m-bold">{t('eventLog.replay.eventVideo')}</h3>
              {drift !== null ? <span className="text-body-xs text-text-quaternary">{t('eventLog.replay.driftLabel', { drift })}</span> : null}
              {playback?.permissions.video && playback.event.vehicleCode ? (
                <Button variant="text" className="ml-auto" onPress={openHistory} leadingIcon={<Film />}>{t('eventLog.replay.openVideoHistory')}</Button>
              ) : null}
            </div>
            {!playback ? null : !playback.permissions.video ? (
              <p className="text-body-s text-text-tertiary">{t('eventLog.replay.noVideoPermission')}</p>
            ) : !playback.event.vehicleCode ? (
              <p className="text-body-s text-text-tertiary">{t('eventLog.replay.nonVehicleNoVideo')}</p>
            ) : videoError ? (
              <p className="text-body-s text-status-error-emphasis">{t('eventLog.replay.videoQueryFailed', { error: translateEventError(videoError, i18n.language) })}</p>
            ) : manifests === null ? (
              <p className="text-body-s text-text-quaternary">{t('eventLog.replay.queryingVideo')}</p>
            ) : !manifests.length ? (
              <p className="text-body-s text-text-tertiary">{t('eventLog.replay.noBoundVideoSource', { code: playback.event.vehicleCode })}</p>
            ) : (
              <div className="space-y-2">
                {manifests.map((m, i) => (
                  <div key={m.sourceId}>
                    <div className="mb-1 text-body-xs text-text-tertiary">{m.name}</div>
                    <div className="aspect-video overflow-hidden rounded-lg">
                      <SegmentFollower manifest={m} cursor={clock.t ?? playback.window.from} playing={clock.playing} speed={clock.speed} onDrift={i === 0 ? setDrift : undefined} />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
          <div ref={setPanelSlot} className="min-h-0 flex-1 overflow-auto rounded-xl border border-border-quaternary bg-surface-primary" aria-label={t('eventLog.replay.vehicleDataAria')} />
        </aside>
      </div>
    </Dialog>
  );
}
