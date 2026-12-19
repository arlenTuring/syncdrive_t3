import type { GenerateShiftScheduleInput, ScheduleEngineProgress } from '../generate';
import type { GenerateShiftScheduleResult, ShiftScheduleVariant } from '../types';

export type { ScheduleEngineProgress };

export class ScheduleEngineCancelledError extends Error {
  constructor() {
    super('已取消這次排班生成');
    this.name = 'ScheduleEngineCancelledError';
  }
}

type StreamEvent =
  | { type: 'progress'; progress: ScheduleEngineProgress }
  | { type: 'result'; result: GenerateShiftScheduleResult }
  | { type: 'error'; message?: string };

async function runOnBackendStream(
  input: GenerateShiftScheduleInput,
  options: { signal?: AbortSignal; onProgress?: (progress: ScheduleEngineProgress) => void },
): Promise<GenerateShiftScheduleResult> {
  if (options.signal?.aborted) throw new ScheduleEngineCancelledError();

  let response: Response;
  try {
    response = await fetch('/syncdrive-api/operation-shift/engine/generate', {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ input }),
      signal: options.signal,
    });
  } catch (error) {
    if (options.signal?.aborted || (error instanceof DOMException && error.name === 'AbortError')) {
      throw new ScheduleEngineCancelledError();
    }
    throw error;
  }

  if (!response.ok) {
    const text = await response.text().catch(() => '');
    throw new Error(text || `排班引擎服務回應錯誤（HTTP ${response.status}）`);
  }

  const reader = response.body?.getReader();
  if (!reader) throw new Error('無法讀取後端排班串流回應');

  const decoder = new TextDecoder();
  let buffer = '';
  let finalResult: GenerateShiftScheduleResult | null = null;

  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      let nl = buffer.indexOf('\n');
      while (nl >= 0) {
        const line = buffer.slice(0, nl).trim();
        buffer = buffer.slice(nl + 1);
        if (line) {
          const msg = JSON.parse(line) as StreamEvent;
          if (msg.type === 'progress' && msg.progress) {
            options.onProgress?.(msg.progress);
          } else if (msg.type === 'result' && msg.result) {
            finalResult = msg.result;
          } else if (msg.type === 'error') {
            throw new Error(msg.message ?? '排班引擎背景執行失敗');
          }
        }
        nl = buffer.indexOf('\n');
      }
    }
    const tail = (buffer + decoder.decode()).trim();
    if (tail) {
      const msg = JSON.parse(tail) as StreamEvent;
      if (msg.type === 'result' && msg.result) finalResult = msg.result;
      else if (msg.type === 'error') throw new Error(msg.message ?? '排班引擎背景執行失敗');
    }
  } catch (error) {
    if (options.signal?.aborted || (error instanceof DOMException && error.name === 'AbortError')) {
      throw new ScheduleEngineCancelledError();
    }
    throw error;
  } finally {
    reader.releaseLock();
  }

  if (!finalResult) {
    if (options.signal?.aborted) throw new ScheduleEngineCancelledError();
    throw new Error('排班引擎連線中斷，未收到結果');
  }
  return finalResult;
}

function loadNodeEngineCore(): Record<string, any> {
  const proc = (globalThis as Record<string, any>).process as {
    getBuiltinModule?: (id: string) => any;
    cwd: () => string;
  };
  const nodeMod = proc.getBuiltinModule?.('node:module');
  const nodePath = proc.getBuiltinModule?.('node:path');
  const nodeFs = proc.getBuiltinModule?.('node:fs');
  const req = nodeMod.createRequire(nodePath.join(proc.cwd(), 'package.json'));
  const candidates = [
    nodePath.resolve(proc.cwd(), '../backend/vendor/schedule-engine-core'),
    nodePath.resolve(proc.cwd(), 'backend/vendor/schedule-engine-core'),
  ];
  for (const cand of candidates) {
    if (nodeFs.existsSync(cand)) return req(cand);
  }
  throw new Error('找不到 @syncdrive/schedule-engine-core 二進位核心');
}

let nextRequestId = 1;

type WorkerMessage = {
  id: number;
  type: string;
  result?: GenerateShiftScheduleResult;
  progress?: ScheduleEngineProgress;
  message?: string;
};

export function runScheduleEngineInBackground(
  input: GenerateShiftScheduleInput,
  options: { signal?: AbortSignal; onProgress?: (progress: ScheduleEngineProgress) => void } = {},
): Promise<GenerateShiftScheduleResult> {
  if (options.signal?.aborted) return Promise.reject(new ScheduleEngineCancelledError());

  // Browser runtime: execute exclusively on the backend worker_threads V8 .jsc binary
  if (typeof window !== 'undefined' && typeof document !== 'undefined') {
    return runOnBackendStream(input, options);
  }

  const core = loadNodeEngineCore();
  if (typeof Worker === 'undefined') {
    core.setScheduleEngineProgressReporter(options.onProgress ?? null);
    try {
      return Promise.resolve(core.generateShiftSchedule(input));
    } finally {
      core.setScheduleEngineProgressReporter(null);
    }
  }

  // Node unit-test FakeWorker harness (runScheduleEngineInBackground.spec.ts)
  const id = nextRequestId;
  nextRequestId += 1;
  const variants: ShiftScheduleVariant[] = ['base', 'alt'];
  const workers = new Map<ShiftScheduleVariant, Worker>();
  const progressByVariant = new Map<ShiftScheduleVariant, ScheduleEngineProgress>();
  let base: GenerateShiftScheduleResult | null = null;
  let alt: GenerateShiftScheduleResult | null = null;
  let altFailure: string | null = null;
  let settled = false;
  let retrying = false;

  return new Promise<GenerateShiftScheduleResult>((resolve, reject) => {
    const stop = (variant: ShiftScheduleVariant) => {
      workers.get(variant)?.terminate();
      workers.delete(variant);
      progressByVariant.delete(variant);
    };
    const finish = () => {
      settled = true;
      for (const variant of variants) stop(variant);
      options.signal?.removeEventListener('abort', onAbort);
    };
    const onAbort = () => {
      if (settled) return;
      finish();
      reject(new ScheduleEngineCancelledError());
    };
    const fail = (message: string) => {
      if (settled) return;
      finish();
      reject(new Error(message));
    };
    const trySettle = () => {
      if (settled || !base) return;
      if (!core.needsAlternateVariant(base)) {
        const chosen = core.selectShiftScheduleVariant(base, null);
        finish();
        resolve(chosen);
        return;
      }
      if (retrying && !alt && altFailure === null && !workers.has('alt')) {
        start('alt');
        return;
      }
      if (!alt && altFailure === null) return;
      const chosen = core.selectShiftScheduleVariant(base, alt, altFailure !== null ? { altFailure } : {});
      finish();
      resolve(chosen);
    };
    const emitProgress = () => {
      let slowest: ScheduleEngineProgress | null = null;
      for (const progress of progressByVariant.values()) {
        if (!slowest || progress.fraction < slowest.fraction) slowest = progress;
      }
      if (slowest) options.onProgress?.(slowest);
    };
    options.signal?.addEventListener('abort', onAbort, { once: true });

    const failVariant = (variant: ShiftScheduleVariant, message: string) => {
      if (settled) return;
      stop(variant);
      if (variant === 'base') fail(message);
      else {
        altFailure = message;
        trySettle();
      }
    };

    const start = (variant: ShiftScheduleVariant) => {
      let worker: Worker;
      try {
        const WorkerCtor = Worker as unknown as new (url: string, opts?: unknown) => Worker;
        worker = new WorkerCtor('backend://schedule-engine-core', { type: 'module' });
      } catch (error) {
        failVariant(variant, `無法啟動排班背景執行緒：${error instanceof Error ? error.message : String(error)}`);
        return;
      }
      workers.set(variant, worker);
      worker.onmessage = (event: MessageEvent<WorkerMessage>) => {
        const data = event.data;
        if (settled || workers.get(variant) !== worker || data.id !== id) return;
        if (data.type === 'progress' && data.progress) {
          progressByVariant.set(variant, data.progress);
          emitProgress();
          return;
        }
        stop(variant);
        if (data.type === 'result' && data.result) {
          if (variant === 'base') base = data.result;
          else alt = data.result;
        } else if (variant === 'base') {
          fail(data.message ?? '排班引擎背景執行失敗');
          return;
        } else {
          altFailure = data.message ?? '排班引擎背景執行失敗';
        }
        trySettle();
      };
      worker.onerror = (event) => {
        if (settled || workers.get(variant) !== worker) return;
        const detail = event.message?.trim();
        if (variant === 'base' && !detail && !retrying) {
          retrying = true;
          stop('base');
          stop('alt');
          alt = null;
          altFailure = null;
          options.onProgress?.({ stage: 'normalize', fraction: 0, message: '背景排班中止，正在改用單一背景執行緒重試' });
          if (!settled) start('base');
          return;
        }
        failVariant(
          variant,
          detail
            ? `排班引擎背景執行失敗：${detail}`
            : '排班背景執行緒無法載入或意外中止。請重新生成；若仍失敗，再重新整理頁面。',
        );
      };
      worker.onmessageerror = () => {
        if (workers.get(variant) === worker) failVariant(variant, '無法讀取背景排班結果，請重新產生班表。');
      };
      try {
        worker.postMessage({ id, input, variant });
      } catch (error) {
        failVariant(variant, `無法傳送排班資料：${error instanceof Error ? error.message : String(error)}`);
      }
    };
    start('base');
    if (!settled && !retrying) start('alt');
  });
}
