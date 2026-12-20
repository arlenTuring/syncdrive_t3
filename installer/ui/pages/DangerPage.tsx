import { Badge, Button, TextInput } from '@ui';
import { RefreshCw, Trash2 } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { serverText } from '../i18n/serverText';
import type { CheckItem } from '../../core/online-check';
import type { ProgressEvent } from '../../core/types';
import { streamDbReset, streamSimulatorRemove, streamWipe, streamWipeScan } from '../api/client';
import { AnalysisPanel } from '../components/AnalysisPanel';
import { CheckItemTable } from '../components/OnlineCheck';
import { PageHeader, PageSection, useStagedJob } from './shared';

export type DangerKind = 'system' | 'simulator' | 'database';

interface DangerResult {
  steps: string[];
  scan?: CheckItem[];
  clean?: boolean;
  ok?: boolean;
  backupFile?: string;
}

type Stream = (
  confirmText: string,
  password: string,
  onProgress: (e: ProgressEvent) => void,
) => Promise<{ ok: true; data: DangerResult } | { ok: false; error: { code?: string; message: string } }>;

const CONFIG: Record<DangerKind, { stages: string[]; removes: number; keeps: number; stream: Stream }> = {
  system: {
    stages: ['agent', 'containers', 'docker', 'shims', 'firewall', 'files', 'home', 'scan'],
    removes: 8,
    keeps: 3,
    stream: streamWipe,
  },
  simulator: { stages: ['containers', 'files', 'scan'], removes: 3, keeps: 2, stream: streamSimulatorRemove },
  database: {
    stages: ['backup', 'stop', 'wipe', 'migration', 'start', 'done'],
    removes: 1,
    keeps: 5,
    stream: streamDbReset,
  },
};

export function DangerPage({
  kind,
  disabledReason,
  onDone,
}: {
  kind: DangerKind;
  /** 有值時整頁只顯示狀態（例：模擬器沒裝） */
  disabledReason?: string;
  onDone: (kind: DangerKind) => void;
}) {
  const { t, i18n } = useTranslation();
  const cfg = CONFIG[kind];
  const plan = useMemo(() => cfg.stages.map((id) => ({ id, label: t(`danger.${kind}.stage.${id}`) })), [cfg, kind, t]);
  const job = useStagedJob<DangerResult>(plan);
  const [confirmText, setConfirmText] = useState('');
  const [rescanning, setRescanning] = useState(false);
  const [scanOverride, setScanOverride] = useState<CheckItem[] | null>(null);
  const word = t(`danger.${kind}.word`);
  const confirmed = confirmText.trim() === word || confirmText.trim().toUpperCase() === t(`danger.${kind}.wordEn`);
  const result = job.result;
  const scan = scanOverride ?? result?.scan;
  const clean = scanOverride ? scanOverride.every((i) => i.ok !== false) : (result?.clean ?? result?.ok);

  useEffect(() => {
    if (result) onDone(kind);
  }, [result, kind, onDone]);

  // 換頁籤時清掉上一個動作的輸入與結果
  useEffect(() => {
    setConfirmText('');
    setScanOverride(null);
    job.reset();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kind]);

  return (
    <div className="installer-page">
      <PageHeader
        title={t(`nav.delete.${kind}`)}
        status={<Badge tone="warning" size="md">{t('danger.irreversible')}</Badge>}
      />

      {job.rows && (job.running || job.error) ? (
        <AnalysisPanel
          title={t(`nav.delete.${kind}`)}
          stages={job.rows}
          percent={null}
          cancellable={false}
          hasFailed={Boolean(job.error)}
          onRetry={job.reset}
        />
      ) : result ? (
        <div className="installer-page-body">
          <PageSection
            title={t('danger.result')}
            actions={
              <>
                {clean !== undefined ? (
                  <Badge tone={clean ? 'success' : 'error'} size="md" dot>
                    {clean ? t('wipe.doneClean') : t('wipe.doneDirty')}
                  </Badge>
                ) : (
                  <Badge tone="success" size="md" dot>{t('danger.done')}</Badge>
                )}
                {kind === 'system' ? (
                  <Button
                    hierarchy="subordinate"
                    variant="tonal"
                    disabled={rescanning}
                    leadingIcon={<RefreshCw className="size-4" />}
                    onClick={() => {
                      setRescanning(true);
                      void streamWipeScan(() => undefined)
                        .then((r) => r.ok && setScanOverride(r.data.scan))
                        .finally(() => setRescanning(false));
                    }}
                  >
                    {t('wipe.rescan')}
                  </Button>
                ) : null}
              </>
            }
          >
            {scan ? <CheckItemTable items={scan} /> : null}
            {result.backupFile ? (
              <dl className="installer-facts">
                <div><dt>{t('danger.backupFile')}</dt><dd className="installer-data">{result.backupFile}</dd></div>
              </dl>
            ) : null}
            <ul className="flex flex-col gap-1">
              {result.steps.map((s) => (
                <li key={s} className="installer-data text-body-xs text-text-tertiary">{serverText(s, i18n.language)}</li>
              ))}
            </ul>
          </PageSection>
        </div>
      ) : disabledReason ? (
        <p className="text-body-m text-text-tertiary">{disabledReason}</p>
      ) : (
        <div className="installer-page-body">
          <div className="installer-split">
            <PageSection title={t('danger.removes')}>
              <ul className="installer-bullets" data-tone="danger">
                {Array.from({ length: cfg.removes }, (_, i) => (
                  <li key={i}>{t(`danger.${kind}.remove${i + 1}`)}</li>
                ))}
              </ul>
            </PageSection>
            <PageSection title={t('danger.keeps')}>
              <ul className="installer-bullets">
                {Array.from({ length: cfg.keeps }, (_, i) => (
                  <li key={i}>{t(`danger.${kind}.keep${i + 1}`)}</li>
                ))}
              </ul>
            </PageSection>
          </div>
          <form
            className="installer-danger-form"
            onSubmit={(ev) => {
              ev.preventDefault();
              if (confirmed) job.start((onProgress) => cfg.stream(confirmText.trim(), '', onProgress));
            }}
          >
            <label className="flex w-60 flex-col gap-1">
              <span className="text-body-s-bold text-text-tertiary">{t('danger.confirmLabel', { word })}</span>
              <TextInput value={confirmText} onChange={(ev) => setConfirmText(ev.target.value)} />
            </label>
            <Button
              type="submit"
              hierarchy="danger"
              disabled={!confirmed}
              leadingIcon={<Trash2 className="size-4" />}
            >
              {t(`danger.${kind}.start`)}
            </Button>
          </form>
        </div>
      )}
    </div>
  );
}
