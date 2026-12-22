import { buildDailyReport, DEFAULT_ROTATION_RULES, type FleetCar, type PlanTask } from '@syncdrive/dispatch-rotation-core';
import { buildDailyReportInWorker } from './daily-report.runner';
import { VehicleRotationService } from './vehicle-rotation.service';

const HOUR = 3_600_000;
const car = (over: Partial<FleetCar>): FleetCar => ({
  code: 'PMS01', row: 1, onLine: true, currentKm: 10_600, lastRotationKm: 9_500, batteryPct: 80, restSince: null, hold: 'available', ...over,
});
const tasks: PlanTask[] = [9, 10, 11, 20].map((hour) => ({
  order_id: `T${hour}`, trip_code: `T${hour}`, vehicle_code: 'PMS01', timeline_row: 1,
  depart_at: hour * HOUR, arrive_at: hour * HOUR + 60_000, kind: 'passenger', origin: 'NW', destination: 'NW',
}));
const args = {
  tasks,
  cars: [car({}), car({ code: 'PMS10', row: 10, onLine: false, restSince: -2 * HOUR })],
  rules: { ...DEFAULT_ROTATION_RULES, takeoverRows: [10], windowStart: '00:00', windowEnd: '23:59' },
  now: 8 * HOUR, dayStart: 0, notBefore: 0,
};

describe('輪替報告在背景執行緒計算（2026-12-22 中午後端停 21.8 秒）', () => {
  it('結果跟直接算完全相同', async () => {
    const direct = buildDailyReport(args);
    expect(direct.orders.length + direct.blocked.length).toBeGreaterThan(0);
    expect(await buildDailyReportInWorker(args)).toEqual(direct);
  });

  it('背景計算出錯要回報，不能一直等', async () => {
    await expect(buildDailyReportInWorker({ ...args, tasks: null as never })).rejects.toThrow();
  });

  it('計算期間項目被確認：照新狀態重算，不用過時的結果覆蓋', async () => {
    const DAY = '2026-11-28';
    const transaction = jest.fn();
    const service = new VehicleRotationService(
      { transaction } as never, {} as never,
      { now: () => 0, operatingDay: () => DAY, testRun: () => null } as never, {} as never, {} as never,
    );
    const inner = service as never as Record<string, (...input: unknown[]) => Promise<unknown>>;
    jest.spyOn(inner, 'planFor').mockResolvedValue({ planned: [] });
    jest.spyOn(inner, 'rules').mockResolvedValue({ rules: args.rules, deployedAt: 1 });
    jest.spyOn(inner, 'fleet').mockResolvedValue([]);
    const row = (status: string) => [{ id: 'x', status, shunt_order: { outgoing: 'A', incoming: 'B', window: {}, changes: [] } }];
    let reads = 0;
    // 第一輪開始時待確認，算完再讀已經略過
    jest.spyOn(inner, 'items').mockImplementation(async (where) => {
      if (!String(where).startsWith('operating_day')) return [];
      reads += 1;
      return row(reads === 1 ? 'pending' : 'skipped');
    });
    await service.generate(DAY);
    expect(reads).toBe(4);
    expect(transaction).toHaveBeenCalledTimes(1);
  });
});
