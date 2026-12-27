import { VehicleRunScheduleService } from './vehicle-run-schedule.service';

type Query = { sql: string; params: unknown[] };

function service(existingKeys: string[] = []) {
  const queries: Query[] = [];
  const dataSource = {
    query: jest.fn(async (sql: string, params: unknown[] = []) => {
      queries.push({ sql, params });
      if (sql.startsWith('SELECT dedupe_key')) return existingKeys.map((dedupe_key) => ({ dedupe_key }));
      return [];
    }),
  };
  const clock = { now: () => 1_000, operatingDay: () => '2026-12-17' };
  const target = new VehicleRunScheduleService(dataSource as never, {} as never, clock as never);
  const logMany = (scheduleId: string, keys: string[]) =>
    (target as unknown as { logMany: (id: string, entries: unknown[]) => Promise<void> }).logMany(
      scheduleId,
      keys.map((dedupeKey) => ({ scheduleId, kind: 'deviation', title: dedupeKey, detail: {}, dedupeKey, notify: true })),
    );
  const inserts = () => queries.filter((item) => item.sql.includes('INSERT INTO vehicle_run_schedule_log'));
  return { logMany, inserts, queries };
}

describe('VehicleRunScheduleService 更新紀錄寫入', () => {
  it('同一份班表每分鐘再看到的變更與偏差只寫一次，而且一次多筆寫進去', async () => {
    const { logMany, inserts } = service(['S1|a|faulted']);
    await logMany('S1', ['S1|a|faulted', 'S1|b|not_started', 'S1|c|overrun']);
    expect(inserts()).toHaveLength(1);
    // 已經寫過的那筆不再送；新的兩筆一次送出，每筆 9 個參數
    expect(inserts()[0].params).toHaveLength(18);
    expect(inserts()[0].params).toContain('S1|b|not_started');
    expect(inserts()[0].params).not.toContain('S1|a|faulted');

    await logMany('S1', ['S1|a|faulted', 'S1|b|not_started', 'S1|c|overrun']);
    expect(inserts()).toHaveLength(1);
  });

  it('上千筆分批寫，每批不超過 500 筆', async () => {
    const { logMany, inserts } = service();
    await logMany('S2', Array.from({ length: 1_201 }, (_, index) => `S2|${index}|not_started`));
    expect(inserts().map((item) => item.params.length / 9)).toEqual([500, 500, 201]);
  });

  it('換了一份班表就重新讀那份已寫過的紀錄', async () => {
    const { logMany, queries } = service();
    await logMany('S1', ['S1|a|faulted']);
    await logMany('S2', ['S2|a|faulted']);
    expect(queries.filter((item) => item.sql.startsWith('SELECT dedupe_key')).map((item) => item.params[0])).toEqual(['S1', 'S2']);
  });
});

describe('VehicleRunScheduleService 改設定', () => {
  const HOUR = 3_600_000;
  const midnight = Date.parse('2026-12-27T00:00:00+08:00');

  function setup() {
    const windows: Array<{ day: unknown; start: number; end: number }> = [];
    const dataSource = {
      query: jest.fn(async (sql: string, params: unknown[] = []) => {
        if (sql.startsWith('SELECT setting_value')) {
          return [{ setting_value: { settings: { generateAt: '20:00', beforeHours: 2, afterHours: 6 } }, updated_at: null, updated_by: null }];
        }
        if (sql.startsWith('SELECT DISTINCT operating_day')) return [{ operating_day: '2026-12-27' }];
        if (sql.includes('INSERT INTO vehicle_run_schedules')) windows.push({ day: params[1], start: Number(params[2]), end: Number(params[3]) });
        return [];
      }),
    };
    const clock = { now: () => midnight - 3 * HOUR, operatingDay: () => '2026-12-26', testRun: () => null };
    const engine = { planForDay: async () => null };
    return { windows, target: new VehicleRunScheduleService(dataSource as never, engine as never, clock as never) };
  }

  it('涵蓋範圍改了，已產出的班表立刻照新範圍重產', async () => {
    const { windows, target } = setup();
    await target.saveSettings({ generateAt: '20:00', beforeHours: 0, afterHours: 3 }, 'tester');
    expect(windows).toEqual([{ day: '2026-12-27', start: midnight, end: midnight + 27 * HOUR }]);
  });

  it('只改產出時間不重產', async () => {
    const { windows, target } = setup();
    await target.saveSettings({ generateAt: '19:00', beforeHours: 2, afterHours: 6 }, 'tester');
    expect(windows).toEqual([]);
  });
});
