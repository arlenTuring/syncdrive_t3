import { EventEmitter } from 'node:events';
import { OperationShiftController } from './operation-shift.controller';
import { ScheduleEngineRunnerService, type ScheduleEngineProgress } from './schedule-engine.runner';

describe('ScheduleEngineRunnerService & OperationShiftController.runScheduleEngine', () => {
  it('能於後台背景執行緒跑完一次固定小輸入（含機動與整備設定）並回傳結果而不丟例外', async () => {
    const runner = new ScheduleEngineRunnerService();
    const progressStages: string[] = [];

    const result = await runner.generate(
      {
        shiftId: 'JEST-SMOKE-SHIFT',
        draft: {
          scheduleInfo: { name: '單元測試班表' },
          timeTemplate: { templateId: 'TT-1', attributeIntervals: {} },
          maintenanceTask: { skipped: false, taskId: 'MT-1' },
          routeGroups: {
            mapId: 't3-main-version',
            selectedRoutes: [],
            scheduleRowCount: 2,
          },
        },
        templateBody: {
          attributes: [{ id: 'attr-1', name: '一般時段', headwaySeconds: 300 }],
          intervals: [{ id: 'int-1', attributeId: 'attr-1', startMinute: 360, endMinute: 480 }],
          tasks: [
            { id: 'task-1', row: 1, taskType: 'passenger', startMinute: 360, endMinute: 480 },
            { id: 'task-2', row: 2, taskType: 'maneuver', startMinute: 360, endMinute: 480 },
          ],
        },
        maintenanceTaskBody: {
          editorVersion: 2,
          charging: { enabled: true, triggerBatteryPercent: 30, upperLimitPercent: 90 },
        },
        pointTopology: { nodes: [], edges: [] },
        areas: [],
      },
      {
        onProgress: (p) => progressStages.push(p.stage),
      },
    );

    expect(result).toBeDefined();
    expect(result.report).toBeDefined();
    expect(progressStages.length).toBeGreaterThan(0);
  });

  it('等待引擎期間會立即送出初始進度、定時重送最後一次進度，且結束後清除計時器不殘留', async () => {
    const fakeRunner = {
      generate: async (
        _input: unknown,
        options?: { onProgress?: (p: ScheduleEngineProgress) => void },
      ) => {
        await new Promise((r) => setTimeout(r, 20));
        options?.onProgress?.({ stage: 'transfer', message: '安排整備進出與轉場', fraction: 0.55 });
        await new Promise((r) => setTimeout(r, 95));
        return { plan: { timelines: [] }, report: { ok: true, errors: [], warnings: [] } };
      },
    };
    const moduleRef = { get: () => fakeRunner } as any;
    const controller = new OperationShiftController({} as any, moduleRef);
    controller.engineHeartbeatMs = 30;

    const req = new EventEmitter() as any;
    const written: string[] = [];
    const res = {
      writableEnded: false,
      setHeader: jest.fn(),
      flushHeaders: jest.fn(),
      write: jest.fn((chunk: string) => {
        written.push(chunk);
        return true;
      }),
      end: jest.fn(function (this: { writableEnded: boolean }) {
        this.writableEnded = true;
      }),
    } as any;

    await controller.runScheduleEngine({ input: {} }, req, res);

    const parsed = written.map((line) => JSON.parse(line.trim()));
    expect(parsed[0]).toEqual({
      type: 'progress',
      progress: { stage: 'normalize', message: '整理輸入、派車', fraction: 0 },
    });
    const transferHeartbeats = parsed.filter(
      (item) => item.type === 'progress' && item.progress?.stage === 'transfer',
    );
    expect(transferHeartbeats.length).toBeGreaterThanOrEqual(3);
    expect(parsed[parsed.length - 1].type).toBe('result');
    expect(res.writableEnded).toBe(true);

    const countAtEnd = written.length;
    await new Promise((r) => setTimeout(r, 80));
    expect(written.length).toBe(countAtEnd);
  });
});
