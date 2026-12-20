import { Badge, Button } from '@ui';
import { Loader2, Play, RefreshCw } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { CheckItem, CheckSectionId, OnlineCheckResult } from '../../core/online-check';
import { fetchLastOnlineCheck, streamOnlineCheck } from '../api/client';
import { CheckItemTable, type LiveCheckItem } from '../components/OnlineCheck';
import { PageHeader, PageSection } from './shared';

const formatTime = (iso: string | undefined, locale: string) => (iso ? new Date(iso).toLocaleString(locale) : '');

/** 這次檢查已經回報的結果：節 → 做完的項目；current 是正在做的節 */
interface LiveRun {
  done: Partial<Record<CheckSectionId, CheckItem[]>>;
  current: CheckSectionId | null;
}

/** 檢查進行中：做完的顯示結果，正在做的節剩下的項目（照上次的清單）一項檢查中、其餘等待 */
function liveItems(previous: CheckItem[], live: LiveRun, id: CheckSectionId, checkingLabel: string): LiveCheckItem[] {
  const arrived = live.done[id];
  if (!arrived) return previous.map((item) => ({ ...item, pending: 'waiting' }));
  if (live.current !== id) return arrived;
  const rest: LiveCheckItem[] = previous.slice(arrived.length).map((item, i) => ({ ...item, detail: undefined, pending: i ? 'waiting' : 'running' }));
  return [...arrived, ...(rest.length ? rest : [{ label: checkingLabel, ok: null, pending: 'running' as const }])];
}

export function SystemCheckPage({
  autoRun,
  onResult,
}: {
  autoRun: boolean;
  onResult: (r: OnlineCheckResult) => void;
}) {
  const { t, i18n } = useTranslation();
  const [result, setResult] = useState<OnlineCheckResult | null>(null);
  const [loaded, setLoaded] = useState(false);
  /** 正在測的節；'all' 是全部 */
  const [running, setRunning] = useState<CheckSectionId | 'all' | null>(null);
  const [stageLabel, setStageLabel] = useState('');
  const [error, setError] = useState('');
  const [live, setLive] = useState<LiveRun>({ done: {}, current: null });
  const autoStarted = useRef(false);

  const run = useCallback(
    (only?: CheckSectionId) => {
      setRunning(only ?? 'all');
      setError('');
      setLive({ done: {}, current: null });
      void streamOnlineCheck((e) => {
        setStageLabel(e.label ?? '');
        // 只有各節的事件帶 done／total；開頭的準備事件不算
        if (typeof e.done !== 'number') return;
        const id = e.stage as CheckSectionId;
        setLive((cur) => ({
          current: id,
          done: { ...cur.done, [id]: [...(cur.done[id] ?? []), ...(e.item ? [e.item] : [])] },
        }));
      }, only ? [only] : undefined)
        .then((r) => {
          if (r.ok) {
            setResult(r.data);
            onResult(r.data);
          } else setError(r.error.message);
        })
        .finally(() => setRunning(null));
    },
    [onResult],
  );

  useEffect(() => {
    void fetchLastOnlineCheck()
      .then((r) => setResult((cur) => cur ?? r))
      .catch(() => undefined)
      .finally(() => setLoaded(true));
  }, []);

  useEffect(() => {
    if (autoRun && !autoStarted.current) {
      autoStarted.current = true;
      run();
    }
  }, [autoRun, run]);

  return (
    <div className="installer-page">
      <PageHeader
        title={t('nav.check')}
        status={
          running ? (
            <span className="flex items-center gap-2 text-text-secondary">
              <Loader2 className="size-4 animate-spin" />
              {t('online.running', { label: stageLabel })}
            </span>
          ) : result ? (
            <>
              {result.mode === 'absent' ? (
                <Badge tone="info" size="md">{t('check.modeAbsent')}</Badge>
              ) : null}
              <Badge tone={result.failed ? 'error' : 'success'} size="md" dot>
                {t('online.summary', { passed: result.passed, failed: result.failed })}
              </Badge>
              <span className="installer-data">{t('check.lastRun', { time: formatTime(result.checkedAt, i18n.language) })}</span>
            </>
          ) : loaded ? (
            t('check.never')
          ) : null
        }
        actions={
          <Button
            disabled={running !== null}
            leadingIcon={result ? <RefreshCw className="size-4" /> : <Play className="size-4" />}
            onClick={() => run()}
          >
            {result ? t('check.runAll') : t('check.start')}
          </Button>
        }
      />
      {error ? <p className="text-body-s text-status-error-emphasis">{error}</p> : null}

      {result || running ? (
        <div className="installer-page-body">
          {result?.cloudFirewallNeeded.length ? (
            <PageSection title={t('online.cloudTitle')}>
              <div className="flex flex-wrap items-center gap-2">
                {result.cloudFirewallNeeded.map((p) => (
                  <Badge key={p} tone="warning" size="md">{p}</Badge>
                ))}
                <span className="text-body-s text-text-tertiary">{t('online.cloudHint')}</span>
              </div>
            </PageSection>
          ) : null}
          {[...new Set([...(result?.sections.map((s) => s.id) ?? []), ...(Object.keys(live.done) as CheckSectionId[])])].flatMap((id) => {
            const previous = result?.sections.find((s) => s.id === id);
            const tracked = running === 'all' || running === id;
            if (!previous && !(tracked && live.done[id])) return [];
            const section = previous ?? { id, items: [], checkedAt: '' };
            const items = tracked ? liveItems(section.items, live, id, t('check.checking')) : section.items;
            const failed = items.filter((i) => !('pending' in i && i.pending) && i.ok === false).length;
            const busy = tracked && live.current === id;
            return (
              <PageSection
                key={section.id}
                title={t(`online.sections.${section.id}`)}
                actions={
                  <>
                    {failed ? <Badge tone="error" size="md">{t('check.failedCount', { n: failed })}</Badge> : null}
                    <span className="installer-data text-body-xs text-text-quaternary">{formatTime(section.checkedAt, i18n.language)}</span>
                    <Button
                      hierarchy="subordinate"
                      variant="tonal"
                      disabled={running !== null}
                      leadingIcon={busy ? <Loader2 className="size-4 animate-spin" /> : <RefreshCw className="size-4" />}
                      onClick={() => run(section.id)}
                    >
                      {t('check.runOne')}
                    </Button>
                  </>
                }
              >
                <CheckItemTable items={items} />
              </PageSection>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}
