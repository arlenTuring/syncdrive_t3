import { Badge, Button, buttonAttributes } from '@ui';
import { Bot, Check, Download, ExternalLink, RefreshCw, RotateCcw } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { serverText } from '../i18n/serverText';
import type { SimulatorPreflight, SimulatorResult, SimulatorStatus } from '../../core/simulator';
import { streamSimulatorInstall, streamSimulatorPreflight, streamSimulatorUpdate } from '../api/client';
import { AnalysisPanel } from '../components/AnalysisPanel';
import { CheckItemTable } from '../components/OnlineCheck';
import { StepBar, type StepBarItem, type WizardStepNumber } from '../components/StepBar';
import { PageHeader, useStagedJob } from './shared';

const STAGES = ['package', 'files', 'config', 'start', 'firewall', 'verify', 'map'];
// 更新只換程式、用目前系統版次的映像重開；連線設定、入口與圖資不動
const UPDATE_STAGES = ['package', 'files', 'start', 'verify'];

export function SimulatorStatusBadge({ status }: { status: SimulatorStatus | null }) {
  const { t } = useTranslation();
  if (!status?.installed) return <Badge tone="neutral" size="md" dot>{t('sim.notInstalled')}</Badge>;
  return status.running ? (
    <Badge tone="success" size="md" dot>{t('sim.running')}</Badge>
  ) : (
    <Badge tone="error" size="md" dot>{t('sim.stopped')}</Badge>
  );
}

/** 模擬器安裝精靈：1 安裝前檢查 → 2 安裝 → 3 驗證 → 4 完成；已裝好的主機直接停在完成 */
export function SimulatorPage({ status, onChanged }: { status: SimulatorStatus | null; onChanged: () => void }) {
  const { t, i18n } = useTranslation();
  const plan = useMemo(() => STAGES.map((id) => ({ id, label: t(`sim.stage.${id}`) })), [t]);
  const updatePlan = useMemo(() => UPDATE_STAGES.map((id) => ({ id, label: t(`sim.stage.${id}`) })), [t]);
  const installJob = useStagedJob<SimulatorResult>(plan);
  const updateJob = useStagedJob<SimulatorResult>(updatePlan);
  const [updating, setUpdating] = useState(false);
  const job = updating ? updateJob : installJob;
  const installed = Boolean(status?.installed);
  const [active, setActive] = useState<WizardStepNumber>(installed ? 4 : 1);
  const [viewing, setViewing] = useState<WizardStepNumber>(installed ? 4 : 1);
  const [preflight, setPreflight] = useState<SimulatorPreflight | null>(null);
  const [preflightError, setPreflightError] = useState('');
  const [checking, setChecking] = useState(false);

  const go = (step: WizardStepNumber) => {
    setActive(step);
    setViewing(step);
  };

  const runPreflight = useCallback(() => {
    setChecking(true);
    setPreflightError('');
    void streamSimulatorPreflight(() => undefined)
      .then((r) => (r.ok ? setPreflight(r.data) : setPreflightError(r.error.message)))
      .finally(() => setChecking(false));
  }, []);

  useEffect(() => {
    if (viewing === 1 && !preflight && !checking && !preflightError) runPreflight();
  }, [viewing, preflight, checking, preflightError, runPreflight]);

  const install = () => {
    setUpdating(false);
    go(2);
    installJob.start((onProgress) => streamSimulatorInstall('', onProgress));
  };
  const update = () => {
    setUpdating(true);
    go(2);
    updateJob.start(streamSimulatorUpdate);
  };
  const result = job.result;
  useEffect(() => {
    if (!result) return;
    onChanged();
    go(3);
  }, [result, onChanged]);

  const restart = () => {
    setUpdating(false);
    installJob.reset();
    updateJob.reset();
    setPreflight(null);
    setPreflightError('');
    go(1);
  };

  const labels = [t('sim.wizard.preflight'), t('sim.wizard.install'), t('sim.wizard.verify'), t('sim.wizard.done')];
  const steps: StepBarItem[] = labels.map((label, i) => {
    const step = (i + 1) as WizardStepNumber;
    return { step, label, state: step < active ? 'done' : step === active ? 'current' : 'locked' };
  });
  const percent = job.rows
    ? (job.rows.filter((r) => r.status === 'done').length / job.rows.length) * 100
    : null;
  const doneCount = preflight?.items.filter((i) => i.ok).length ?? 0;

  return (
    <>
      <div className="px-6 pt-6">
        <div className="installer-card-wrap">
          <PageHeader
            title={t('nav.simulator')}
            status={
              <>
                <SimulatorStatusBadge status={status} />
                {status?.version ? <span className="installer-data">{status.version}</span> : null}
              </>
            }
          />
        </div>
      </div>
      <div className="px-6">
        <div className="installer-card-wrap">
          <StepBar
            items={steps}
            viewingStep={viewing}
            onSelectDoneStep={(s) => {
              if (!job.running) setViewing(s);
            }}
          />
        </div>
      </div>

      <main className="flex min-h-0 flex-1 flex-col px-6 py-6">
        <div className="installer-card flex min-h-0 flex-1 flex-col justify-between p-6">
          <div key={viewing} className="installer-step-enter flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto">
            {viewing === 1 ? (
              <>
                <div className="installer-manifest">
                  <div className="installer-manifest-head py-3">
                    <span className="installer-mode-icon" aria-hidden>
                      <Bot className="size-5" />
                    </span>
                    <div className="flex min-w-0 flex-col gap-0.5">
                      <span className="installer-data text-headline-4 text-text-primary">
                        {preflight?.manifest ? preflight.manifest.version : t('nav.simulator')}
                      </span>
                      <span className="text-body-s text-text-tertiary">
                        {preflight?.source ? t(`sim.source.${preflight.source}`) : '—'}
                      </span>
                    </div>
                  </div>
                  <dl className="installer-spec-grid">
                    <div className="installer-spec py-3">
                      <dt className="text-body-xs text-text-tertiary">{t('sim.size')}</dt>
                      <dd className="installer-data text-body-m-bold text-text-primary">
                        {preflight?.manifest ? `${(preflight.manifest.bytes / 1024 ** 2).toFixed(1)} MB` : '—'}
                      </dd>
                    </div>
                    <div className="installer-spec py-3">
                      <dt className="text-body-xs text-text-tertiary">{t('sim.builtAt')}</dt>
                      <dd className="installer-data text-body-m-bold text-text-primary">
                        {preflight?.manifest ? new Date(preflight.manifest.builtAt).toLocaleString(i18n.language) : '—'}
                      </dd>
                    </div>
                    <div className="installer-spec py-3">
                      <dt className="text-body-xs text-text-tertiary">{t('sim.entry')}</dt>
                      <dd className="installer-data text-body-m-bold text-text-primary">8080</dd>
                    </div>
                    <div className="installer-spec py-3">
                      <dt className="text-body-xs text-text-tertiary">{t('sim.target')}</dt>
                      <dd className="text-body-m-bold text-text-primary">{t('sim.targetShort')}</dd>
                    </div>
                  </dl>
                </div>

                <div className="flex items-center justify-between gap-4">
                  <h2 className="text-body-m-bold text-text-primary">{t('sim.wizard.preflight')}</h2>
                  {preflight ? (
                    <Badge tone={preflight.ok ? 'success' : 'error'} size="md" dot>
                      {doneCount}／{preflight.items.length}
                    </Badge>
                  ) : null}
                </div>
                {preflightError ? (
                  <p className="text-body-s text-status-error-emphasis">{preflightError}</p>
                ) : preflight && !checking ? (
                  <CheckItemTable items={preflight.items} />
                ) : (
                  <AnalysisPanel
                    title={t('sim.wizard.preflight')}
                    stages={[{ id: 'preflight', label: t('sim.wizard.preflight'), status: 'active' }]}
                    percent={null}
                    cancellable={false}
                    hasFailed={false}
                  />
                )}
              </>
            ) : null}

            {viewing === 2 && job.rows ? (
              <AnalysisPanel
                title={updating ? t('sim.updating') : installed && !result ? t('sim.reinstalling') : t('sim.installing')}
                stages={job.rows}
                percent={job.error ? percent : Math.max(percent ?? 0, 3)}
                cancellable={false}
                hasFailed={Boolean(job.error)}
                onRetry={updating ? update : install}
              />
            ) : null}

            {viewing === 3 && result ? (
              <>
                <div className="flex items-center justify-between gap-4">
                  <h2 className="text-headline-4 text-text-primary">{t('sim.wizard.verify')}</h2>
                  <Badge tone={result.ok ? 'success' : 'error'} size="md" dot>
                    {result.ok ? t('sim.resultOk') : t('sim.resultFail')}
                  </Badge>
                </div>
                <CheckItemTable items={result.scan} />
                <ol className="installer-plan">
                  {result.steps.map((s) => (
                    <li key={s} className="installer-data text-body-s text-text-secondary">{serverText(s, i18n.language)}</li>
                  ))}
                </ol>
              </>
            ) : null}

            {viewing === 4 ? (
              <>
                <div className="flex items-center gap-4">
                  <span className="installer-done-mark" aria-hidden>
                    <Check className="size-7" />
                  </span>
                  <div className="flex flex-col gap-1">
                    <h2 className="text-headline-2 text-text-primary">{t('sim.doneHeading')}</h2>
                    <span className="installer-data text-body-m text-text-secondary">{status?.version ?? ''}</span>
                  </div>
                </div>
                <div className="installer-manifest">
                  <dl className="installer-spec-grid">
                    <div className="installer-spec installer-spec-wide py-3">
                      <dt className="text-body-xs text-text-tertiary">{t('sim.url')}</dt>
                      <dd className="installer-data text-body-m-bold text-text-primary">
                        {status?.url ? (
                          <a className="installer-link" href={status.url} target="_blank" rel="noreferrer">
                            {status.url}
                            <ExternalLink className="size-3.5" aria-hidden />
                          </a>
                        ) : '—'}
                      </dd>
                    </div>
                    <div className="installer-spec py-3">
                      <dt className="text-body-xs text-text-tertiary">{t('sim.account')}</dt>
                      <dd className="installer-data text-body-m-bold text-text-primary">{status?.user}</dd>
                    </div>
                    <div className="installer-spec py-3">
                      <dt className="text-body-xs text-text-tertiary">{t('sim.password')}</dt>
                      <dd className="text-body-m-bold text-text-primary">{t('sim.passwordIsShared')}</dd>
                    </div>
                    <div className="installer-spec py-3">
                      <dt className="text-body-xs text-text-tertiary">{t('sim.state')}</dt>
                      <dd><SimulatorStatusBadge status={status} /></dd>
                    </div>
                    <div className="installer-spec py-3">
                      <dt className="text-body-xs text-text-tertiary">{t('sim.target')}</dt>
                      <dd className="text-body-m-bold text-text-primary">{t('sim.targetShort')}</dd>
                    </div>
                  </dl>
                </div>
              </>
            ) : null}
          </div>

          {/* 底部按鈕列：照系統安裝的排法，左邊次要、右邊主要 */}
          {viewing === 2 && !job.error ? null : (
            <footer className="mt-6 flex items-center justify-between border-t border-border-quaternary pt-4">
              <div>
                {viewing === 1 ? (
                  <Button
                    hierarchy="subordinate"
                    variant="tonal"
                    disabled={checking}
                    leadingIcon={<RefreshCw className="size-4" />}
                    onClick={runPreflight}
                  >
                    {t('sim.recheck')}
                  </Button>
                ) : viewing === 2 || viewing === 3 || viewing === 4 ? (
                  <Button
                    hierarchy="subordinate"
                    variant="tonal"
                    leadingIcon={<RotateCcw className="size-4" />}
                    onClick={restart}
                  >
                    {t('sim.reinstall')}
                  </Button>
                ) : null}
              </div>
              <div className="flex items-center gap-3">
                {viewing === 1 ? (
                  <Button disabled={!preflight?.ok || checking} onClick={install}>
                    {installed ? t('sim.nextReinstall') : t('sim.nextInstall')}
                  </Button>
                ) : viewing === 3 ? (
                  <Button disabled={!result?.ok} onClick={() => go(4)}>
                    {t('sim.nextDone')}
                  </Button>
                ) : viewing === 4 ? (
                  <>
                    <Button
                      hierarchy="superior"
                      variant="tonal"
                      leadingIcon={<Download className="size-4" />}
                      onClick={update}
                    >
                      {t('sim.update')}
                    </Button>
                    {status?.url ? (
                      <a {...buttonAttributes()} href={status.url} target="_blank" rel="noreferrer">
                        {t('sim.open')}
                        <ExternalLink className="size-4" aria-hidden />
                      </a>
                    ) : null}
                  </>
                ) : null}
              </div>
            </footer>
          )}
        </div>
      </main>
    </>
  );
}
