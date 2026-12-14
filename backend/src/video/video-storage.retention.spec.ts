import { VideoStorageService } from './video-storage.service';

describe('錄影保存政策：接續中斷的刪除（BUG-095）', () => {
  it('停在 DELETE_PENDING 超過 10 分鐘的片段會再交給刪除流程', async () => {
    const queries: Array<{ sql: string; params: unknown[] }> = [];
    const dataSource = {
      query: async (sql: string, params: unknown[] = []) => {
        queries.push({ sql, params });
        return sql.includes("status = 'DELETE_PENDING'") ? [{ id: 'stuck-1' }] : [];
      },
    };
    const service = Object.create(VideoStorageService.prototype) as VideoStorageService & Record<string, unknown>;
    Object.assign(service, {
      dataSource,
      logger: { warn: () => undefined },
      reconciler: { kick: () => undefined },
      paused: null,
      policy: async () => ({ retentionDays: 30, highWatermarkPct: 90, lowWatermarkPct: 80 }),
      numbers: async () => ({ usedBytes: 0, allowedBytes: 100, freeBytes: 100, minFreeBytes: 1 }),
    });
    const deletedBatches: Array<{ ids: string[]; reason: string }> = [];
    service.deleteSegments = async (ids: string[], reason: string) => {
      deletedBatches.push({ ids, reason });
      return ids.length;
    };
    const now = 1_800_000_000_000;
    const result = await service.retention(now);
    const stuckQuery = queries.find((q) => q.sql.includes("status = 'DELETE_PENDING'"));
    expect(stuckQuery?.params).toEqual([now - 10 * 60_000]);
    expect(deletedBatches).toContainEqual({ ids: ['stuck-1'], reason: '接續中斷的刪除' });
    expect(result.deleted).toBe(1);
  });
});
