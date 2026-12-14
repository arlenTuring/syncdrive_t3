import { NotificationService, deviationMessage } from './notification.service';

describe('NotificationService（BUG-062 頁首通知）', () => {
  it('偏差訊息寫出車、班次、計畫時間', () => {
    expect(
      deviationMessage({ vehicle: 'PMS03', trip_code: 'T0612', start: Date.parse('2026-12-13T01:05:00Z') }),
    ).toBe('車輛 PMS03，班次 T0612，計畫 09:05 開始。詳見車輛運行班表。');
    expect(
      deviationMessage({ vehicle: 'PMS03', trip_code: 'T0612', start: Date.parse('2026-12-13T01:05:00Z') }, 'Asia/Tokyo'),
    ).toBe('車輛 PMS03，班次 T0612，計畫 10:05 開始。詳見車輛運行班表。');
  });

  it('運行班表偏差轉成通知：太舊的先標掉，其餘照等級發出並寫回 notified_at', async () => {
    const calls: Array<{ sql: string; params: unknown[] }> = [];
    const dataSource = {
      query: async (sql: string, params: unknown[] = []) => {
        calls.push({ sql, params });
        if (sql.includes('SELECT id, title, detail')) {
          return [
            { id: '7', title: 'PMS01 T1：故障', detail: { flag: 'faulted', vehicle: 'PMS01', trip_code: 'T1' }, operating_day: '2026-12-13', at: '1' },
            { id: '8', title: 'PMS02 T2：晚開始', detail: { flag: 'started_late', vehicle: 'PMS02', trip_code: 'T2' }, operating_day: '2026-12-13', at: '2' },
          ];
        }
        return [];
      },
    };
    const service = new NotificationService(dataSource as never);
    expect(await service.pumpRunScheduleDeviations()).toBe(2);
    const inserts = calls.filter((call) => call.sql.includes('INSERT INTO notifications'));
    expect(inserts.map((call) => call.params[0])).toEqual(['ERROR', 'WARNING']);
    expect(inserts.map((call) => call.params[5])).toEqual(['rsl:7', 'rsl:8']);
    expect(calls[0].sql).toContain('at < $2 OR at > $3');
    expect(calls.at(-1)!.sql).toContain('UPDATE vehicle_run_schedule_log SET notified_at');
    expect(calls.at(-1)!.params[1]).toEqual(['7', '8']);
  });
});
