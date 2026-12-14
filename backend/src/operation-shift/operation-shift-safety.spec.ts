import { NotFoundException } from '@nestjs/common';
import { OperationShiftService } from './operation-shift.service';
import {
  buildPlanFingerprint,
  resolveOperationShiftPublishCheckState,
} from './operation-shift-list.util';
import {
  buildSafetySettingsFingerprint,
  runStoredShiftSafetyCheck,
} from './safety/schedule-safety';
import {
  OperationShift,
  OperationShiftUsageStatus,
} from '../database/entities/operation-shift.entity';

/**
 * 發布／部署前的獨立安全重驗。名稱與時刻都只是測試資料。
 *
 * 路線 A → B：行駛 120 秒，B 停 30 秒。兩條時間線的班次時刻由 fixture 決定：
 * 錯開就安全；同一刻從 A 發車就是站位碰撞。
 */
const ROUTES = [
  {
    routeId: 'route-ab',
    routeName: 'A>B',
    stationIds: ['station-a', 'station-b'],
    stationDwells: [
      {
        stationId: 'station-a',
        stationName: 'A',
        dwellSeconds: 0,
        dwellRequired: false,
      },
      {
        stationId: 'station-b',
        stationName: 'B',
        dwellSeconds: 30,
        dwellRequired: true,
        dwellMode: 'seconds',
      },
    ],
    avgTravelTimeSeconds: 120,
    minTravelTimeSeconds: 120,
    dwellSlackSeconds: 0,
    switchBufferAfterSeconds: 0,
  },
];

function trip(row: number, startMinute: number) {
  return {
    id: `trip-${row}`,
    timelineRow: row,
    taskType: 'passenger',
    source: 'template_bar',
    routeId: 'route-ab',
    anchorStartMinute: startMinute,
    plannedStartMinute: startMinute,
    plannedEndMinute: startMinute + 2.5,
    travelSeconds: 120,
    dwellSeconds: 30,
  };
}

function fixture(options: { secondTripMinute: number; storedSafe?: boolean }) {
  const plan = {
    timelines: [
      { row: 1, blocks: [trip(1, 600)] },
      { row: 2, blocks: [trip(2, options.secondTripMinute)] },
    ],
  };
  const body: Record<string, unknown> = {
    selectedRoutes: ROUTES,
    collisionProtectionSeconds: 30,
    maintenanceSectionCodeBySection: {},
    scheduleOutput: { plan },
  };
  // 前端存的「通過」紀錄（後端不能只相信它）
  (body.scheduleOutput as Record<string, unknown>).publishCheck = {
    checkedAt: '2026-01-01T00:00:00Z',
    planFingerprint: buildPlanFingerprint(plan),
    settingsFingerprint: buildSafetySettingsFingerprint({
      selectedRoutes: ROUTES,
      collisionProtectionSeconds: 30,
      sectionCodes: {},
    }),
    publishSafe: options.storedSafe ?? true,
    publishBlockingCount: options.storedSafe === false ? 1 : 0,
  };
  const row = {
    id: 'shift',
    body,
    usageStatus: OperationShiftUsageStatus.IDLE,
  } as unknown as OperationShift;
  const query = {
    update: jest.fn().mockReturnThis(),
    set: jest.fn().mockReturnThis(),
    where: jest.fn().mockReturnThis(),
    andWhere: jest.fn().mockReturnThis(),
    execute: jest.fn(),
  };
  const repo = {
    findOne: jest.fn().mockResolvedValue(row),
    save: jest.fn().mockImplementation((r: unknown) => r),
    createQueryBuilder: jest.fn().mockReturnValue(query),
  };
  const mapService = { getPublishedMapLibrary: jest.fn() };
  return {
    body,
    plan,
    row,
    repo,
    service: new OperationShiftService(repo as never, mapService as never),
  };
}

describe('部署前的獨立安全重驗', () => {
  for (const method of ['deployShift'] as const) {
    it(`${method}：前端標示通過、實際有站位碰撞，要拒絕，而且不改動任何班表`, async () => {
      const f = fixture({ secondTripMinute: 600, storedSafe: true });
      await expect(f.service[method]('shift')).rejects.toThrow(
        '禁止部署',
      );
      expect(f.repo.save).not.toHaveBeenCalled();
      expect(f.repo.createQueryBuilder).not.toHaveBeenCalled();
    });

    it(`${method}：實際安全就放行（不管存的紀錄）`, async () => {
      const f = fixture({ secondTripMinute: 630, storedSafe: false });
      await f.service[method]('shift');
      expect(f.repo.save).toHaveBeenCalled();
    });

    it(`${method}：缺路線停靠設定或碰撞保護時間，要拒絕並說缺什麼`, async () => {
      const f = fixture({ secondTripMinute: 630 });
      delete f.body.collisionProtectionSeconds;
      await expect(f.service[method]('shift')).rejects.toThrow('碰撞保護時間');
      const g = fixture({ secondTripMinute: 630 });
      g.body.selectedRoutes = [];
      await expect(g.service[method]('shift')).rejects.toThrow('路線停靠設定');
      expect(f.repo.save).not.toHaveBeenCalled();
      expect(g.repo.save).not.toHaveBeenCalled();
    });
  }

  it('應開的發車脈衝沒有車開：後端重驗也擋（同一份規則），並指出是哪個脈衝', async () => {
    const f = fixture({ secondTripMinute: 630, storedSafe: true });
    const pulse = (pulseId: string, departureSecond: number, status: string) => ({
      pulseId,
      departureSecond,
      headwaySeconds: 360,
      intervalId: 'slot-a',
      routeId: 'route-ab',
      status,
      ...(status === 'unserved' ? { reason: '沒有任何一列能合法承接' } : {}),
    });
    f.plan.timelines.forEach((timeline) => {
      const block = timeline.blocks[0] as Record<string, unknown>;
      block.cycleChainId = `cycle-${timeline.row}`;
      block.servicePulseId = `p${timeline.row}`;
    });
    (f.plan as Record<string, unknown>).servicePulses = [
      pulse('p1', 36000, 'assigned'),
      pulse('p2', 37800, 'assigned'),
      pulse('p3', 39600, 'unserved'),
    ];
    const result = runStoredShiftSafetyCheck(f.body, null);
    expect(result.publishSafe).toBe(false);
    expect(result.blockingIssues.map((issue) => issue.code)).toEqual(['UNSERVED_SERVICE_PULSE']);
    expect(result.blockingIssues[0].message).toContain('11:00:00');
    await expect(f.service.deployShift('shift')).rejects.toThrow('UNSERVED_SERVICE_PULSE');
    expect(f.repo.save).not.toHaveBeenCalled();

    (f.plan as Record<string, unknown>).servicePulses = [
      pulse('p1', 36000, 'assigned'),
      pulse('p2', 37800, 'assigned'),
    ];
    expect(runStoredShiftSafetyCheck(f.body, null).publishSafe).toBe(true);
  });

  it('排班引擎產生、卻沒有應開明細的舊班表：核對不了，要擋', () => {
    const f = fixture({ secondTripMinute: 630 });
    (f.plan.timelines[0].blocks[0] as Record<string, unknown>).cycleChainId = 'cycle-1';
    const result = runStoredShiftSafetyCheck(f.body, null);
    expect(result.publishSafe).toBe(false);
    expect(result.blockingIssues.map((issue) => issue.code)).toContain('SERVICE_DEMAND_UNVERIFIABLE');
  });

  it('有移動卡卻拿不到地圖路網：不能當作沒問題', () => {
    const f = fixture({ secondTripMinute: 630 });
    f.plan.timelines[0].blocks.push({
      ...trip(1, 700),
      id: 'move-1',
      taskType: 'dispatch',
      source: 'yard_exit_move',
      routeId: '',
    });
    const result = runStoredShiftSafetyCheck(f.body, null);
    expect(result.publishSafe).toBe(false);
    expect(result.missing.join('')).toContain('地圖路網');
  });

  it('移動卡經過沒有行駛時間的路段：不能當 0 秒，要擋下並指出哪一段', () => {
    const f = fixture({ secondTripMinute: 630 });
    f.plan.timelines[0].blocks.push({
      ...trip(1, 700),
      id: 'move-1',
      taskType: 'dispatch',
      source: 'yard_entry_move',
      routeId: '',
      yardMoveViaLabels: ['A', 'Gate', 'Pit'],
    } as ReturnType<typeof trip>);
    const topology = {
      nodes: [
        { id: 'a', label: 'A', kind: 'docking', stationId: 'station-a' },
        { id: 'gate', label: 'Gate', kind: 'waypoint' },
        { id: 'pit', label: 'Pit', kind: 'facility' },
      ],
      edges: [
        {
          id: 'e1',
          fromNodeId: 'a',
          toNodeId: 'gate',
          avgTravelTimeSeconds: 20,
          minTravelTimeSeconds: 20,
        },
        {
          id: 'e2',
          fromNodeId: 'gate',
          toNodeId: 'pit',
          avgTravelTimeSeconds: null,
          minTravelTimeSeconds: null,
        },
      ],
    };
    const result = runStoredShiftSafetyCheck(f.body, topology);
    expect(result.publishSafe).toBe(false);
    const missing = result.blockingIssues.find(
      (issue) => issue.code === 'MISSING_TRAVEL_TIME',
    );
    expect(missing?.message).toContain('「Gate」→「Pit」');
  });
});

describe('清單上的檢查狀態', () => {
  it('舊紀錄（沒記設定指紋）不能沿用', () => {
    const f = fixture({ secondTripMinute: 630 });
    const check = (
      f.body.scheduleOutput as Record<string, Record<string, unknown>>
    ).publishCheck;
    expect(resolveOperationShiftPublishCheckState(f.body)).toBe('ready');
    delete check.settingsFingerprint;
    expect(resolveOperationShiftPublishCheckState(f.body)).toBe('unchecked');
  });

  it('設定改了（停靠秒數、碰撞保護）舊結論失效', () => {
    const f = fixture({ secondTripMinute: 630 });
    f.body.collisionProtectionSeconds = 60;
    expect(resolveOperationShiftPublishCheckState(f.body)).toBe('unchecked');
    const g = fixture({ secondTripMinute: 630 });
    g.body.selectedRoutes = [
      {
        ...ROUTES[0],
        stationDwells: [
          ROUTES[0].stationDwells[0],
          { ...ROUTES[0].stationDwells[1], dwellSeconds: 40 },
        ],
      },
    ];
    expect(resolveOperationShiftPublishCheckState(g.body)).toBe('unchecked');
  });

  it('班表改了舊結論失效；紀錄自相矛盾（通過卻有問題數）不算通過', () => {
    const f = fixture({ secondTripMinute: 630 });
    f.plan.timelines[1].blocks[0].plannedStartMinute = 631;
    expect(resolveOperationShiftPublishCheckState(f.body)).toBe('unchecked');
    const g = fixture({ secondTripMinute: 630 });
    (
      g.body.scheduleOutput as Record<string, Record<string, unknown>>
    ).publishCheck.publishBlockingCount = 1;
    expect(resolveOperationShiftPublishCheckState(g.body)).toBe('blocked');
  });
});

describe('對外班表讀哪一份', () => {
  const row = (body: Record<string, unknown>, id: string, usage: OperationShiftUsageStatus) =>
    ({ id, name: id, body, usageStatus: usage, updatedAt: '1790446966554' }) as unknown as OperationShift;

  it('有部署中的班表就讀它（正式時刻），不看誰比較新', async () => {
    const f = fixture({ secondTripMinute: 630 });
    const repo = {
      findOne: jest.fn().mockResolvedValue(row(f.body, 'deployed', OperationShiftUsageStatus.IN_USE)),
      find: jest.fn().mockResolvedValue([row(f.body, 'newer', OperationShiftUsageStatus.IDLE)]),
    };
    const service = new OperationShiftService(repo as never, { getPublishedMapLibrary: jest.fn() } as never);
    const result = await service.getTimetableTrips({});
    expect(result.meta.shift_id).toBe('deployed');
    expect(result.meta.source).toBe('in_use');
  });

  it('沒有部署中的班表：取最新儲存、有排班結果的那份，標明僅供參考', async () => {
    const f = fixture({ secondTripMinute: 630 });
    const repo = {
      findOne: jest.fn().mockResolvedValue(null),
      find: jest.fn().mockResolvedValue([row({}, 'empty', OperationShiftUsageStatus.IDLE), row(f.body, 'saved', OperationShiftUsageStatus.IDLE)]),
    };
    const service = new OperationShiftService(repo as never, { getPublishedMapLibrary: jest.fn() } as never);
    const result = await service.getTimetableTrips({});
    expect(result.meta.shift_id).toBe('saved');
    expect(result.meta.source).toBe('latest_saved');
  });

  it('一份班表都沒有：404 帶固定代碼 NO_TIMETABLE（BUG-052）', async () => {
    const repo = { findOne: jest.fn().mockResolvedValue(null), find: jest.fn().mockResolvedValue([]) };
    const service = new OperationShiftService(repo as never, { getPublishedMapLibrary: jest.fn() } as never);
    for (const call of [() => service.getTimetableTrips({}), () => service.getStationEtas({})]) {
      const error = await call().catch((e: unknown) => e);
      expect(error).toBeInstanceOf(NotFoundException);
      expect((error as NotFoundException).getResponse()).toMatchObject({ statusCode: 404, error: 'NO_TIMETABLE', detail: expect.stringContaining('找不到可讀取的班表') });
    }
  });
});

describe('停用再部署、使用中不能編輯（2026-11-21）', () => {
  it('已有別份使用中：部署回 409 要求先停用，不改動任何班表', async () => {
    const f = fixture({ secondTripMinute: 630 });
    const other = { id: 'other', name: '模擬正線_1118', usageStatus: OperationShiftUsageStatus.IN_USE } as unknown as OperationShift;
    f.repo.findOne.mockImplementation(async (opts: { where: { id?: string; usageStatus?: string } }) => (opts.where.usageStatus ? other : f.row));
    await expect(f.service.deployShift('shift')).rejects.toThrow('請先停用目前使用中的班表「模擬正線_1118」');
    expect(f.repo.save).not.toHaveBeenCalled();
  });

  it('停用：使用中改成閒置並記下停用時間；不是使用中的回錯誤', async () => {
    const f = fixture({ secondTripMinute: 630 });
    (f.row as unknown as { usageStatus: string }).usageStatus = OperationShiftUsageStatus.IN_USE;
    const saved = await f.service.stopShift('shift', { reviewerName: 'Luna' });
    expect(saved.usage_status).toBe(OperationShiftUsageStatus.IDLE);
    expect((f.row.body.deployment as { stoppedBy?: string }).stoppedBy).toBe('Luna');
    await expect(f.service.stopShift('shift')).rejects.toThrow('不是使用中');
  });

  it('使用中的班表不能編輯；未使用的可以編輯，班表沒有草稿／發布狀態', async () => {
    const f = fixture({ secondTripMinute: 630 });
    (f.service as unknown as { isShiftNameUnique: () => Promise<boolean> }).isShiftNameUnique = async () => true;
    (f.row as unknown as { usageStatus: string }).usageStatus = OperationShiftUsageStatus.IN_USE;
    await expect(f.service.updateDraft('shift', { name: 'x', body: f.body })).rejects.toThrow('使用中的班表無法編輯');

    (f.row as unknown as { usageStatus: string }).usageStatus = OperationShiftUsageStatus.IDLE;
    const saved = await f.service.updateDraft('shift', { name: 'x', body: { ...f.body, scheduleOutput: { plan: { timelines: [] } } } });
    expect(saved.usage_status).toBe(OperationShiftUsageStatus.IDLE);
    expect(saved).not.toHaveProperty('publish_status');
  });
});
