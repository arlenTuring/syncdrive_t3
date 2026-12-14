import { AlertTriangle } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Dialog, ErrorLine, GhostButton, PrimaryButton } from '../media-groups/dialogs';
import { deleteSchedule, getScheduleResults, type MediaSchedule, type ScheduleResult } from './api';
import { formatInZone } from './draft';

/** 刪除：只停止之後的播放；不刪媒體、分組、檔案與到期紀錄，也不對車端送停止指令 */
export function DeleteScheduleDialog({ schedule, onClose, onDeleted }: { schedule: MediaSchedule; onClose: () => void; onDeleted: () => void }) {
  const { t } = useTranslation();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const submit = async () => {
    setSaving(true);
    setError('');
    try {
      await deleteSchedule(schedule.id, schedule.version);
      onDeleted();
    } catch (reason) {
      setError((reason as Error).message);
      setSaving(false);
    }
  };
  return (
    <Dialog
      title={t('mediaSchedules.deleteTitle')}
      icon={<AlertTriangle className="mb-3 size-10 text-status-error" aria-hidden />}
      onClose={saving ? undefined : onClose}
      footer={
        <>
          <GhostButton onClick={onClose} disabled={saving}>{t('mediaGroups.cancel')}</GhostButton>
          <PrimaryButton danger disabled={saving} onClick={() => void submit()}>{saving ? t('mediaGroups.deleting') : t('mediaGroups.delete')}</PrimaryButton>
        </>
      }
    >
      <p className="text-headline-5 text-text-primary">{t('mediaSchedules.deleteConfirmHeading', { name: schedule.name })}</p>
      <ul className="mt-3 list-disc space-y-1 pl-5 text-body-s text-text-tertiary">
        <li>{t('mediaSchedules.deleteNote1')}</li>
        <li>{t('mediaSchedules.deleteNote2')}</li>
        <li>{t('mediaSchedules.deleteNote3')}</li>
      </ul>
      {error ? <ErrorLine text={error} /> : null}
    </Dialog>
  );
}

/** 最近的到期結果：只代表「到期判定與處理」，不是實際播放紀錄（車端沒有回報契約） */
export function ScheduleResultsDialog({ schedule, onClose }: { schedule: MediaSchedule; onClose: () => void }) {
  const { t, i18n } = useTranslation();
  const [items, setItems] = useState<ScheduleResult[] | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    void getScheduleResults(schedule.id)
      .then((result) => setItems(result.items))
      .catch((reason: Error) => setError(reason.message));
  }, [schedule.id]);
  const batchLabel = (status: string) => (i18n.exists(`mediaSchedules.batchStatus.${status}`) ? t(`mediaSchedules.batchStatus.${status}`) : status);
  const deliveryLabel = (status: string) => (i18n.exists(`mediaSchedules.deliveryStatus.${status}`) ? t(`mediaSchedules.deliveryStatus.${status}`) : status);
  return (
    <Dialog title={t('mediaSchedules.resultsTitle', { name: schedule.name })} width="max-w-3xl" onClose={onClose} footer={<GhostButton onClick={onClose}>{t('mediaSchedules.close')}</GhostButton>}>
      <p className="mb-4 rounded-xl bg-status-warning-light px-4 py-3 text-body-s text-status-warning">
        {t('mediaSchedules.resultsDisclaimer')}
      </p>
      {error ? <ErrorLine text={error} /> : !items ? <p className="py-10 text-center text-text-quaternary">{t('mediaGroups.loading')}</p> : !items.length ? <p className="py-10 text-center text-text-quaternary">{t('mediaSchedules.noResultsYet')}</p> : null}
      <ul className="space-y-3">
        {items?.map((batch) => (
          <li key={batch.id} className="rounded-xl bg-surface-secondary px-4 py-3">
            <div className="flex flex-wrap items-center gap-3">
              <span className="text-text-primary">{formatInZone(batch.scheduled_at, schedule.time_zone)}</span>
              <span className="text-body-s text-text-tertiary">{batchLabel(batch.status)}</span>
              {batch.detail.missed_count ? <span className="text-body-xs text-text-quaternary">{t('mediaSchedules.missedPointsCount', { count: batch.detail.missed_count })}</span> : null}
            </div>
            {batch.deliveries.length ? (
              <ul className="mt-2 space-y-1 text-body-s">
                {batch.deliveries.map((delivery) => (
                  <li key={delivery.vehicle_id} className="flex gap-3">
                    <span className="w-32 truncate text-text-primary" title={delivery.vehicle_code}>{delivery.vehicle_name}</span>
                    <span className="w-24 text-text-tertiary">{deliveryLabel(delivery.status)}</span>
                    <span className="min-w-0 flex-1 truncate text-text-quaternary" title={delivery.reason}>{delivery.reason}</span>
                  </li>
                ))}
              </ul>
            ) : null}
          </li>
        ))}
      </ul>
    </Dialog>
  );
}
