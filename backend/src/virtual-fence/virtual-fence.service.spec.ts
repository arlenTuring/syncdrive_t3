import { BadRequestException } from '@nestjs/common';
import { VirtualFenceService } from './virtual-fence.service';

/** 全域參數的車輛最高設計車速（BUG-036） */
function foundationWithMax(max: number) {
  return {
    assertWithinVehicleMaxSpeed: async (label: string, value: unknown) => {
      if (value != null && Number(value) > max) throw new BadRequestException(`${label}最多 ${max} km/h（全域參數的車輛最高設計車速）`);
    },
  };
}

function harness(rows: unknown[] = [], max = 40) {
  const calls: Array<{ sql: string; params: unknown[] }> = [];
  const dataSource = {
    query: jest.fn(async (sql: string, params: unknown[] = []) => {
      calls.push({ sql, params });
      return rows;
    }),
  };
  return { service: new VirtualFenceService(dataSource as never, foundationWithMax(max) as never), calls };
}

const baseFence = { name: '北區限速', enabled: true, coverage: [{ trackId: 't1', label: 'T1' }], speedLimitKmh: 10 };

describe('VirtualFenceService（BUG-002）', () => {
  it('拒絕格式不對的編號、地圖、名稱與速限', async () => {
    const { service } = harness();
    await expect(service.upsert('bad id', 'map-1', baseFence, 'u1')).rejects.toBeInstanceOf(BadRequestException);
    await expect(service.upsert('vf-abc-123', '../x', baseFence, 'u1')).rejects.toBeInstanceOf(BadRequestException);
    await expect(service.upsert('vf-abc-123', 'map-1', { ...baseFence, name: ' ' }, 'u1')).rejects.toBeInstanceOf(BadRequestException);
    await expect(service.upsert('vf-abc-123', 'map-1', { ...baseFence, speedLimitKmh: 80 }, 'u1')).rejects.toBeInstanceOf(BadRequestException);
    await expect(service.upsert('vf-abc-123', 'map-1', { ...baseFence, coverage: 'x' }, 'u1')).rejects.toBeInstanceOf(BadRequestException);
  });

  it('存檔帶操作者，回傳是否新增', async () => {
    const row = {
      id: 'vf-abc-123', map_id: 'map-1', name: '北區限速', enabled: true,
      data: { ...baseFence, id: 'vf-abc-123', mapId: 'map-1' },
      created_at: '100', created_by: 'u1', updated_at: '100', updated_by: 'u1', inserted: true,
    };
    const { service, calls } = harness([row]);
    const result = await service.upsert('vf-abc-123', 'map-1', baseFence, 'u1');
    expect(result.created).toBe(true);
    expect(result.fence).toMatchObject({ id: 'vf-abc-123', mapId: 'map-1', speedLimitKmh: 10, createdAt: 100 });
    expect(calls[0].params[6]).toBe('u1');
  });

  it('速限上限照全域參數的車輛最高設計車速（BUG-036）', async () => {
    const row = {
      id: 'vf-abc-123', map_id: 'map-1', name: '北區限速', enabled: true,
      data: { ...baseFence, speedLimitKmh: 50, id: 'vf-abc-123', mapId: 'map-1' },
      created_at: '100', created_by: 'u1', updated_at: '100', updated_by: 'u1', inserted: true,
    };
    await expect(harness([row], 40).service.upsert('vf-abc-123', 'map-1', { ...baseFence, speedLimitKmh: 50 }, 'u1'))
      .rejects.toThrow('圍籬速限最多 40 km/h');
    const result = await harness([row], 60).service.upsert('vf-abc-123', 'map-1', { ...baseFence, speedLimitKmh: 50 }, 'u1');
    expect(result.fence).toMatchObject({ speedLimitKmh: 50 });
  });

  it('編號已用在別張地圖時不覆蓋', async () => {
    const { service } = harness([]);
    await expect(service.upsert('vf-abc-123', 'map-2', baseFence, 'u1')).rejects.toThrow('別張地圖');
  });
});
