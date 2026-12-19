import type { PlannedDispatch } from './dispatch.plan';
import { applyRotationOverlay, assignByHandover, fleetAfterRotations, handoverDoneAt, type RotationOverlay } from '@syncdrive/dispatch-rotation-core';
import { vehicleForRow } from './dispatch.plan';

const planned = (orderId: string, departAt: number) => ({ orderId, departAt }) as PlannedDispatch;
const overlay = (over: Partial<RotationOverlay> = {}): RotationOverlay => ({
  operatingDay: '2026-11-03',
  effectiveDay: '2026-11-04',
  outgoing: 'PMS01',
  incoming: 'PMS10',
  handoverAt: null,
  shunts: [planned('S1', 5)],
  cancelledOrderIds: ['B'],
  ...over,
});

describe('車輛輪替對計畫的影響', () => {
  const fleet = ['PMS01', 'PMS02', 'PMS10'];

  it('生效日之前車隊順序不變，換手當天也不變', () => {
    expect(fleetAfterRotations(fleet, [overlay()], '2026-11-03')).toEqual(fleet);
  });

  it('生效日起兩台車對調列，之後每天都維持', () => {
    expect(fleetAfterRotations(fleet, [overlay()], '2026-11-04')).toEqual(['PMS10', 'PMS02', 'PMS01']);
    expect(fleetAfterRotations(fleet, [overlay()], '2026-11-09')).toEqual(['PMS10', 'PMS02', 'PMS01']);
  });

  it('連續輪替依序累積', () => {
    const second = overlay({ operatingDay: '2026-11-04', effectiveDay: '2026-11-05', outgoing: 'PMS02', incoming: 'PMS01' });
    expect(fleetAfterRotations(fleet, [overlay(), second], '2026-11-05')).toEqual(['PMS10', 'PMS01', 'PMS02']);
  });

  it('車已不在車隊就跳過，不會一台車佔兩列', () => {
    const result = fleetAfterRotations(['PMS01', 'PMS02'], [overlay()], '2026-11-04');
    expect(result).toEqual(['PMS01', 'PMS02']);
    expect(new Set(result).size).toBe(result.length);
  });

  it('換手當天取消指定任務並加上調車，依時間排序', () => {
    const result = applyRotationOverlay([planned('A', 1), planned('B', 3), planned('C', 9)], [overlay()], '2026-11-03');
    expect(result.map((item) => item.orderId)).toEqual(['A', 'S1', 'C']);
  });

  it('生效日也會拿掉清單裡的任務，但不再加調車', () => {
    const result = applyRotationOverlay([planned('B', 3), planned('C', 9)], [overlay()], '2026-11-04');
    expect(result.map((item) => item.orderId)).toEqual(['C']);
  });

  it('別天的計畫不受影響', () => {
    const plan = [planned('B', 3)];
    expect(applyRotationOverlay(plan, [overlay()], '2026-11-05')).toEqual(plan);
  });

  describe('對調看換手完成的時刻，不看生效日 00:00', () => {
    // 換手落在生效日 00:29～00:35（午夜之後）
    const DAY_START = Date.parse('2026-11-04T00:00:00+08:00');
    const at = (minute: number) => DAY_START + minute * 60_000;
    const late = overlay({ handoverAt: at(35) });
    const task = (orderId: string, minute: number, timelineRow: number) =>
      ({ orderId, departAt: at(minute), timelineRow, vehicleCode: vehicleForRow(timelineRow, ['PMS10', 'PMS02', 'PMS01']) }) as PlannedDispatch;

    it('生效日換手完成之前還是原本的順序，之後才對調', () => {
      expect(fleetAfterRotations(fleet, [late], '2026-11-04', at(6))).toEqual(fleet);
      expect(fleetAfterRotations(fleet, [late], '2026-11-04', at(35))).toEqual(['PMS10', 'PMS02', 'PMS01']);
      expect(fleetAfterRotations(fleet, [late], '2026-11-04')).toEqual(['PMS10', 'PMS02', 'PMS01']);
      // 之後的日子不看時刻，一律對調
      expect(fleetAfterRotations(fleet, [late], '2026-11-05', at(-24 * 60))).toEqual(['PMS10', 'PMS02', 'PMS01']);
    });

    it('生效日 00:06 開始的停站卡（換手 00:35 才完成）派給原本那台車，換手後的卡派給接替車', () => {
      const result = assignByHandover([task('S040006', 6, 1), task('OT040130', 90, 1), task('M3', 6, 3)], fleet, [late], '2026-11-04', vehicleForRow);
      expect(result.map((item) => [item.orderId, item.vehicleCode])).toEqual([
        ['S040006', 'PMS01'],
        ['OT040130', 'PMS10'],
        ['M3', 'PMS10'],
      ]);
    });

    it('午夜前就換好：生效日整天都是對調後的順序（跟以前一樣）', () => {
      const early = overlay({ handoverAt: at(-25) });
      const result = assignByHandover([task('S040006', 6, 1)], fleet, [early], '2026-11-04', vehicleForRow);
      expect(result[0].vehicleCode).toBe('PMS10');
    });

    it('換手當天：換手完成之後開始的卡就給對調後的車，不用等到生效日（一張卡只由一台車做）', () => {
      const evening = overlay({ handoverAt: at(-60) }); // 換手當天 23:00 完成
      expect(fleetAfterRotations(fleet, [evening], '2026-11-03', at(-90))).toEqual(fleet);
      expect(fleetAfterRotations(fleet, [evening], '2026-11-03', at(-60))).toEqual(['PMS10', 'PMS02', 'PMS01']);
      const result = assignByHandover(
        [task('S010', -120, 1), task('M030', -30, 3), task('P010', -20, 1)],
        fleet,
        [evening],
        '2026-11-03',
        vehicleForRow,
      );
      expect(result.map((item) => [item.orderId, item.vehicleCode])).toEqual([
        ['S010', 'PMS01'],
        ['M030', 'PMS01'],
        ['P010', 'PMS10'],
      ]);
    });

    it('換手完成時刻＝為換手加開的調車都開完', () => {
      expect(handoverDoneAt([
        { kind: 'add', at: at(29), durationMs: 60_000 },
        { kind: 'add', at: at(31), durationMs: 120_000 },
        { kind: 'reassign', at: at(90) },
      ])).toBe(at(33));
      expect(handoverDoneAt([])).toBeNull();
      expect(handoverDoneAt(null)).toBeNull();
    });
  });
});
