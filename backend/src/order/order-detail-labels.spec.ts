import { orderDelayMinutes } from './scheduled-order.service';
import { OrderStatus } from '../database/entities/operation-order.entity';

describe('訂單延誤分鐘（BUG-069）', () => {
  it('完成比計畫結束晚一分鐘以上才算延誤', () => {
    expect(orderDelayMinutes({ status: OrderStatus.END, plannedEnd: '1000', completedAt: String(1000 + 450_980) } as never)).toBe(8);
    expect(orderDelayMinutes({ status: OrderStatus.END, plannedEnd: '1000', completedAt: '30000' } as never)).toBeNull();
    expect(orderDelayMinutes({ status: OrderStatus.FAULTED, plannedEnd: '1000', completedAt: '900000' } as never)).toBeNull();
  });
});

import { ScheduledOrderService } from './scheduled-order.service';

describe('待執行的單提示車輛不可用（BUG-073）', () => {
  const redis = {
    isOffline: async (code: string) => code === 'PMS05',
    getOperationUpdate: async (code: string) => (code === 'PMS03' ? { vehicle_phase: 'FAULTED' } : null),
    getHealth: async () => ({ overall_health: 'OK' }),
  };
  const service = Object.create(ScheduledOrderService.prototype) as ScheduledOrderService & Record<string, unknown>;
  (service as unknown as { redis: unknown }).redis = redis;
  const later = Date.now() + 3_600_000;
  const item = (vehicle_code: string, category = 'pending', status_hint: string | null = null) => ({ category, vehicle_code, planned_start: later, status_hint });

  it('故障、離線的車加提示；在線正常、已結束的單不加', async () => {
    const out = await (service as unknown as { annotateVehicleAvailability: (items: unknown[]) => Promise<Array<{ status_hint: string | null }>> })
      .annotateVehicleAvailability([item('PMS03'), item('PMS05', 'pending', '尚未下發'), item('PMS01'), item('PMS03', 'completed')]);
    expect(out[0].status_hint).toContain('故障中');
    expect(out[1].status_hint).toBe('尚未下發・PMS05 離線，這張單可能無法執行');
    expect(out[2].status_hint).toBeNull();
    expect(out[3].status_hint).toBeNull();
  });
});
