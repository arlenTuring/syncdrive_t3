import { useCallback, useRef, useState, type ReactNode } from 'react';
import type { AnalysisStageRow } from '../components/AnalysisPanel';
import type { ProgressEvent } from '../../core/types';

/** 頁首：標題 + 右側動作；標題下一行放狀態（不放說明文字） */
export function PageHeader({ title, status, actions }: { title: string; status?: ReactNode; actions?: ReactNode }) {
  return (
    <header className="installer-page-header">
      <div className="flex min-w-0 flex-col gap-1">
        <h1 className="text-headline-4 text-text-primary">{title}</h1>
        {status ? <div className="flex items-center gap-2 text-body-s text-text-tertiary">{status}</div> : null}
      </div>
      {actions ? <div className="flex flex-none items-center gap-3">{actions}</div> : null}
    </header>
  );
}

/** 頁內區塊：標題列（可帶動作）＋內容；區塊之間靠間距分開，不再包一層卡片 */
export function PageSection({ title, actions, children }: { title: string; actions?: ReactNode; children: ReactNode }) {
  return (
    <section className="installer-page-section">
      <div className="flex min-h-[34px] items-center justify-between gap-4">
        <h2 className="text-body-m-bold text-text-primary">{title}</h2>
        {actions ? <div className="flex items-center gap-2">{actions}</div> : null}
      </div>
      {children}
    </section>
  );
}

type StreamResult<T> = { ok: true; data: T } | { ok: false; error: { message: string } };

/**
 * 背景工作的進度：已知要跑哪幾步，事件的 stage 走到哪一步就把前面標成完成。
 * 失敗時目前那一步標紅，錯誤字放在 error。
 */
export function useStagedJob<T>(plan: Array<{ id: string; label: string }>) {
  const [rows, setRows] = useState<AnalysisStageRow[] | null>(null);
  const [result, setResult] = useState<T | null>(null);
  const [error, setError] = useState('');
  const [running, setRunning] = useState(false);
  const current = useRef(0);

  const start = useCallback(
    (runner: (onProgress: (e: ProgressEvent) => void) => Promise<StreamResult<T>>) => {
      const mark = (active: number, failed?: string): AnalysisStageRow[] =>
        plan.map((p, i) => ({
          id: p.id,
          label: p.label,
          status: i < active ? 'done' : i === active ? (failed !== undefined ? 'failed' : 'active') : 'waiting',
          ...(i === active && failed ? { errorReason: failed } : {}),
        }));
      current.current = 0;
      setRunning(true);
      setError('');
      setResult(null);
      setRows(mark(0));
      void runner((e) => {
        const idx = plan.findIndex((p) => p.id === e.stage);
        if (idx >= 0) {
          current.current = idx;
          setRows(mark(idx));
        }
      })
        .then((r) => {
          if (r.ok) {
            setRows(mark(plan.length));
            setResult(r.data);
          } else {
            setRows(mark(current.current, r.error.message));
            setError(r.error.message);
          }
        })
        .catch((err: Error) => {
          setRows(mark(current.current, err.message));
          setError(err.message);
        })
        .finally(() => setRunning(false));
    },
    [plan],
  );

  const reset = useCallback(() => {
    setRows(null);
    setResult(null);
    setError('');
  }, []);

  return { rows, result, error, running, start, reset };
}
