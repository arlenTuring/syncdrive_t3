import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import '../../components/ensureAuthLogsI18n';
import { isEnglishLocale } from '../access-control/translateAccessDisplay';
import { Dialog, ErrorLine, GhostButton } from '../media-groups/dialogs';
import { DetailRow, JsonBlock } from '../event-log-shared/ui';
import { formatDateTime } from '../event-log-shared/time';
import { fetchLog, type LogCategory, type LogDetail } from './api';
import {
  translateLogContent,
  translateLogDiffItemLabel,
  translateLogError,
  translateLogFailureReason,
  translateLogFieldPath,
  translateLogOperatorName,
  translateLogResultLabel,
  translateLogTargetName,
  translateLogTargetTypeLabel,
  translateLogTypeLabel,
  translateRedactedValue,
} from './translateLogDisplay';

/** 日誌詳情（已脫敏；唯讀） */
export function LogDetailDialog({ category, id, timeZone, onClose }: { category: LogCategory; id: string; timeZone: string; onClose: () => void }) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const en = isEnglishLocale(lang);
  const dot = en ? ' · ' : '・';
  const openParen = en ? ' (' : '（';
  const closeParen = en ? ')' : '）';
  const [log, setLog] = useState<LogDetail | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    void fetchLog(category, id, controller.signal).then(setLog, (reason: Error) => !controller.signal.aborted && setError(reason.message));
    return () => controller.abort();
  }, [category, id]);

  const nameSourceLabel = (src: string) =>
    src === 'snapshot' ? t('eventLog.logs.nameSource.snapshot')
    : src === 'current' ? t('eventLog.logs.nameSource.current')
    : src === 'system' ? t('eventLog.logs.nameSource.system')
    : t('eventLog.logs.nameSource.unknown');

  return (
    <Dialog title={t('eventLog.logs.detailTitle')} width="max-w-3xl" onClose={onClose} footer={<GhostButton onClick={onClose}>{t('eventLog.shared.close')}</GhostButton>}>
      {error ? (
        <ErrorLine text={t('eventLog.logs.loadFailed', { error: translateLogError(error, lang) })} />
      ) : !log ? (
        <p className="py-10 text-center text-text-quaternary">{t('eventLog.shared.loading')}</p>
      ) : (
        <div className="space-y-5">
          <dl>
            <DetailRow label={t('eventLog.logs.colLogId')}>{log.id}</DetailRow>
            <DetailRow label={t('eventLog.logs.colTime')}>{formatDateTime(log.occurredAt, timeZone)}</DetailRow>
            <DetailRow label={t('eventLog.logs.colSourceIp')}>{log.sourceIp ?? '—'}</DetailRow>
            <DetailRow label={t('eventLog.logs.colLogType')}>{translateLogTypeLabel(log.category, log.type, log.typeLabel, lang)}{openParen}{log.type}{closeParen}</DetailRow>
            <DetailRow label={category === 'authentication' ? t('eventLog.logs.colAccount') : t('eventLog.logs.colOperator')}>
              {translateLogOperatorName(log.operator, lang) ?? t('eventLog.logs.unknown')}
              <span className="ml-2 text-body-xs text-text-quaternary">{log.operator.id}{dot}{nameSourceLabel(log.operator.nameSource)}</span>
            </DetailRow>
            {log.target ? (
              <DetailRow label={category === 'permissions' ? t('eventLog.logs.targetChangedObject') : t('eventLog.logs.target')}>
                {t('eventLog.logs.targetFormatted', {
                  type: translateLogTargetTypeLabel(log.category, log.target.type, log.target.typeLabel, lang),
                  name: translateLogTargetName(log.target, lang) ?? log.target.id ?? '—',
                })}
                <span className="ml-2 text-body-xs text-text-quaternary">{log.target.id}{dot}{nameSourceLabel(log.target.nameSource)}</span>
              </DetailRow>
            ) : null}
            <DetailRow label={t('eventLog.logs.colContent')}>{translateLogContent(log, lang)}</DetailRow>
            <DetailRow label={t('eventLog.logs.colResult')}>{translateLogResultLabel(log.result, log.resultLabel, lang)}</DetailRow>
            {log.failureReason ? <DetailRow label={t('eventLog.logs.failureReason')}>{translateLogFailureReason(log.failureReason, lang)}</DetailRow> : null}
            {log.correlationId ? <DetailRow label={t('eventLog.logs.correlationId')}>{log.correlationId}</DetailRow> : null}
            {log.targetVehicle ? <DetailRow label={t('eventLog.logs.vehicle')}>{log.targetVehicle}</DetailRow> : null}
            {log.userAgent ? <DetailRow label={t('eventLog.logs.userAgent')}>{log.userAgent}</DetailRow> : null}
          </dl>

          {log.changes && (category === 'permissions' || log.changes.length > 0) ? (
            <section>
              <h3 className="mb-2 text-body-m-bold">{t('eventLog.logs.diffTitle')}</h3>
              {log.changes.length ? (
                <ul className="space-y-2 text-body-s">
                  {log.changes.map((change) => (
                    <li key={change.field} className="rounded-lg bg-surface-secondary p-3">
                      <div className="text-body-xs text-text-tertiary">{translateLogFieldPath(change.field, lang)}</div>
                      {change.added || change.removed ? (
                        <>
                          {change.added?.map((item) => <div key={`a${item.id}`} className="text-status-success">＋ {translateLogDiffItemLabel(change.field, item.label, lang)} <span className="text-body-xs text-text-quaternary">{item.id}</span></div>)}
                          {change.removed?.map((item) => <div key={`r${item.id}`} className="text-status-error-emphasis">－ {translateLogDiffItemLabel(change.field, item.label, lang)} <span className="text-body-xs text-text-quaternary">{item.id}</span></div>)}
                          {!change.added?.length && !change.removed?.length ? <div className="text-text-quaternary">{t('eventLog.logs.noChange')}</div> : null}
                        </>
                      ) : (
                        <div className="break-all text-text-primary">
                          {change.before === null || change.before === undefined ? t('eventLog.logs.noneValue') : JSON.stringify(translateRedactedValue(change.before, lang))} → {change.after === null || change.after === undefined ? t('eventLog.logs.noneValue') : JSON.stringify(translateRedactedValue(change.after, lang))}
                        </div>
                      )}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-body-s text-text-quaternary">{t('eventLog.logs.noDiffRecorded')}</p>
              )}
            </section>
          ) : null}
          {(category === 'system' || category === 'operations') && log.detail !== undefined ? (
            <section>
              <h3 className="mb-2 text-body-m-bold">{t('eventLog.logs.redactedSummaryTitle')}</h3>
              <JsonBlock value={translateRedactedValue(log.detail, lang)} />
            </section>
          ) : null}
        </div>
      )}
    </Dialog>
  );
}
