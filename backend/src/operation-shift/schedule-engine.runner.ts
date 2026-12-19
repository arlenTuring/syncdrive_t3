import { Injectable } from '@nestjs/common';
import { Worker } from 'node:worker_threads';
import {
  needsAlternateVariant,
  selectShiftScheduleVariant,
  type ScheduleEngineProgress,
  type ShiftScheduleVariant,
} from '@syncdrive/schedule-engine-core';

export type { ScheduleEngineProgress };

const WORKER_SCRIPT = `
'use strict';
const { parentPort, workerData } = require('node:worker_threads');
const core = require(workerData.corePath);

core.setScheduleEngineProgressReporter((progress) => {
  parentPort.postMessage({ type: 'progress', progress });
});

try {
  const result = core.generateShiftScheduleVariant(workerData.input, workerData.variant);
  parentPort.postMessage({ type: 'result', result });
} catch (error) {
  parentPort.postMessage({
    type: 'error',
    message: error instanceof Error ? error.message : String(error),
  });
} finally {
  core.setScheduleEngineProgressReporter(null);
}
`;

type WorkerReply =
  | { type: 'progress'; progress: ScheduleEngineProgress }
  | { type: 'result'; result: Record<string, unknown> }
  | { type: 'error'; message: string };

@Injectable()
export class ScheduleEngineRunnerService {
  private readonly corePath = require.resolve('@syncdrive/schedule-engine-core');

  generate(
    input: unknown,
    options: {
      signal?: AbortSignal;
      onProgress?: (progress: ScheduleEngineProgress) => void;
    } = {},
  ): Promise<Record<string, unknown>> {
    if (options.signal?.aborted) {
      return Promise.reject(new Error('Schedule generation aborted'));
    }

    const variants: ShiftScheduleVariant[] = ['base', 'alt'];
    const workers = new Map<ShiftScheduleVariant, Worker>();
    const progressByVariant = new Map<ShiftScheduleVariant, ScheduleEngineProgress>();
    let base: Record<string, unknown> | null = null;
    let alt: Record<string, unknown> | null = null;
    let altFailure: string | null = null;
    let settled = false;

    return new Promise<Record<string, unknown>>((resolve, reject) => {
      const stop = (variant: ShiftScheduleVariant) => {
        const w = workers.get(variant);
        if (w) {
          workers.delete(variant);
          progressByVariant.delete(variant);
          void w.terminate();
        }
      };

      const finish = () => {
        settled = true;
        for (const variant of variants) stop(variant);
        options.signal?.removeEventListener('abort', onAbort);
      };

      const onAbort = () => {
        if (settled) return;
        finish();
        reject(new Error('Schedule generation aborted'));
      };

      const fail = (message: string) => {
        if (settled) return;
        finish();
        reject(new Error(message));
      };

      const emitProgress = () => {
        let slowest: ScheduleEngineProgress | null = null;
        for (const p of progressByVariant.values()) {
          if (!slowest || p.fraction < slowest.fraction) slowest = p;
        }
        if (slowest) options.onProgress?.(slowest);
      };

      const trySettle = () => {
        if (settled || !base) return;
        if (!needsAlternateVariant(base)) {
          const chosen = selectShiftScheduleVariant(base, null);
          finish();
          resolve(chosen);
          return;
        }
        if (!alt && altFailure === null) return;
        const chosen = selectShiftScheduleVariant(
          base,
          alt,
          altFailure !== null ? { altFailure } : {},
        );
        finish();
        resolve(chosen);
      };

      options.signal?.addEventListener('abort', onAbort, { once: true });

      const start = (variant: ShiftScheduleVariant) => {
        const worker = new Worker(WORKER_SCRIPT, {
          eval: true,
          workerData: {
            corePath: this.corePath,
            input,
            variant,
          },
        });
        workers.set(variant, worker);

        worker.on('message', (msg: WorkerReply) => {
          if (settled || workers.get(variant) !== worker) return;
          if (msg.type === 'progress') {
            if (msg.progress) {
              progressByVariant.set(variant, msg.progress);
              emitProgress();
            }
            return;
          }
          stop(variant);
          if (msg.type === 'result' && msg.result) {
            if (variant === 'base') base = msg.result;
            else alt = msg.result;
          } else {
            const errMsg = msg.type === 'error' ? msg.message : '排班引擎背景執行失敗';
            if (variant === 'base') {
              fail(errMsg);
              return;
            }
            altFailure = errMsg;
          }
          trySettle();
        });

        worker.on('error', (err: Error) => {
          if (settled || workers.get(variant) !== worker) return;
          stop(variant);
          if (variant === 'base') {
            fail(`排班引擎背景執行失敗：${err.message}`);
          } else {
            altFailure = err.message;
            trySettle();
          }
        });

        worker.on('exit', (code) => {
          if (settled || workers.get(variant) !== worker) return;
          if (code !== 0) {
            stop(variant);
            if (variant === 'base') {
              fail(`排班背景執行緒異常結束（exit ${code}）`);
            } else {
              altFailure = `exit ${code}`;
              trySettle();
            }
          }
        });
      };

      start('base');
      if (!settled) start('alt');
    });
  }
}
