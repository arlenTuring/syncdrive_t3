import {
  buildAdoption,
  dailyPlanCounts,
  describeSwitch,
  noPlanSummary,
  orderMatchesAdoption,
  summarizeDailyPlan,
  tripsInWindow,
  type DailyPlanAdoption,
  type DailyPlanOrderRow,
} from './daily-plan';

const DAY = '2026-10-06';
const T0 = new Date(2026, 9, 6, 6, 0, 0).getTime();
const MIN = 60_000;

function plannedItem(tripCode: string, kind: 'passenger' | 'movement' | 'maintenance', startMin: number, durMin = 20) {
  return { tripCode, kind, departAt: T0 + startMin * MIN, arriveAt: T0 + (startMin + durMin) * MIN };
}

function adopt(planned: ReturnType<typeof plannedItem>[], previous: DailyPlanAdoption | null = null, digest = 'v1', shiftId = 'S1', version = `ver-${digest}`) {
  return buildAdoption({
    operatingDay: DAY,
    shift: { id: shiftId, name: `班表${shiftId}`, version: null, updatedAt: 1 },
    planDigest: digest,
    planVersion: version,
    loadDigest: null,
    planned,
    scheduleTrips: planned.map((item) => ({ trip_code: item.tripCode, task_type: item.kind === 'passenger' ? 'passenger' : 'idle' })),
    skipped: 0,
    via: 'simulator',
    by: null,
    now: 1_000,
    previous,
  });
}

function order(tripCode: string, status: string, extra: Partial<DailyPlanOrderRow> = {}): DailyPlanOrderRow {
  return { orderId: `${tripCode}-${Math.random()}`, tripCode, status, planDigest: 'v1', closedReason: null, delayMinutes: 0, completedAt: null, ...extra };
}

describe('每日計畫', () => {
  const planned = [
    plannedItem('NT01', 'passenger', 0),
    plannedItem('TS01', 'passenger', 30),
    plannedItem('ST01', 'passenger', 60),
    // 次日凌晨 00:30 的班次仍屬原營運日
    plannedItem('NT99', 'passenger', 18 * 60 + 30),
    plannedItem('MVOUT-1', 'movement', -10),
    plannedItem('MT-1', 'maintenance', 200),
  ];

  it('總班次只算載客班次；整備、空車出入廠不算', () => {
    const adoption = adopt(planned);
    expect(adoption.passenger_trips.map((trip) => trip.code)).toEqual(['NT01', 'TS01', 'ST01', 'NT99']);
    expect(adoption.counts).toMatchObject({ passenger: 4, movement: 1, maintenance: 1 });
    expect(adoption.tasks.map((task) => task.classification)).toEqual([
      'movement', 'passenger', 'passenger', 'passenger', 'maintenance', 'passenger',
    ]);
    expect(adoption.passenger_trips.at(-1)!.start).toBeGreaterThan(T0 + 18 * 60 * MIN);
  });

  it('未指派且沒有執行訂單的計畫班次仍有穩定識別與正式分類', () => {
    const adoption = buildAdoption({
      operatingDay: DAY,
      shift: { id: 'S1', name: '班表', version: '3', updatedAt: 1 },
      planDigest: 'v1', planVersion: 'ver-v1', loadDigest: null, planned: [],
      scheduleTrips: [{ trip_code: 'UNASSIGNED-1', task_type: 'passenger', start: T0, end: T0 + 20 * MIN }],
      skipped: 1, via: 'manual', by: null, now: 1, previous: null,
    });
    expect(adoption.passenger_trips[0]).toMatchObject({
      id: `${DAY}:S1:v1:UNASSIGNED-1`, code: 'UNASSIGNED-1', classification: 'passenger', start: T0,
    });
    expect(adoption.tasks[0]).toMatchObject({ code: 'UNASSIGNED-1', vehicle_code: null });
    expect(summarizeDailyPlan(adoption, [], T0)).toMatchObject({ total_shifts: 1, completed_shifts: 0 });
  });

  it('24 小時視窗包含起點、不包含終點；05:00 邊界歸下一窗', () => {
    const adoption = adopt([
      plannedItem('AT-START', 'passenger', 0),
      plannedItem('INSIDE', 'passenger', 60),
      plannedItem('AT-END', 'passenger', 24 * 60),
    ]);
    expect(tripsInWindow(adoption, T0, T0 + 24 * 60 * MIN).map(trip => trip.code)).toEqual(['AT-START', 'INSIDE']);
  });

  it('同一個計畫班次重發、重試只算一次完成；完成數不超過分母', () => {
    const adoption = adopt(planned);
    const summary = summarizeDailyPlan(adoption, [
      order('NT01', 'FAULTED'),
      order('NT01', 'END', { completedAt: T0 + 19 * MIN }),
      order('NT01', 'END', { completedAt: T0 + 20 * MIN }),
    ], T0 + 25 * MIN);
    expect(summary).toMatchObject({ total_shifts: 4, completed_shifts: 1, remaining_shifts: 3, achievement_pct: 25 });
  });

  it('不同版本的訂單不計入，另外計數', () => {
    const adoption = adopt(planned);
    const summary = summarizeDailyPlan(adoption, [
      order('NT01', 'END', { planDigest: 'v0', completedAt: T0 + 20 * MIN }),
    ], T0 + 25 * MIN);
    expect(summary.completed_shifts).toBe(0);
    expect(summary.other_version_orders).toBe(1);
  });

  it('延誤只讀訂單的判定：完成或執行中 delayMinutes 大於 0；故障結案不算延誤，列為未達成', () => {
    const adoption = adopt(planned);
    const now = T0 + 90 * MIN;
    const summary = summarizeDailyPlan(adoption, [
      order('NT01', 'END', { completedAt: T0 + 22 * MIN, delayMinutes: 2 }), // 延誤，但完成
      order('TS01', 'PROCESSING', { delayMinutes: 40 }),
      order('ST01', 'FAULTED'), // 故障：不算延誤
    ], now);
    expect(summary).toMatchObject({ completed_shifts: 1, delayed_shifts: 2 });
    expect(summary.unachieved).toMatchObject({ faulted: 1, in_progress: 1, not_due: 1 });
  });

  it('判定是準點就不算延誤，統計不自己比時間', () => {
    const adoption = adopt(planned);
    const summary = summarizeDailyPlan(adoption, [order('NT01', 'END', { completedAt: T0 + 40 * MIN })], T0 + 30 * MIN);
    expect(summary.delayed_shifts).toBe(0);
  });

  it('中心端取消與故障分開列原因；沒執行、已過發車時間的列為已過時未執行', () => {
    const adoption = adopt(planned);
    const summary = summarizeDailyPlan(adoption, [
      order('NT01', 'FAULTED', { closedReason: 'cancelled_by_center' }),
    ], T0 + 120 * MIN);
    expect(summary.unachieved).toMatchObject({ cancelled: 1, not_run_overdue: 2, not_due: 1 });
    expect(summary.unachieved_line).toBe('未達成：取消 1、已過時未執行 2');
  });

  it('只執行部分時段：分母仍是整份計畫，沒跑的不消失也不變成完成', () => {
    const adoption = adopt(planned);
    const summary = summarizeDailyPlan(adoption, [order('TS01', 'END', { completedAt: T0 + 50 * MIN })], T0 + 55 * MIN);
    expect(summary).toMatchObject({ total_shifts: 4, completed_shifts: 1, remaining_shifts: 3 });
  });

  it('有計畫但沒有執行資料：總數照計畫、完成為零', () => {
    const summary = summarizeDailyPlan(adopt(planned), [], T0);
    expect(summary).toMatchObject({ state: 'ok', total_shifts: 4, completed_shifts: 0, delayed_shifts: 0, achievement_line: '達成了 0%' });
  });

  it('沒有每日計畫：明講尚未部署，不給零', () => {
    const summary = noPlanSummary(DAY, T0);
    expect(summary).toMatchObject({ state: 'no_plan', total_shifts: null, completed_shifts: null, achievement_line: '尚未部署每日計畫' });
  });

  it('換版本：保留歷史並說明切換；同一版本重新採用不變', () => {
    const first = adopt(planned);
    const same = adopt(planned, first);
    expect(describeSwitch(first, same)).toMatchObject({ changed: false, kind: 'same' });
    expect(same.history).toHaveLength(0);
    const second = adopt(planned.slice(0, 2), first, 'v2');
    expect(describeSwitch(first, second)).toMatchObject({ changed: true, kind: 'revised' });
    expect(second.history[0]).toMatchObject({ plan_digest: 'v1', passenger: 4 });
    const other = adopt(planned, second, 'v9', 'S2');
    expect(describeSwitch(second, other).kind).toBe('replaced');
    expect(other.history.map((item) => item.plan_digest)).toEqual(['v2', 'v1']);
  });
});

describe('dailyPlanCounts', () => {
  it('載客班被輪替取消、改由輪替單執行時仍算在每日計畫裡', () => {
    const planned = [plannedItem('TN0100', 'passenger', 0), plannedItem('OT0130', 'movement', 30)];
    const schedule = [
      { trip_code: 'TN0100', task_type: 'passenger' },
      { trip_code: 'TS0115', task_type: 'passenger' },
    ];
    expect(dailyPlanCounts(planned, schedule)).toEqual({ passenger: 2, movement: 1, maintenance: 0 });
  });
  describe('車輛輪替後的訂單（BUG-091）', () => {
    const planned = [
      plannedItem('NT01', 'passenger', 0),
      plannedItem('TS01', 'passenger', 30),
      plannedItem('ST01', 'passenger', 60),
    ];
    it('輪替改了展開摘要，但計畫版本相同的訂單仍算進這份計畫', () => {
      const adoption = adopt(planned, null, 'v1', 'S1', 'ver-A');
      const orders = [
        order('NT01', 'END'),
        // 20:39 輪替生效後發的單：摘要變了、版本沒變
        order('TS01', 'END', { planDigest: 'rotated', planVersion: 'ver-A' }),
        // 班表真的改過（版本不同）仍算其他版本
        order('ST01', 'END', { planDigest: 'rotated', planVersion: 'ver-B' }),
      ];
      const summary = summarizeDailyPlan(adoption, orders, T0 + 24 * 60 * MIN);
      expect(summary.completed_shifts).toBe(2);
      expect(summary.other_version_orders).toBe(1);
    });

    it('舊訂單或舊採用紀錄沒有版本：照舊比展開摘要', () => {
      expect(orderMatchesAdoption({ planDigest: 'v1' }, { plan_digest: 'v1', plan_version: 'ver-A' })).toBe(true);
      expect(orderMatchesAdoption({ planDigest: 'x', planVersion: 'ver-A' }, { plan_digest: 'v1' })).toBe(false);
      expect(orderMatchesAdoption({ planDigest: 'v1', planVersion: 'ver-A' }, { plan_digest: 'v1' })).toBe(true);
    });

    it('同一版本因輪替重新採用：不算切換，採用時間與歷史不變', () => {
      const first = adopt(planned, null, 'v1', 'S1', 'ver-A');
      const again = buildAdoption({
        operatingDay: DAY,
        shift: { id: 'S1', name: '班表S1', version: null, updatedAt: 1 },
        planDigest: 'rotated', planVersion: 'ver-A', loadDigest: null, planned,
        scheduleTrips: [], skipped: 0, via: 'deploy', by: null, now: 9_999, previous: first,
      });
      expect(again.adopted_at).toBe(first.adopted_at);
      expect(again.history).toEqual([]);
      expect(describeSwitch(first, again).changed).toBe(false);
    });
  });
});
