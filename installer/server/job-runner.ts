import * as crypto from 'node:crypto';
import * as fs from 'node:fs';
import type { ServerResponse } from 'node:http';
import * as path from 'node:path';
import { Worker } from 'node:worker_threads';
import type { ProgressEvent, StreamEvent } from '../core/types';
import { EMBEDDED_JOB_WORKER_CJS_BASE64 } from './embedded-runtime.generated';
import type { WorkerJobInput, WorkerJobKind } from './job-worker';

export type JobStreamMessage =
  | StreamEvent
  | {
      type: 'error';
      code: string;
      message: string;
      extra?: Record<string, unknown>;
    };

export interface JobSnapshot {
  id: string;
  kind: WorkerJobKind;
  cancellable: boolean;
  status: 'running' | 'completed' | 'failed' | 'cancelled';
  startedAt: string;
  finishedAt: string | null;
  source?: string;
  logPath: string | null;
}

interface ActiveJobRecord {
  snapshot: JobSnapshot;
  worker: Worker | null;
  lastProgress: ProgressEvent;
  events: JobStreamMessage[];
  subscribers: Set<(line: string, done: boolean) => void>;
  heartbeatTimer: NodeJS.Timeout | null;
}

function isRunningInSea(): boolean {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const sea = require('node:sea') as { isSea?: () => boolean };
    return typeof sea.isSea === 'function' && sea.isSea();
  } catch {
    return false;
  }
}

function createJobWorker(input: WorkerJobInput): Worker {
  if (isRunningInSea() && EMBEDDED_JOB_WORKER_CJS_BASE64) {
    const rawCode = Buffer.from(EMBEDDED_JOB_WORKER_CJS_BASE64, 'base64').toString('utf8');
    const wrappedCode = `'use strict';(function(){\n${rawCode}\n})();`;
    return new Worker(wrappedCode, { eval: true, workerData: input });
  }
  const sameDirCjs = path.join(__dirname, 'job-worker.cjs');
  if (fs.existsSync(sameDirCjs)) {
    return new Worker(sameDirCjs, { workerData: input });
  }
  const distCjs = path.resolve(__dirname, '..', 'dist', 'job-worker.cjs');
  if (fs.existsSync(distCjs)) {
    return new Worker(distCjs, { workerData: input });
  }
  const tsPath = path.join(__dirname, 'job-worker.ts');
  if (fs.existsSync(tsPath)) {
    return new Worker(tsPath, { workerData: input, execArgv: process.execArgv });
  }
  if (EMBEDDED_JOB_WORKER_CJS_BASE64) {
    const rawCode = Buffer.from(EMBEDDED_JOB_WORKER_CJS_BASE64, 'base64').toString('utf8');
    const wrappedCode = `'use strict';(function(){\n${rawCode}\n})();`;
    return new Worker(wrappedCode, { eval: true, workerData: input });
  }
  throw new Error('找不到背景工作模組 (job-worker)');
}

export class JobRunner {
  private current: ActiveJobRecord | null = null;
  private readonly logsByJobId = new Map<string, string>();
  private latestLogPath: string | null = null;
  private readonly heartbeatMs: number;
  private readonly onJobResult?: (kind: WorkerJobKind, data: unknown) => void;
  private readonly extraInput?: () => Partial<WorkerJobInput>;

  constructor(opts?: {
    heartbeatMs?: number;
    onJobResult?: (kind: WorkerJobKind, data: unknown) => void;
    /** 每個工作都要帶的欄位（例如只存在記憶體的倉庫密碼） */
    extraInput?: () => Partial<WorkerJobInput>;
  }) {
    this.heartbeatMs = opts?.heartbeatMs ?? 5000;
    this.onJobResult = opts?.onJobResult;
    this.extraInput = opts?.extraInput;
  }

  getBusyState(): { active: boolean; source?: string; startedAt?: string; kind?: WorkerJobKind } | false {
    if (!this.current || this.current.snapshot.status !== 'running') {
      return false;
    }
    return {
      active: true,
      source: this.current.snapshot.source,
      startedAt: this.current.snapshot.startedAt,
      kind: this.current.snapshot.kind,
    };
  }

  getCurrentJobState(): { job: JobSnapshot | null; lastEvents: JobStreamMessage[] } {
    if (!this.current) {
      return { job: null, lastEvents: [] };
    }
    return {
      job: { ...this.current.snapshot },
      lastEvents: this.current.events.slice(-40),
    };
  }

  getLogPath(jobId?: string): string | null {
    if (jobId && this.logsByJobId.has(jobId)) {
      return this.logsByJobId.get(jobId)!;
    }
    return this.latestLogPath;
  }

  startJob(args: {
    input: WorkerJobInput;
    cancellable: boolean;
    initialLabel: string;
    source?: string;
  }): ActiveJobRecord {
    if (this.current && this.current.snapshot.status === 'running') {
      throw new Error('另一個更新或分析工作正在進行中');
    }

    const jobId = `job_${Date.now().toString(36)}_${crypto.randomBytes(4).toString('hex')}`;
    const initialProgress: ProgressEvent = {
      type: 'progress',
      stage: 'init',
      label: args.initialLabel,
    };

    const worker = createJobWorker({ ...this.extraInput?.(), ...args.input });

    const record: ActiveJobRecord = {
      snapshot: {
        id: jobId,
        kind: args.input.kind,
        cancellable: args.cancellable,
        status: 'running',
        startedAt: new Date().toISOString(),
        finishedAt: null,
        source: args.source,
        logPath: null,
      },
      worker,
      lastProgress: initialProgress,
      events: [initialProgress],
      subscribers: new Set(),
      heartbeatTimer: null,
    };
    this.current = record;

    const broadcast = (msg: JobStreamMessage, isTerminal: boolean, recordEvent = true) => {
      if (recordEvent) {
        record.events.push(msg);
        if (record.events.length > 200) {
          record.events.splice(0, record.events.length - 200);
        }
      }
      const line = JSON.stringify(msg) + '\n';
      for (const sub of Array.from(record.subscribers)) {
        sub(line, isTerminal);
      }
      if (isTerminal) {
        record.subscribers.clear();
      }
    };

    // §4 第 164 行 & 驗收 11：至少每 10 秒送一行（此處每 5 秒重送上一行進度）
    record.heartbeatTimer = setInterval(() => {
      if (record.snapshot.status !== 'running') return;
      broadcast(record.lastProgress, false, false);
    }, this.heartbeatMs);
    record.heartbeatTimer.unref();

    const finishCleanup = () => {
      if (record.heartbeatTimer) {
        clearInterval(record.heartbeatTimer);
        record.heartbeatTimer = null;
      }
      record.worker = null;
    };

    worker.on('message', (msg: Record<string, unknown>) => {
      if (record.snapshot.status !== 'running') return;

      if (typeof msg.logPath === 'string' && msg.logPath) {
        record.snapshot.logPath = msg.logPath;
        this.logsByJobId.set(jobId, msg.logPath);
        this.latestLogPath = msg.logPath;
      }

      if (msg.type === 'progress' && msg.event) {
        const ev = msg.event as ProgressEvent;
        record.lastProgress = ev;
        broadcast(ev, false, true);
      } else if (msg.type === 'result') {
        record.snapshot.status = 'completed';
        record.snapshot.finishedAt = new Date().toISOString();
        finishCleanup();
        try {
          this.onJobResult?.(record.snapshot.kind, msg.data);
        } catch {
          // ignore callback errors
        }
        broadcast({ type: 'result', data: msg.data }, true, true);
      } else if (msg.type === 'error') {
        record.snapshot.status = 'failed';
        record.snapshot.finishedAt = new Date().toISOString();
        finishCleanup();
        broadcast(
          {
            type: 'error',
            code: String(msg.code ?? 'JOB_FAILED'),
            message: String(msg.message ?? '執行失敗'),
            ...(msg.extra && typeof msg.extra === 'object'
              ? { extra: msg.extra as Record<string, unknown> }
              : {}),
          },
          true,
          true,
        );
      }
    });

    worker.on('error', (err) => {
      if (record.snapshot.status !== 'running') return;
      record.snapshot.status = 'failed';
      record.snapshot.finishedAt = new Date().toISOString();
      finishCleanup();
      broadcast(
        {
          type: 'error',
          code: 'WORKER_CRASH',
          message: err.message,
        },
        true,
        true,
      );
    });

    worker.on('exit', (code) => {
      if (record.snapshot.status !== 'running') return;
      record.snapshot.status = 'failed';
      record.snapshot.finishedAt = new Date().toISOString();
      finishCleanup();
      broadcast(
        {
          type: 'error',
          code: 'WORKER_EXITED',
          message: `背景工作異常結束（代碼 ${code}）`,
        },
        true,
        true,
      );
    });

    return record;
  }

  async cancelCurrentJob(): Promise<boolean> {
    if (!this.current || this.current.snapshot.status !== 'running') {
      return false;
    }
    if (!this.current.snapshot.cancellable) {
      throw new Error('目前工作進行中不可取消，請勿關閉');
    }
    const rec = this.current;
    rec.snapshot.status = 'cancelled';
    rec.snapshot.finishedAt = new Date().toISOString();
    if (rec.heartbeatTimer) {
      clearInterval(rec.heartbeatTimer);
      rec.heartbeatTimer = null;
    }
    const w = rec.worker;
    rec.worker = null;
    if (w) {
      await w.terminate();
    }
    const cancelMsg: JobStreamMessage = {
      type: 'error',
      code: 'CANCELLED',
      message: '已取消',
    };
    rec.events.push(cancelMsg);
    const line = JSON.stringify(cancelMsg) + '\n';
    for (const sub of Array.from(rec.subscribers)) {
      sub(line, true);
    }
    rec.subscribers.clear();
    return true;
  }

  attachNdjsonStream(record: ActiveJobRecord, res: ServerResponse): void {
    res.writeHead(200, {
      'Content-Type': 'application/x-ndjson; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Job-Id': record.snapshot.id,
    });

    // 立即先送目前所有已累積事件（確保 < 300ms 立刻收到第一行進度，不出現空白凍結）
    for (const ev of record.events) {
      res.write(JSON.stringify(ev) + '\n');
    }

    if (record.snapshot.status !== 'running') {
      res.end();
      return;
    }

    const subscriber = (line: string, done: boolean) => {
      if (!res.writableEnded) {
        res.write(line);
        if (done) {
          res.end();
        }
      }
    };

    record.subscribers.add(subscriber);
    // 介面斷線時只移除訂閱，絕不中止背景工作 (§4.2 & §7.5)
    res.on('close', () => {
      record.subscribers.delete(subscriber);
    });
  }

  attachCurrentJobStream(res: ServerResponse): boolean {
    if (!this.current) return false;
    this.attachNdjsonStream(this.current, res);
    return true;
  }
}
