import { RotationOverlayStore } from '../dispatch/rotation-overlay.store';
import { RotationRuntimeStore } from './rotation.store';
import { doneButShuntFailed, VehicleRotationService } from './vehicle-rotation.service';

/**
 * BUG-065／066（2026-12-14）：加速或重播測試寫入的輪替紀錄要能辨識，正式營運不採用，回到實際時間後清除；
 * 紀錄是已完成、調車單卻異常結束時，畫面不能再寫已完成。
 */
describe('測試時鐘留下的輪替紀錄（BUG-065）', () => {
  const clockFor = (run: string | null) => ({ now: () => 0, operatingDay: () => '2026-12-14', testRun: () => run });

  it('派遣讀輪替結果：正式營運只讀沒有標記的；重播中只多讀同一次重播的', async () => {
    for (const run of [null, 'replay:r1']) {
      const query = jest.fn().mockResolvedValue([]);
      const store = new RotationOverlayStore({ query } as never, clockFor(run) as never);
      await store.overlaysUntil('2026-12-14');
      const [sql, params] = query.mock.calls[0] as [string, unknown[]];
      expect(sql).toMatch(/clock_run IS NULL OR clock_run = \$2::text/);
      expect(params).toEqual(['2026-12-14', run]);
    }
  });

  it('輪替監看只看正式營運（或同一次重播）的項目', async () => {
    const query = jest.fn().mockResolvedValue([]);
    const store = new RotationRuntimeStore({ query } as never, clockFor(null) as never);
    await store.openItems();
    const [sql, params] = query.mock.calls[0] as [string, unknown[]];
    expect(sql).toMatch(/clock_run IS NULL OR clock_run = \$1::text/);
    expect(params).toEqual([null]);
  });

  it('回到實際時間就清掉所有測試時鐘的項目與報告；重播中只留同一次重播的', async () => {
    for (const run of [null, 'replay:r1']) {
      const query = jest.fn().mockResolvedValue([]);
      const service = new VehicleRotationService({ query } as never, {} as never, clockFor(run) as never, {} as never, {} as never);
      await (service as unknown as { purgeTestRuns: () => Promise<void> }).purgeTestRuns();
      const calls = query.mock.calls as Array<[string, unknown[]]>;
      expect(calls.map(([sql]) => sql.match(/DELETE FROM (\w+)/)?.[1])).toEqual(['vehicle_rotation_items', 'vehicle_rotation_reports']);
      for (const [sql, params] of calls) {
        expect(sql).toMatch(/clock_run IS NOT NULL AND clock_run IS DISTINCT FROM \$1::text/);
        expect(params).toEqual([run]);
      }
    }
  });
});

describe('紀錄已完成、調車單異常結束：畫面寫失敗（BUG-066）', () => {
  const steps = (depart: string, arrive: string, back: string) => [
    { key: 'depart', status: depart },
    { key: 'arrive', status: arrive },
    { key: 'takeover', status: 'done' },
    { key: 'return', status: back },
  ];

  it('接替或回場的調車單異常就是失敗', () => {
    expect(doneButShuntFailed('done', steps('fault', 'fault', 'fault'))).toBe(true);
    expect(doneButShuntFailed('done', steps('done', 'done', 'fault'))).toBe(true);
  });

  it('全部完成、或被換車照設計原地待命，仍是已完成；其他狀態不改', () => {
    expect(doneButShuntFailed('done', steps('done', 'done', 'done'))).toBe(false);
    expect(doneButShuntFailed('done', steps('done', 'done', 'warn'))).toBe(false);
    expect(doneButShuntFailed('aborted', steps('fault', 'fault', 'fault'))).toBe(false);
    expect(doneButShuntFailed('confirmed', steps('fault', 'waiting', 'waiting'))).toBe(false);
  });
});
