import { withoutUnknownOrder } from './vehicle-eta.service';

describe('withoutUnknownOrder（BUG-052 車端殘留的舊單不對外）', () => {
  const op = { order_id: '261212-S052047', trip_code: 'S052047', vehicle_phase: 'RUNNING', current_leg: { target_station_id: 't3_u' } } as never;
  it('中心查不到的單：拿掉訂單、班次、目標站，保留車況', () => {
    const out = withoutUnknownOrder(op, new Set()) as Record<string, unknown>;
    expect(out.order_id).toBeUndefined();
    expect(out.trip_code).toBeUndefined();
    expect(out.current_leg).toBeUndefined();
    expect(out.vehicle_phase).toBe('RUNNING');
  });
  it('中心有的單原樣保留', () => {
    expect(withoutUnknownOrder(op, new Set(['261212-S052047']))).toBe(op);
  });
  it('沒能核對（null）時原樣保留；沒有訂單也原樣', () => {
    expect(withoutUnknownOrder(op, null)).toBe(op);
    const idle = { vehicle_phase: 'IDLE' } as never;
    expect(withoutUnknownOrder(idle, new Set())).toBe(idle);
  });
});
