import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { OperationOrder, OrderStatus } from '../database/entities/operation-order.entity';
import { OrderActionState } from '../database/entities/order-action-state.entity';
import { OrderEvent } from '../database/entities/order-event.entity';
import { OrderMqttPublisher } from './order-mqtt.publisher';
import { OrderRouteService } from './order-route.service';
import { OrderService } from './order.service';
import { DatasourceInvalidationService } from '../events/datasource-invalidation.service';
import { MapService } from '../map/map.service';
import { EXPIRED_UNSTARTED_REASON, isUnstartedExpired, UNSTARTED_EXPIRE_GRACE_MS } from './unstarted-expiry';
import { isAbandonedUnstarted } from '../vehicle-rotation/vehicle-rotation.service';

const NOW = 1_800_000_000_000;

describe('isUnstartedExpired', () => {
  it('計畫結束超過寬限才算放棄；寬限內仍可能因前一班晚到而晚發', () => {
    expect(isUnstartedExpired(NOW - UNSTARTED_EXPIRE_GRACE_MS - 1, NOW)).toBe(true);
    expect(isUnstartedExpired(String(NOW - UNSTARTED_EXPIRE_GRACE_MS - 1), NOW)).toBe(true);
    expect(isUnstartedExpired(NOW - UNSTARTED_EXPIRE_GRACE_MS, NOW)).toBe(false);
    expect(isUnstartedExpired(NOW - 60_000, NOW)).toBe(false);
  });

  it('沒有計畫結束不算', () => {
    expect(isUnstartedExpired(null, NOW)).toBe(false);
    expect(isUnstartedExpired(0, NOW)).toBe(false);
  });
});

describe('isAbandonedUnstarted（輪替判斷舊車手上的任務）', () => {
  const old = NOW - 16 * 3600_000;
  it('2026-12-11 PMS07 的 261210-NT0834：開跑時錯過、待執行 16 小時，不算手上的任務', () => {
    expect(isAbandonedUnstarted({ status: 'PENDING', startedAt: null, plannedEnd: old }, NOW)).toBe(true);
  });

  it('開始過的、執行中的、還沒過期的單照樣算', () => {
    expect(isAbandonedUnstarted({ status: 'PENDING', startedAt: old, plannedEnd: old }, NOW)).toBe(false);
    expect(isAbandonedUnstarted({ status: 'PROCESSING', startedAt: null, plannedEnd: old }, NOW)).toBe(false);
    expect(isAbandonedUnstarted({ status: 'PENDING', startedAt: null, plannedEnd: NOW - 60_000 }, NOW)).toBe(false);
    expect(isAbandonedUnstarted({ status: 'PENDING', startedAt: null, plannedEnd: null }, NOW)).toBe(false);
  });
});

describe('OrderService.expireUnstartedOrders', () => {
  let service: OrderService;
  let rows: OperationOrder[];
  const publishCancel = jest.fn();
  const emitOrderLifecycle = jest.fn();

  const order = (id: string, plannedEnd: number, payload: Record<string, unknown> = {}, status = OrderStatus.PENDING) =>
    ({ id, vehicleCode: 'PMS07', status, plannedEnd: String(plannedEnd), payload }) as OperationOrder;

  beforeEach(async () => {
    publishCancel.mockReset();
    emitOrderLifecycle.mockReset();
    rows = [];
    const qb = {
      where: () => qb,
      andWhere: () => qb,
      // 查詢條件由資料庫做；這裡回傳全部，讓服務自己的二次檢查也被測到
      getMany: () => Promise.resolve(rows),
    };
    const repo = {
      createQueryBuilder: () => qb,
      findOne: ({ where: { id } }: { where: { id: string } }) => Promise.resolve(rows.find((row) => row.id === id) ?? null),
      save: (row: OperationOrder) => Promise.resolve(row),
    };
    const noop = {} as never;
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        OrderService,
        { provide: getRepositoryToken(OperationOrder), useValue: repo },
        { provide: getRepositoryToken(OrderActionState), useValue: noop },
        { provide: getRepositoryToken(OrderEvent), useValue: noop },
        { provide: OrderMqttPublisher, useValue: { publishCancel } },
        { provide: OrderRouteService, useValue: noop },
        { provide: DatasourceInvalidationService, useValue: { emitOrderLifecycle } },
        { provide: MapService, useValue: noop },
      ],
    }).compile();
    service = module.get(OrderService);
  });

  it('過期又沒開始過的待執行單：結案成 FAULTED、記原因與取消，並通知車端', async () => {
    const ghost = order('261210-NT0834', NOW - 16 * 3600_000);
    rows.push(ghost);
    expect(await service.expireUnstartedOrders(NOW)).toEqual(['261210-NT0834']);
    expect(ghost.status).toBe(OrderStatus.FAULTED);
    expect(ghost.payload.closed_reason).toBe(EXPIRED_UNSTARTED_REASON);
    expect(ghost.payload.cancel_requested_at).toEqual(expect.any(Number));
    expect(ghost.completedAt).toEqual(expect.any(String));
    expect(publishCancel).toHaveBeenCalledWith('PMS07', '261210-NT0834');
    expect(emitOrderLifecycle).toHaveBeenCalledTimes(1);
  });

  it('寬限內、開始過、已要求取消、已不是待執行的單都不動', async () => {
    const recent = order('A', NOW - 60_000);
    const started = order('B', NOW - 16 * 3600_000, { op_started_at: NOW - 17 * 3600_000 });
    const cancelling = order('C', NOW - 16 * 3600_000, { cancel_requested_at: NOW - 3600_000 });
    const running = order('D', NOW - 16 * 3600_000, {}, OrderStatus.PROCESSING);
    rows.push(recent, started, cancelling, running);
    expect(await service.expireUnstartedOrders(NOW)).toEqual([]);
    expect(rows.map((row) => row.status)).toEqual([OrderStatus.PENDING, OrderStatus.PENDING, OrderStatus.PENDING, OrderStatus.PROCESSING]);
    expect(publishCancel).not.toHaveBeenCalled();
    expect(emitOrderLifecycle).not.toHaveBeenCalled();
  });
});
