import { describe, expect, it } from 'vitest';
import type { RunCard, ScheduleView } from '../vehicle-run-schedule/runScheduleData';
import { buildDayRows, formatHm } from './buildDayRows';
import type { ShiftRow } from './types';

const DAY = '2026-12-11';
const at = (h: number, m: number) => new Date(2026, 11, 11, h, m).getTime();

function card(id: string, over: Partial<RunCard>): RunCard {
  return {
    id,
    vehicle: 'PMS01',
    kind: 'passenger',
    baseKind: 'passenger',
    tripCode: id,
    label: '上行',
    badge: null,
    from: 'S2W',
    to: 'T3',
    start: at(10, 0),
    end: at(10, 6),
    planDay: DAY,
    rotationRole: null,
    published: null,
    state: 'planned',
    actual: null,
    flags: [],
    flag_labels: [],
    ...over,
  };
}

function view(cards: RunCard[]): ScheduleView {
  return {
    schedule: { id: 's', operating_day: DAY, window_start: 0, window_end: 0, trigger: 'auto', settings: {} as never, generated_at: 0, generated_by: null, live: true, is_latest: true },
    settings: {} as never,
    now: 0,
    next_generate_at: 0,
    vehicles: [],
    cards,
  };
}

const liveRow = (over: Partial<ShiftRow>): ShiftRow => ({
  shiftKey: 'O-RUN',
  tripCode: 'TN1',
  directionLabel: '上行',
  vehicleCode: 'PMS01',
  routeStations: '[{"name":"S2W"},{"name":"T3"},{"name":"N2W"}]',
  segmentIndex: 1,
  segmentRemainPct: 40,
  legDistanceMax: {},
  statusLabel: '延遲+3分',
  statusBg: '',
  statusColor: '',
  departTime: '09:54',
  orderStatus: 'PROCESSING',
  ...over,
});

describe('班表部署管理：整天班次（deploy.html）', () => {
  it('列整天：行駛中在前、未發車依時間、已完成排最後且新的在前；調度與整備卡不進正線', () => {
    const rows = buildDayRows(view([
      card('DONE1', { start: at(9, 0), state: 'done', actual: { order_id: 'O-D1', vehicle: 'PMS01', started_at: at(9, 1), ended_at: at(9, 7), status: 'END' } }),
      card('DONE2', { start: at(9, 30), state: 'done', actual: { order_id: 'O-D2', vehicle: 'PMS01', started_at: at(9, 30), ended_at: at(9, 36), status: 'END' } }),
      card('NEXT2', { start: at(10, 42) }),
      card('NEXT1', { start: at(10, 6), state: 'issued', actual: { order_id: 'O-N1', vehicle: 'PMS02', started_at: null, ended_at: null, status: 'PENDING' } }),
      card('RUN', { start: at(9, 54), state: 'running', actual: { order_id: 'O-RUN', vehicle: 'PMS01', started_at: at(9, 59), ended_at: null, status: 'PROCESSING' } }),
      card('MOVE', { kind: 'movement', baseKind: 'movement', label: '出廠' }),
      card('CHG', { kind: 'maintenance', baseKind: 'maintenance', label: '充電', badge: '充電' }),
      card('OLD', { planDay: '2026-12-10' }),
    ]), [liveRow({})], 'line')!;

    expect(rows.map((row) => row.tripCode)).toEqual(['RUN', 'NEXT1', 'NEXT2', 'DONE2', 'DONE1']);
    expect(rows.map((row) => row.statusLabel)).toEqual(['延遲+3分', '未發車', '未發車', '已完成', '已完成']);
    // 行駛中沿用即時那一列（路線三站、進度），時間換成「預計 → 實際」
    expect(rows[0].routeStations).toContain('N2W');
    expect(rows[0].departTime).toBe(`${formatHm(at(9, 54))} → ${formatHm(at(9, 59))}`);
    // 未發車只寫預計時間；還沒發單的不能看詳情
    expect(rows[2].departTime).toBe(formatHm(at(10, 42)));
    expect(rows[2].hasOrder).toBe(false);
    expect(rows[1].hasOrder).toBe(true);
    expect(rows[1].shiftKey).toBe('O-N1');
    expect(rows[1].vehicleCode).toBe('PMS02');
    // 已完成畫到終點
    expect(rows[3].routeDone).toBe(true);
  });

  it('整備頁籤只列整備區的工作，任務類型用卡上的徽章', () => {
    const rows = buildDayRows(view([
      card('CHG', { kind: 'maintenance', baseKind: 'maintenance', label: '充電', badge: '充電' }),
      card('STBY', { kind: 'maintenance', baseKind: 'maintenance', label: '待命', badge: '待命' }),
      card('TRIP', {}),
    ]), [], 'yard')!;
    expect(rows.map((row) => row.tripCode)).toEqual(['CHG']);
    expect(rows[0].maintTypeLabel).toBe('充電');
  });

  it('取消的班次依原因寫短名稱：輪替換車已改派、過期逾時結案、其他已取消', () => {
    const rows = buildDayRows(view([
      card('ROT', { state: 'cancelled', flags: ['rotated'], flag_labels: ['已改派'] }),
      card('EXP', { start: at(10, 1), state: 'cancelled', flags: ['expired'], flag_labels: ['逾時結案'] }),
      card('CAN', { start: at(10, 2), state: 'cancelled', flags: ['cancelled'], flag_labels: ['已取消'] }),
    ]), [], 'line')!;
    expect(Object.fromEntries(rows.map((row) => [row.tripCode, row.statusLabel]))).toEqual({ ROT: '已改派', EXP: '逾時結案', CAN: '已取消' });
  });

  it('運行班表還沒產出就回 null，表格退回即時查詢', () => {
    expect(buildDayRows(null, [], 'line')).toBeNull();
    expect(buildDayRows({ ...view([]), schedule: null }, [], 'line')).toBeNull();
  });
});
