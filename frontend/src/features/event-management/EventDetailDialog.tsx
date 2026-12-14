import { Copy, PlayCircle } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import '../../components/ensureAuthLogsI18n';
import { isEnglishLocale, translateAccountDisplayName } from '../access-control/translateAccessDisplay';
import { translateRedactedValue } from '../log-management/translateLogDisplay';
import { Dialog, ErrorLine, GhostButton, Toast } from '../media-groups/dialogs';
import { Badge, DetailRow, JsonBlock } from '../event-log-shared/ui';
import { formatDateTime } from '../event-log-shared/time';
import { fetchEvent, type EventDetail } from './api';
import { Button } from '../../components/ui';
import {
  translateEventError,
  translateEventSummary,
  translateEventTypeName,
  translateSeverityLabel,
  translateSourceName,
  translateSourceTypeLabel,
} from './translateEventDisplay';

async function copyText(text: string) {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch { /* 使用退路 */ }
  try {
    const area = document.createElement('textarea');
    area.value = text;
    area.readOnly = true;
    area.style.cssText = 'position:fixed;opacity:0';
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand('copy');
    area.remove();
    return ok;
  } catch { return false; }
}

/**
 * 事件詳情（即時頁與紀錄頁共用，唯讀）。回報只在即時事件清單的「回報」進行；
 * 這裡開啟、查看或開回放都不會寫入回報或標記已讀。最上方先顯示處理紀錄摘要，再顯示事件原始資料。
 */
export function EventDetailDialog({ id, timeZone, refreshSignal = 0, onClose, onReplay }: { id: string; timeZone: string; refreshSignal?: number; onClose: () => void; onReplay: (id: string) => void }) {
  const { t, i18n } = useTranslation();
  const [event, setEvent] = useState<EventDetail | null>(null);
  const [loadError, setLoadError] = useState('');
  const [copyNotice, setCopyNotice] = useState<{ ok: boolean; id: number } | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    void fetchEvent(id, controller.signal)
      .then(setEvent)
      .catch((reason: Error) => !controller.signal.aborted && setLoadError(reason.message));
    return () => controller.abort();
  }, [id, refreshSignal]);
  useEffect(() => {
    if (!copyNotice) return undefined;
    const timer = window.setTimeout(() => setCopyNotice(null), 2500);
    return () => window.clearTimeout(timer);
  }, [copyNotice]);

  const fmt = (ms: number | null | undefined) => formatDateTime(ms, timeZone);
  const en = isEnglishLocale(i18n.language);
  const colon = en ? ': ' : '：';
  const dot = en ? ' · ' : '・';
  const openParen = en ? ' (' : '（';
  const closeParen = en ? ')' : '）';

  return <>
    <Dialog
      title={t('eventLog.detail.title')}
      width="max-w-3xl"
      onClose={onClose}
      footer={
        <>
          {event?.vehicleCode ? (
            <Button hierarchy="subordinate" variant="outlined" className="mr-auto" onPress={() => onReplay(event.id)} leadingIcon={<PlayCircle />}>
              {t('eventLog.detail.replayBtn')}
            </Button>
          ) : (
            <span className="mr-auto self-center text-body-xs text-text-quaternary">{event ? t('eventLog.detail.noVehicleReplay') : ''}</span>
          )}
          <GhostButton onClick={onClose}>{t('eventLog.shared.close')}</GhostButton>
        </>
      }
    >
      {loadError ? (
        <ErrorLine text={t('eventLog.detail.loadFailed', { error: translateEventError(loadError, i18n.language) })} />
      ) : !event ? (
        <p className="py-10 text-center text-text-quaternary">{t('eventLog.shared.loading')}</p>
      ) : (
        <div className="space-y-5">
          <section className="rounded-xl bg-surface-secondary p-4" aria-label={t('eventLog.detail.handlingRecord')}>
            <h3 className="text-body-m-bold">{t('eventLog.detail.handlingRecord')}</h3>
            {event.acknowledged ? (
              <div className="mt-2 space-y-1 text-body-s">
                <div>
                  <Badge tone="zinc">{t('eventLog.reportStatus.reported')}</Badge>
                  <span className="ml-2">
                    {event.acknowledgedByName ? translateAccountDisplayName(event.acknowledgedByName, i18n.language) : '—'}
                    {dot}
                    {event.acknowledgedAt ? fmt(event.acknowledgedAt) : t('eventLog.detail.reportedTimeMissing')}
                  </span>
                </div>
                <div className="text-text-secondary">
                  {t('eventLog.detail.reportNotePrefix', { note: event.acknowledgementNote || t('eventLog.detail.legacyNoteMissing') })}
                </div>
              </div>
            ) : (
              <div className="mt-2 text-body-s">
                <Badge tone="sky">{t('eventLog.reportStatus.unreported')}</Badge>
                <span className="ml-2 text-body-xs text-text-tertiary">{t('eventLog.detail.unreportedHint')}</span>
              </div>
            )}
            <p className="mt-2 text-body-xs text-text-quaternary">{t('eventLog.detail.reportDisclaimer')}</p>
          </section>
          <dl>
            <DetailRow label={t('eventLog.detail.eventId')}>
              <span className="inline-flex items-center gap-2">
                <span className="select-all font-mono">{event.id}</span>
                <Button hierarchy="subordinate" variant="text" aria-label={t('eventLog.detail.copyEventIdAria')} onPress={async () => { const ok = await copyText(event.id); setCopyNotice({ ok, id: Date.now() }); }} leadingIcon={<Copy />}>{t('eventLog.detail.copy')}</Button>
              </span>
            </DetailRow>
            <DetailRow label={t('eventLog.detail.sourceEventId')}>{event.eventId}</DetailRow>
            <DetailRow label={t('eventLog.detail.occurredAt')}>
              {fmt(event.occurredAt)}
              {event.occurredAtValid === false ? <span className="ml-2 text-body-xs text-status-warning">{t('eventLog.history.fallbackReceivedTimeHint')}</span> : event.occurredAtValid === null ? <span className="ml-2 text-body-xs text-text-quaternary">{t('eventLog.detail.legacyOccurredAtUnknown')}</span> : null}
            </DetailRow>
            <DetailRow label={t('eventLog.detail.receivedAt')}>{fmt(event.receivedAt)}</DetailRow>
            <DetailRow label={t('eventLog.detail.source')}>
              {translateSourceTypeLabel(event.sourceType, i18n.language)}{colon}{translateSourceName(event.sourceName, i18n.language) ?? event.sourceId ?? '—'}
              {event.origin === 'CENTER' ? <span className="ml-2 text-body-xs text-text-tertiary">{t('eventLog.detail.centerDerivedDetail')}</span> : null}
            </DetailRow>
            <DetailRow label={t('eventLog.detail.vehicleId')}>{event.vehicleCode ?? <span className="text-text-quaternary">{t('eventLog.shared.notApplicable')}</span>}</DetailRow>
            <DetailRow label={t('eventLog.detail.eventType')}>{translateEventTypeName(event.eventLabel, event.eventCode, i18n.language)}{openParen}{event.eventCode}{closeParen}</DetailRow>
            <DetailRow label={t('eventLog.detail.sop')}>
              {event.sop ? (
                <span className="space-y-1">
                  {event.sop.text ? <span className="block">{event.sop.text}</span> : null}
                  {event.sop.url ? <a href={event.sop.url} target="_blank" rel="noreferrer noopener" className="block break-all text-text-theme hover:underline">{event.sop.url}</a> : null}
                </span>
              ) : <span className="text-text-quaternary">{t('eventLog.detail.sopNotConfigured')}</span>}
            </DetailRow>
            <DetailRow label={t('eventLog.detail.severity')}>{translateSeverityLabel(event.severity, i18n.language)}</DetailRow>
            {event.recoveryStatus && event.recoveryStatus !== 'NOT_APPLICABLE' ? (
              <DetailRow label={t('eventLog.detail.serviceRecovery')}>
                {event.recoveryStatus === 'RECOVERED'
                  ? t('eventLog.detail.recoveredDetail', { time: fmt(event.recoveredAt ?? null) })
                  : t('eventLog.detail.notRecoveredDetail')}
              </DetailRow>
            ) : null}
            <DetailRow label={t('eventLog.detail.summary')}>{translateEventSummary(event.summary, i18n.language) || '—'}</DetailRow>
            <DetailRow label={t('eventLog.detail.eventContent')}>{translateEventSummary(event.detail, i18n.language) || '—'}</DetailRow>
            <DetailRow label={t('eventLog.detail.location')}><JsonBlock value={translateRedactedValue(event.location, i18n.language)} /></DetailRow>
            <DetailRow label={t('eventLog.detail.rawPayload')}><JsonBlock value={translateRedactedValue(event.params, i18n.language)} /></DetailRow>
            <DetailRow label={t('eventLog.detail.deviceRecovery')}>{t('eventLog.detail.deviceRecoveryUnknown')}</DetailRow>
          </dl>

          <section>
            <h3 className="mb-2 text-body-m-bold">{t('eventLog.detail.actionTrail')}</h3>
            {event.trail.length ? (
              <ul className="space-y-1 text-body-s">
                {event.trail.map((item) => (
                  <li key={item.id} className="text-text-secondary">
                    {fmt(item.at)}{dot}{item.operatorName ? translateAccountDisplayName(item.operatorName, i18n.language) : t('eventLog.detail.unknownUser')}{dot}{item.action === 'EVENT_ACKNOWLEDGE' ? t('eventLog.detail.actionReportEvent') : item.action}{dot}{item.result}
                    {item.note ? t('eventLog.detail.trailNotePrefix', { note: item.note }) : ''}
                    {item.sourceIp ? <span className="text-text-quaternary">{openParen}{item.sourceIp}{closeParen}</span> : null}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-body-s text-text-quaternary">{t('eventLog.detail.noActionsYet')}</p>
            )}
          </section>
        </div>
      )}
    </Dialog>
    {copyNotice ? <Toast key={copyNotice.id} text={copyNotice.ok ? t('eventLog.detail.copiedEventId') : t('eventLog.detail.copyFailedEventId')} tone={copyNotice.ok ? 'success' : 'error'} /> : null}
  </>;
}
