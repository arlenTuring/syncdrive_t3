import type { PlannedDispatch } from '../dispatch/dispatch.plan';
import {
  collectCards,
  compareVersions,
  deviations,
  generateTimeOn,
  laneOf,
  parseSettings,
  planChanges,
  planDaysFor,
  targetDayAt,
  windowFor,
  type LiveOrder,
  type RunCard,
} from '@syncdrive/dispatch-rotation-core';

const at = (iso: string) => Date.parse(`${iso}+08:00`);
const settings = { generateAt: '20:00', beforeHours: 2, afterHours: 6 };

const item = (orderId: string, vehicleCode: string, from: string, to: string, kind: PlannedDispatch['kind'] = 'passenger') =>
  ({
    orderId,
    vehicleCode,
    kind,
    tripCode: orderId,
    cardLabel: '',
    maintenance: null,
    origin: { name: 'A' },
    destination: { name: 'B' },
    departAt: at(from),
    arriveAt: at(to),
  }) as unknown as PlannedDispatch;

describe('車輛運行班表', () => {
  it('12/6 20:00 產出 12/7 的班表：12/6 22:00 到 12/8 06:00', () => {
    const window = windowFor('2026-12-07', settings);
    expect(window.start).toBe(at('2026-12-06T22:00:00'));
    expect(window.end).toBe(at('2026-12-08T06:00:00'));
    expect(generateTimeOn('2026-12-06', settings)).toBe(at('2026-12-06T20:00:00'));
  });

  it('負數小時：當日 02:00 起、隔日前 2 小時止', () => {
    const window = windowFor('2026-12-07', { generateAt: '20:00', beforeHours: -2, afterHours: -2 });
    expect(window.start).toBe(at('2026-12-07T02:00:00'));
    expect(window.end).toBe(at('2026-12-07T22:00:00'));
  });

  it('過了產出時刻看明天那張，還沒到看今天那張', () => {
    expect(targetDayAt(at('2026-12-06T19:59:00'), settings)).toBe('2026-12-06');
    expect(targetDayAt(at('2026-12-06T20:00:00'), settings)).toBe('2026-12-07');
  });

  it('設定檢查：時間格式、整數小時、至少一小時', () => {
    expect(parseSettings({ generateAt: '07:30', beforeHours: 0, afterHours: 0 })).toEqual({ generateAt: '07:30', beforeHours: 0, afterHours: 0 });
    expect(() => parseSettings({ generateAt: '24:00', beforeHours: 0, afterHours: 0 })).toThrow('HH:MM');
    expect(() => parseSettings({ generateAt: '20:00', beforeHours: 1.5, afterHours: 0 })).toThrow('整數');
    expect(() => parseSettings({ generateAt: '20:00', beforeHours: -12, afterHours: -12 })).toThrow('至少');
  });

  it('每台車分三列：載客與月台上的暫停在正線、場區整備在整備、進出場與輪替在調度', () => {
    const window = windowFor('2026-12-07', settings);
    const hold = { ...item('P1', 'PMS01', '2026-12-07T06:40:00', '2026-12-07T06:45:00', 'maintenance'), stationHold: true };
    const cards = collectCards({
      plans: [{
        day: '2026-12-07',
        planned: [
          item('T1', 'PMS01', '2026-12-07T06:00:00', '2026-12-07T06:40:00'),
          hold,
          item('C1', 'PMS01', '2026-12-07T08:00:00', '2026-12-07T09:00:00', 'maintenance'),
          item('OT1', 'PMS01', '2026-12-07T05:50:00', '2026-12-07T06:00:00', 'movement'),
          item('W1', 'PMS02', '2026-12-07T01:00:00', '2026-12-07T02:00:00', 'maintenance'),
        ],
      }],
      rotationLegs: [{ operatingDay: '2026-12-07', legs: [{ ...item('W1', 'PMS02', '2026-12-07T01:00:00', '2026-12-07T02:00:00', 'maintenance'), role: 'stay' }] }],
      window,
    });
    expect(Object.fromEntries(cards.map((card) => [card.id, card.lane]))).toEqual({ T1: 'line', P1: 'line', C1: 'yard', OT1: 'dispatch', W1: 'dispatch' });
    expect(laneOf('maintenance')).toBe('yard');
  });

  it('跨午夜的卡屬於前一天的計畫，所以前後各多看一天', () => {
    expect(planDaysFor(windowFor('2026-12-07', settings))).toEqual(['2026-12-05', '2026-12-06', '2026-12-07', '2026-12-08']);
  });

  it('只收範圍內的卡；輪替段標成輪替，同編號的計畫卡以輪替段為準；被取代的段不列', () => {
    const window = windowFor('2026-12-07', settings);
    const cards = collectCards({
      plans: [
        { day: '2026-12-06', planned: [item('early', 'PMS01', '2026-12-06T20:00:00', '2026-12-06T21:00:00'), item('S1', 'PMS02', '2026-12-06T23:00:00', '2026-12-06T23:10:00', 'movement')] },
        { day: '2026-12-07', planned: [item('T1', 'PMS01', '2026-12-07T06:00:00', '2026-12-07T06:40:00')] },
      ],
      rotationLegs: [
        {
          operatingDay: '2026-12-06',
          legs: [
            { ...item('S1', 'PMS02', '2026-12-06T23:00:00', '2026-12-06T23:10:00', 'movement'), role: 'in' },
            { ...item('S2', 'PMS01', '2026-12-06T23:20:00', '2026-12-06T23:30:00', 'movement'), role: 'out', superseded: true },
          ],
        },
      ],
      window,
    });
    expect(cards.map((card) => [card.id, card.kind, card.rotationRole])).toEqual([
      ['T1', 'passenger', null],
      ['S1', 'rotation', 'in'],
    ]);
  });

  const card = (over: Partial<RunCard> = {}): RunCard => ({
    id: 'T1',
    vehicle: 'PMS01',
    kind: 'passenger',
    lane: 'line',
    baseKind: 'passenger',
    tripCode: 'T1',
    label: 'T1',
    badge: null,
    from: 'A',
    to: 'B',
    start: at('2026-12-07T06:00:00'),
    end: at('2026-12-07T06:40:00'),
    planDay: '2026-12-07',
    rotationRole: null,
    ...over,
  });

  it('計畫變更：新增、取消、改時間、換車', () => {
    expect(planChanges(card(), undefined)).toEqual(['removed']);
    expect(planChanges(undefined, card())).toEqual(['added']);
    expect(planChanges(card(), card({ start: card().start + 30_000 }))).toEqual([]);
    expect(planChanges(card(), card({ start: card().start + 60_000, vehicle: 'PMS02' }))).toEqual(['retimed', 'reassigned']);
    expect(compareVersions([card(), card({ id: 'X' })], [card({ vehicle: 'PMS02' }), card({ id: 'Y' })])).toEqual({
      added: 1,
      removed: 1,
      retimed: 0,
      reassigned: 1,
    });
  });

  const order = (over: Partial<LiveOrder> = {}): LiveOrder => ({
    orderId: 'T1',
    planOrderId: null,
    vehicle: 'PMS01',
    status: 'PENDING',
    plannedStart: null,
    plannedEnd: null,
    startedAt: null,
    endedAt: null,
    cancelRequested: false,
    closedReason: null,
    tripCode: 'T1',
    ...over,
  });

  it('執行偏差：過時未開始、晚開始、超時、故障、派給別台車', () => {
    const start = card().start;
    expect(deviations(card(), order(), start + 60_000)).toEqual([]);
    expect(deviations(card(), undefined, start + 180_000)).toEqual(['not_started']);
    expect(deviations(card(), order({ status: 'PROCESSING', startedAt: start + 180_000 }), start + 200_000)).toEqual(['started_late']);
    expect(deviations(card(), order({ status: 'PROCESSING', startedAt: start }), card().end + 180_000)).toEqual(['overrun']);
    expect(deviations(card(), order({ status: 'END', startedAt: start, endedAt: card().end }), card().end + 999_000)).toEqual([]);
    expect(deviations(card(), order({ status: 'FAULTED', startedAt: start }), start + 60_000)).toEqual(['faulted']);
    expect(deviations(card(), order({ vehicle: 'PMS02', status: 'PROCESSING', startedAt: start }), start + 60_000)).toEqual(['vehicle_mismatch']);
    expect(deviations(card(), order({ cancelRequested: true }), start + 999_000)).toEqual(['cancelled']);
  });

  it('中心端取消後車端回 FAULTED 是取消不是故障；輪替換車寫已改派、過期寫逾時結案', () => {
    const start = card().start;
    const cancelledByCenter = { status: 'FAULTED', cancelRequested: true, closedReason: 'cancelled_by_center' };
    expect(deviations(card(), order(cancelledByCenter), start + 999_000)).toEqual(['cancelled']);
    expect(deviations(card(), order({ ...cancelledByCenter, cancelSource: 'rotation' }), start + 999_000)).toEqual(['rotated']);
    expect(deviations(card(), order({ status: 'FAULTED', cancelRequested: true, closedReason: 'expired_unstarted' }), start + 999_000)).toEqual(['expired']);
    // 被別張單取代的單原本就故障過，照樣算故障
    expect(deviations(card(), order({ status: 'FAULTED', cancelRequested: true, closedReason: 'superseded', startedAt: start }), start + 60_000)).toEqual(['faulted']);
  });
});
