import { Worker } from 'node:worker_threads';
import type { buildDailyReport } from '@syncdrive/dispatch-rotation-core';

type ReportArgs = Parameters<typeof buildDailyReport>[0];
type Report = ReturnType<typeof buildDailyReport>;

const WORKER_SCRIPT = `
'use strict';
const { parentPort, workerData } = require('node:worker_threads');
const core = require(workerData.corePath);
parentPort.postMessage(core.buildDailyReport(workerData.args));
`;

/** 在背景執行緒算輪替報告：一次要算十幾二十秒，放在主執行緒會讓整個後端停住（2026-12-22 實測 21.8 秒） */
export function buildDailyReportInWorker(args: ReportArgs): Promise<Report> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(WORKER_SCRIPT, {
      eval: true,
      workerData: { corePath: require.resolve('@syncdrive/dispatch-rotation-core'), args },
    });
    worker.once('message', resolve);
    worker.once('error', reject);
    // 已經收到結果時 reject 不會有作用
    worker.once('exit', (code) => reject(new Error(`輪替報告背景執行緒沒有回傳結果就結束（exit ${code}）`)));
  });
}
