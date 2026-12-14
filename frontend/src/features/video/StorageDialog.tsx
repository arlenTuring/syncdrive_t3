import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../access-control/AuthContext';
import { Dialog, ErrorLine, GhostButton, PrimaryButton } from '../media-groups/dialogs';
import { formatDateTime } from '../event-log-shared/time';
import { formatBytes, translateVideoBackendText, videoApi, type Capabilities, type StorageStatus } from './api';
import { Checkbox, fieldClass, Radio } from '../../components/ui';

const GIB = 1024 ** 3;
const field = fieldClass({ size: 'md' });

/** 錄影儲存設定：保留天數、影片最大用量、最低剩餘容量、水位、儲存位置（本機／GCS）、高效率壓縮；顯示實際用量與預估可存天數 */
export function StorageDialog({ status, timeZone, onClose, onChanged }: { status: StorageStatus; timeZone: string; onClose: () => void; onChanged: (next: StorageStatus) => void }) {
  const { t } = useTranslation();
  const auth = useAuth();
  const p = status.policy;
  const [form, setForm] = useState({
    retentionDays: String(p.retentionDays),
    maxGiB: p.maxBytes ? (p.maxBytes / GIB).toFixed(1) : '',
    minFreeGiB: p.minFreeBytes !== null ? (p.minFreeBytes / GIB).toFixed(1) : '',
    high: String(p.highWatermarkPct),
    low: String(p.lowWatermarkPct),
    storageType: p.storageType,
    gcsBucket: p.gcsBucket ?? '',
    gcsPrefix: p.gcsPrefix ?? '',
    cacheGiB: p.localCacheMaxBytes ? (p.localCacheMaxBytes / GIB).toFixed(1) : '',
    minSavingPct: String(p.compression.minSavingPct),
    minVmaf: String(p.compression.minVmaf),
    compression: p.compression.enabled,
    codec: p.compression.codec,
    replaceOriginal: p.compression.replaceOriginal,
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [caps, setCaps] = useState<Capabilities | null>(null);
  const [capsError, setCapsError] = useState('');
  useEffect(() => {
    let cancelled = false;
    videoApi.capabilities().then(
      (next) => !cancelled && setCaps(next),
      (reason: Error) => !cancelled && setCapsError(reason.message),
    );
    return () => {
      cancelled = true;
    };
  }, []);
  const av1 = caps?.encoders.av1.includes('libsvtav1') ?? false;
  const hevc = caps?.encoders.hevc.includes('libx265') ?? false;
  const canCompress = Boolean(caps?.vmaf && (av1 || hevc));
  const set = (patch: Partial<typeof form>) => setForm((f) => ({ ...f, ...patch }));

  const save = async () => {
    if (!auth.require('events.video.recording-manage')) return;
    setBusy(true);
    setError('');
    try {
      const next = await videoApi.updateStoragePolicy({
        expectedVersion: p.version,
        retentionDays: Number(form.retentionDays),
        maxBytes: form.maxGiB ? Math.round(Number(form.maxGiB) * GIB) : null,
        minFreeBytes: form.minFreeGiB ? Math.round(Number(form.minFreeGiB) * GIB) : null,
        highWatermarkPct: Number(form.high),
        lowWatermarkPct: Number(form.low),
        storageType: form.storageType,
        gcsBucket: form.gcsBucket || null,
        gcsPrefix: form.gcsPrefix || null,
        localCacheMaxBytes: form.cacheGiB ? Math.round(Number(form.cacheGiB) * GIB) : null,
        compression: { ...p.compression, enabled: form.compression, codec: form.codec, replaceOriginal: form.replaceOriginal, minSavingPct: Number(form.minSavingPct), minVmaf: Number(form.minVmaf) },
      });
      onChanged(next);
    } catch (reason) {
      setError(translateVideoBackendText((reason as Error).message));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog title={t('video.storageDialog.title')} width="max-w-3xl" onClose={busy ? undefined : onClose} footer={<><GhostButton onClick={onClose} disabled={busy}>{t('video.storageDialog.close')}</GhostButton><PrimaryButton onClick={() => void save()} disabled={busy}>{busy ? t('video.storageDialog.saving') : t('video.storageDialog.save')}</PrimaryButton></>}>
      <section className="grid grid-cols-2 gap-3 rounded-xl bg-surface-secondary p-4 text-body-s md:grid-cols-4">
        <div><div className="text-body-xs text-text-tertiary">{t('video.storageDialog.usedLabel')}</div><div>{t('video.storageDialog.usedValue', { used: formatBytes(status.usedBytes), allowed: formatBytes(status.allowedBytes), pct: status.usagePct })}</div></div>
        <div><div className="text-body-xs text-text-tertiary">{t('video.storageDialog.freeDiskLabel')}</div><div>{t('video.storageDialog.freeDiskValue', { free: formatBytes(status.freeBytes), minFree: formatBytes(status.minFreeBytes) })}</div></div>
        <div><div className="text-body-xs text-text-tertiary">{t('video.storageDialog.recordingSourcesLabel')}</div><div>{t('video.storageDialog.recordingSourcesValue', { count: status.recordingSources })}</div></div>
        <div><div className="text-body-xs text-text-tertiary">{t('video.storageDialog.estimatedDaysLabel')}</div><div>{status.estimatedDays !== null ? t('video.storageDialog.estimatedDaysValue', { days: status.estimatedDays }) : t('video.storageDialog.measuringCapacity')}</div></div>
        <div className="col-span-2"><div className="text-body-xs text-text-tertiary">{t('video.storageDialog.earliestPlaybackLabel')}</div><div>{status.earliestAvailableAt ? formatDateTime(status.earliestAvailableAt, timeZone) : t('video.storageDialog.noRecordingsYet')}</div></div>
        <div className="col-span-2"><div className="text-body-xs text-text-tertiary">{t('video.storageDialog.statusLabel')}</div><div className={status.paused ? 'text-status-warning' : 'text-status-success'}>{status.paused ? t('video.storageDialog.statusPaused', { reason: translateVideoBackendText(status.paused.reason) }) : t('video.storageDialog.statusNormal')}</div></div>
      </section>
      <p className="mt-2 text-body-xs text-text-quaternary">{t('video.storageDialog.policyPriorityHint')}</p>

      <section className="mt-4 grid grid-cols-2 gap-3 md:grid-cols-3">
        <label className="flex flex-col gap-1 text-body-xs text-text-tertiary">{t('video.storageDialog.retentionDaysLabel')}<input className={field} value={form.retentionDays} inputMode="numeric" onChange={(e) => set({ retentionDays: e.target.value.replace(/\D/g, '') })} /></label>
        <label className="flex flex-col gap-1 text-body-xs text-text-tertiary">{t('video.storageDialog.maxUsageGiBLabel', { autoBudget: formatBytes(p.autoBudgetBytes) })}<input className={field} value={form.maxGiB} onChange={(e) => set({ maxGiB: e.target.value })} /></label>
        <label className="flex flex-col gap-1 text-body-xs text-text-tertiary">{t('video.storageDialog.minFreeGiBLabel')}<input className={field} value={form.minFreeGiB} onChange={(e) => set({ minFreeGiB: e.target.value })} /></label>
        <label className="flex flex-col gap-1 text-body-xs text-text-tertiary">{t('video.storageDialog.highWatermarkLabel')}<input className={field} value={form.high} inputMode="numeric" onChange={(e) => set({ high: e.target.value.replace(/\D/g, '') })} /></label>
        <label className="flex flex-col gap-1 text-body-xs text-text-tertiary">{t('video.storageDialog.lowWatermarkLabel')}<input className={field} value={form.low} inputMode="numeric" onChange={(e) => set({ low: e.target.value.replace(/\D/g, '') })} /></label>
      </section>

      <details className="mt-5">
        <summary className="cursor-pointer text-body-s text-text-secondary">{t('video.storageDialog.advancedSummary')}</summary>
        <div className="mt-3 grid grid-cols-2 gap-3">
          <label className="flex items-center gap-2 text-body-s"><Radio name="video-storage-type" checked={form.storageType === 'local'} onChange={() => set({ storageType: 'local' })} />{t('video.storageDialog.localStorageRadio')}</label>
          <label className={`flex items-center gap-2 text-body-s ${caps && !caps.storage.gcs && p.storageType !== 'gcs' ? 'opacity-50' : ''}`}>
            <Radio name="video-storage-type" checked={form.storageType === 'gcs'} disabled={Boolean(caps && !caps.storage.gcs && p.storageType !== 'gcs')} onChange={() => set({ storageType: 'gcs' })} />
            <span>{t('video.storageDialog.gcsStorageRadio')}{caps && !caps.storage.gcs ? <span className="block text-body-xs text-text-quaternary">{t('video.storageDialog.noGcpIdentity')}</span> : null}</span>
          </label>
          {form.storageType === 'gcs' ? (
            <>
              {status.gcs ? (
                <p className={`col-span-2 rounded-lg px-3 py-2 text-body-xs ${status.gcs.ok ? 'bg-surface-secondary text-text-secondary' : 'bg-status-error-light text-status-error-emphasis'}`}>
                  {status.gcs.ok
                    ? t('video.storageDialog.gcsStatusSummary', {
                        segments: status.remoteSegments ?? 0,
                        storageClass: status.gcs.storageClass ?? t('video.unknown'),
                        versioning: status.gcs.versioning ? t('video.storageDialog.enabledShort') : t('video.storageDialog.disabledShort'),
                        softDelete: status.gcs.softDeleteDays ? t('video.storageDialog.softDeleteDaysNote', { days: status.gcs.softDeleteDays }) : t('video.storageDialog.disabledShort'),
                      })
                    : t('video.storageDialog.gcsReadFailed', { error: status.gcs.error })}
                </p>
              ) : null}
              <label className="flex flex-col gap-1 text-body-xs text-text-tertiary">{t('video.storageDialog.bucketLabel')}<input className={field} value={form.gcsBucket} onChange={(e) => set({ gcsBucket: e.target.value })} /></label>
              <label className="flex flex-col gap-1 text-body-xs text-text-tertiary">{t('video.storageDialog.pathPrefixLabel')}<input className={field} value={form.gcsPrefix} onChange={(e) => set({ gcsPrefix: e.target.value })} placeholder="vtms/recordings" /></label>
              <label className="flex flex-col gap-1 text-body-xs text-text-tertiary">{t('video.storageDialog.localCacheGiBLabel')}<input className={field} value={form.cacheGiB} onChange={(e) => set({ cacheGiB: e.target.value })} /></label>
              <p className="col-span-2 text-body-xs text-text-quaternary">{t('video.storageDialog.gcsUploadHint')}</p>
            </>
          ) : null}
          <label className={`col-span-2 flex items-start gap-2 text-body-s ${!canCompress && !form.compression ? 'opacity-50' : ''}`}>
            <Checkbox checked={form.compression} disabled={!canCompress && !form.compression} onCheckedChange={(compression) => set({ compression })} />
            <span>{t('video.storageDialog.bgCompressionLabel')}
              <span className="block text-body-xs text-text-quaternary">{t('video.storageDialog.bgCompressionHint')}</span>
              {caps && !canCompress ? <span className="block text-body-xs text-status-warning">{caps.vmaf ? t('video.storageDialog.noEncoderWarning') : t('video.storageDialog.noVmafWarning')}</span> : null}
              {capsError ? <span className="block text-body-xs text-text-quaternary">{t('video.storageDialog.capsDetectFailed', { error: capsError })}</span> : null}
            </span>
          </label>
          {status.compression ? (
            <p className="col-span-2 rounded-lg bg-surface-secondary px-3 py-2 text-body-xs text-text-secondary">
              {t('video.storageDialog.compressionStats7d', {
                kept: status.compression.kept,
                skipped: status.compression.skipped,
                failed: status.compression.failed,
                pending: status.compression.pending,
                saved: formatBytes(status.compression.savedBytes),
                avgVmaf: status.compression.avgVmaf !== null ? t('video.storageDialog.avgVmafSuffix', { vmaf: status.compression.avgVmaf }) : '',
              })}
            </p>
          ) : null}
          {form.compression ? (
            <>
              <label className={`flex items-center gap-2 text-body-s ${av1 ? '' : 'opacity-50'}`}><Radio name="video-codec" checked={form.codec === 'av1'} disabled={!av1} onChange={() => set({ codec: 'av1' })} />{t('video.storageDialog.av1CodecLabel')}</label>
              <label className={`flex items-center gap-2 text-body-s ${hevc ? '' : 'opacity-50'}`}><Radio name="video-codec" checked={form.codec === 'hevc'} disabled={!hevc} onChange={() => set({ codec: 'hevc' })} />{t('video.storageDialog.hevcCodecLabel')}</label>
              <label className="flex flex-col gap-1 text-body-xs text-text-tertiary">{t('video.storageDialog.minSavingPctLabel')}<input className={field} value={form.minSavingPct} inputMode="numeric" onChange={(e) => set({ minSavingPct: e.target.value.replace(/\D/g, '') })} /></label>
              <label className="flex flex-col gap-1 text-body-xs text-text-tertiary">{t('video.storageDialog.vmafThresholdLabel')}<input className={field} value={form.minVmaf} inputMode="numeric" onChange={(e) => set({ minVmaf: e.target.value.replace(/\D/g, '') })} /></label>
              <label className="col-span-2 flex items-start gap-2 text-body-s">
                <Checkbox checked={form.replaceOriginal} onCheckedChange={(replaceOriginal) => set({ replaceOriginal })} />
                <span>{t('video.storageDialog.replaceOriginalLabel')}<span className="block text-body-xs text-status-warning">{t('video.storageDialog.replaceOriginalWarning')}</span></span>
              </label>
            </>
          ) : null}
        </div>
      </details>
      {error ? <ErrorLine text={error} /> : null}
    </Dialog>
  );
}
