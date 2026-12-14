import { hasExpectedRevision, staleRevision } from '../common/revision';
import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { SystemFoundationSettingsService } from '../system-health/system-foundation-settings.service';

export interface FenceRow {
  id: string;
  map_id: string;
  name: string;
  enabled: boolean;
  data: Record<string, unknown>;
  created_at: number;
  created_by: string | null;
  updated_at: number;
  updated_by: string | null;
}

const ID_PATTERN = /^vf-[a-z0-9-]{3,60}$/i;
const MAP_ID_PATTERN = /^[A-Za-z0-9._-]{1,128}$/;
const MAX_FENCE_BYTES = 256 * 1024;

/** 虛擬圍籬（BUG-002）：存在後端，同一張地圖大家看到同一份 */
@Injectable()
export class VirtualFenceService {
  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly foundation: SystemFoundationSettingsService,
  ) {}

  async list(mapId: string) {
    assertMapId(mapId);
    const rows: Array<FenceRow & { created_at: string; updated_at: string }> = await this.dataSource.query(
      `SELECT * FROM virtual_fences WHERE map_id = $1 ORDER BY name`,
      [mapId],
    );
    return rows.map(toFence);
  }

  async exists(id: string) {
    if (!ID_PATTERN.test(id)) throw new BadRequestException('圍籬編號格式不正確');
    const rows: unknown[] = await this.dataSource.query(`SELECT 1 FROM virtual_fences WHERE id = $1`, [id]);
    return rows.length > 0;
  }

  /** 新增或更新；回傳存好的圍籬與是否為新增 */
  async upsert(id: string, mapId: string, fence: Record<string, unknown>, actor: string, expectedRevision?: unknown) {
    if (!ID_PATTERN.test(id)) throw new BadRequestException('圍籬編號格式不正確');
    assertMapId(mapId);
    const name = String(fence.name ?? '').trim();
    if (!name) throw new BadRequestException('圍籬名稱不可空白');
    if (name.length > 200) throw new BadRequestException('圍籬名稱太長');
    if (!Array.isArray(fence.coverage)) throw new BadRequestException('圍籬缺少涵蓋範圍');
    const speed = fence.speedLimitKmh;
    if (speed != null && !(Number.isFinite(Number(speed)) && Number(speed) > 0)) {
      throw new BadRequestException('圍籬速限要大於 0 km/h');
    }
    // 上限是全域參數的車輛最高設計車速（BUG-036）
    await this.foundation.assertWithinVehicleMaxSpeed('圍籬速限', speed);
    const { createdAt: _c, createdBy: _cb, updatedAt: _u, updatedBy: _ub, ...content } = fence;
    const data = { ...content, id, mapId };
    if (Buffer.byteLength(JSON.stringify(data)) > MAX_FENCE_BYTES) throw new BadRequestException('圍籬資料太大');
    const now = Date.now();
    const [row] = await this.dataSource.query(
      `INSERT INTO virtual_fences (id, map_id, name, enabled, data, created_at, created_by, updated_at, updated_by)
       VALUES ($1, $2, $3, $4, $5::jsonb, $6, $7, $6, $7)
       ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name, enabled = EXCLUDED.enabled, data = EXCLUDED.data,
         updated_at = EXCLUDED.updated_at, updated_by = EXCLUDED.updated_by
       WHERE virtual_fences.map_id = EXCLUDED.map_id
         AND ($8::bigint IS NULL OR virtual_fences.updated_at = $8::bigint)
       RETURNING *, (xmax = 0) AS inserted`,
      [id, mapId, name, fence.enabled !== false, JSON.stringify(data), Math.max(now, Number(expectedRevision ?? 0) + 1), actor,
        hasExpectedRevision(expectedRevision) ? String(expectedRevision) : null],
    );
    if (!row) {
      const [current] = await this.dataSource.query(`SELECT map_id FROM virtual_fences WHERE id = $1`, [id]);
      if (current && current.map_id === mapId) throw staleRevision('這個圍籬');
      throw new BadRequestException('圍籬編號已用在別張地圖');
    }
    return { fence: toFence(row), created: Boolean(row.inserted) };
  }

  async remove(id: string) {
    const rows = await this.dataSource.query(`DELETE FROM virtual_fences WHERE id = $1 RETURNING *`, [id]);
    const deleted = Array.isArray(rows[0]) ? rows[0][0] : rows[0];
    if (!deleted) throw new NotFoundException('找不到這個圍籬');
    return toFence(deleted);
  }
}

function assertMapId(mapId: string) {
  if (!MAP_ID_PATTERN.test(String(mapId ?? ''))) throw new BadRequestException('地圖編號格式不正確');
}

function toFence(row: FenceRow & { created_at: string | number; updated_at: string | number }) {
  return {
    ...(row.data ?? {}),
    id: row.id,
    mapId: row.map_id,
    name: row.name,
    enabled: row.enabled,
    createdAt: Number(row.created_at),
    createdBy: row.created_by,
    updatedAt: Number(row.updated_at),
    updatedBy: row.updated_by,
    revision: String(row.updated_at),
  };
}
