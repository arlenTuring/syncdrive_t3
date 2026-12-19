import { Button, buttonAttributes } from '@ui';
import { Check, Loader2, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

export type StageRowStatus = 'waiting' | 'active' | 'done' | 'failed';

export interface AnalysisStageRow {
  id: string;
  label: string;
  status: StageRowStatus;
  detail?: string;
  errorReason?: string;
}

function formatElapsed(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function AnalysisPanel({
  title,
  stages,
  percent,
  cancellable,
  hasFailed,
  onCancel,
  onRetry,
  logDownloadUrl,
}: {
  title: string;
  stages: AnalysisStageRow[];
  percent: number | null;
  cancellable: boolean;
  hasFailed: boolean;
  onCancel?: () => void;
  onRetry?: () => void;
  logDownloadUrl?: string;
}) {
  const { t } = useTranslation();
  const [startedAt] = useState(() => Date.now());
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (hasFailed) return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [hasFailed]);

  const clamped = percent === null ? null : Math.max(0, Math.min(100, percent));
  const doneCount = stages.filter((s) => s.status === 'done').length;

  return (
    <section
      data-testid="analysis-panel"
      aria-busy={!hasFailed}
      className="installer-step-enter flex flex-col gap-6"
    >
      <div className="flex flex-col gap-4">
        <div className="flex items-end justify-between gap-6">
          <div className="flex flex-col gap-1">
            <h2 className="text-headline-3 text-text-primary">{title}</h2>
            <span className="installer-data text-body-s text-text-tertiary">
              {doneCount}／{stages.length}　{formatElapsed(now - startedAt)}
            </span>
          </div>
          {clamped !== null ? (
            <span
              className={`installer-data text-display-s ${hasFailed ? 'text-status-error-emphasis' : 'text-text-primary'}`}
            >
              {Math.round(clamped)}
              <span className="text-headline-4 text-text-tertiary">%</span>
            </span>
          ) : null}
        </div>
        <div
          className="installer-progress-track"
          role="progressbar"
          aria-label={title}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={clamped === null ? undefined : Math.round(clamped)}
        >
          {clamped !== null ? (
            <div
              className="installer-progress-fill"
              data-running={hasFailed ? undefined : 'true'}
              data-failed={hasFailed ? 'true' : undefined}
              style={{ width: `${Math.max(clamped, 1.5)}%` }}
            />
          ) : (
            <div className="installer-progress-indeterminate" />
          )}
        </div>
      </div>

      <ol className="installer-timeline">
        {stages.map((st) => (
          <li key={st.id} className="installer-stage" data-status={st.status}>
            <span className="installer-stage-icon" aria-hidden>
              {st.status === 'done' ? (
                <Check className="size-4" />
              ) : st.status === 'active' ? (
                <Loader2 className="size-4 animate-spin" />
              ) : st.status === 'failed' ? (
                <X className="size-4" />
              ) : null}
            </span>
            <span
              className={
                st.status === 'failed'
                  ? 'text-body-m-bold text-status-error-emphasis'
                  : st.status === 'active'
                    ? 'text-body-m-bold text-text-primary'
                    : st.status === 'done'
                      ? 'text-body-m text-text-secondary'
                      : 'text-body-m text-text-quaternary'
              }
            >
              {st.label}
              {st.status === 'failed' && st.errorReason ? (
                <span className="block text-body-s text-status-error-emphasis">
                  {st.errorReason}
                </span>
              ) : null}
            </span>
            {st.detail && st.status !== 'waiting' ? (
              <span
                className={`installer-data max-w-[28rem] truncate text-body-s ${st.status === 'active' ? 'text-text-theme' : 'text-text-tertiary'}`}
                title={st.detail}
              >
                {st.detail}
              </span>
            ) : (
              <span />
            )}
          </li>
        ))}
      </ol>

      <div className="flex items-center justify-end gap-3">
        {hasFailed ? (
          <>
            {logDownloadUrl ? (
              <a href={logDownloadUrl} {...buttonAttributes('subordinate', 'tonal')}>
                {t('actions.downloadLog')}
              </a>
            ) : null}
            {onRetry ? <Button onClick={onRetry}>{t('actions.retry')}</Button> : null}
          </>
        ) : cancellable ? (
          onCancel ? (
            <Button hierarchy="subordinate" variant="tonal" onClick={onCancel}>
              {t('actions.cancel')}
            </Button>
          ) : null
        ) : (
          <span className="text-body-s text-text-tertiary">
            {t('analysis.inProgressDoNotClose')}
          </span>
        )}
      </div>
    </section>
  );
}
