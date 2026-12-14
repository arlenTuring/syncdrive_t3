import { liveTripStateOf } from './operation-shift.service';

const row = (patch: Partial<Parameters<typeof liveTripStateOf>[0]>) => ({
  order_id: 'O1', status: 'FAULTED', vehicle_code: 'PMS09', cancel_requested_at: null, closed_reason: null, cancel_source: null, ...patch,
});

describe('liveTripStateOf（BUG-074 班次今天的實際狀態）', () => {
  it('完成／執行中／待執行', () => {
    expect(liveTripStateOf(row({ status: 'END' })).order_status).toBe('completed');
    expect(liveTripStateOf(row({ status: 'PROCESSING' })).order_status).toBe('running');
    expect(liveTripStateOf(row({ status: 'PENDING' })).order_status).toBe('pending');
  });
  it('人工取消、改派、逾時、故障分得開', () => {
    expect(liveTripStateOf(row({ cancel_requested_at: '1', closed_reason: 'cancelled_by_center' })).order_status).toBe('cancelled');
    expect(liveTripStateOf(row({ cancel_requested_at: '1', cancel_source: 'rotation' })).order_status).toBe('reassigned');
    expect(liveTripStateOf(row({ cancel_requested_at: '1', closed_reason: 'expired_unstarted' })).order_status).toBe('expired');
    expect(liveTripStateOf(row({})).order_status).toBe('faulted');
  });
  it('帶出車號與訂單編號', () => {
    expect(liveTripStateOf(row({ status: 'END' }))).toEqual({ order_id: 'O1', vehicle_code: 'PMS09', order_status: 'completed' });
  });
});
