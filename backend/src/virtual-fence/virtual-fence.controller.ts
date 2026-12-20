import { BadRequestException, Body, Controller, Delete, ForbiddenException, Get, Param, Put, Query, Req } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { RequirePermission, type AuthenticatedRequest } from '../access-control/access.guard';
import { auditActor } from '../audit/audit-action.decorator';
import { AuditService } from '../audit/audit.service';
import { ActionResult } from '../database/entities/operator-action-log.entity';
import { VirtualFenceService } from './virtual-fence.service';

/**
 * 虛擬圍籬管理（BUG-002）。
 *
 * 圍籬原本只存在瀏覽器 localStorage，換電腦、換帳號就看不到，也沒有稽核紀錄。
 * 現在存在後端 virtual_fences，依地圖分開；新增、修改、刪除都寫操作稽核。
 * 這裡只負責存放與管理，車端進出圍籬的限速與事件不在這次範圍。
 */
@ApiTags('Virtual fence')
@Controller('syncdrive-api/virtual-fences')
export class VirtualFenceController {
  constructor(
    private readonly fences: VirtualFenceService,
    private readonly audit: AuditService,
  ) {}

  @ApiOperation({ summary: '地圖上的電子圍籬清單' })
  @Get()
  @RequirePermission('site.virtual-fence.view')
  async list(@Query('map_id') mapId: string) {
    return { items: await this.fences.list(String(mapId ?? '')) };
  }

  /** 同一個端點處理新增與修改；權限依「這筆是否已存在」判斷 */
  @ApiOperation({ summary: '新增或修改電子圍籬' })
  @Put(':id')
  @RequirePermission('site.virtual-fence.create', 'site.virtual-fence.edit')
  async save(
    @Param('id') id: string,
    @Body() body: { map_id?: string; fence?: Record<string, unknown>; expected_revision?: unknown },
    @Req() req: AuthenticatedRequest,
  ) {
    if (!req.authUser) throw new ForbiddenException('請先登入');
    const mapId = String(body?.map_id ?? '');
    const fence = body?.fence;
    if (!fence || typeof fence !== 'object' || Array.isArray(fence)) throw new BadRequestException('缺少圍籬內容');
    const exists = await this.fences.exists(id);
    const needed = exists ? 'site.virtual-fence.edit' : 'site.virtual-fence.create';
    if (!hasPermission(req, needed)) throw new ForbiddenException(exists ? '沒有修改圍籬的權限' : '沒有新增圍籬的權限');
    const result = await this.fences.upsert(id, mapId, fence, req.authUser.id, body?.expected_revision);
    await this.audit.write({
      ...auditActor(req),
      actionType: result.created ? 'VIRTUAL_FENCE_CREATE' : 'VIRTUAL_FENCE_UPDATE',
      targetType: 'VIRTUAL_FENCE',
      targetId: id,
      targetName: result.fence.name,
      actionDetail: {
        map_id: mapId,
        enabled: result.fence.enabled,
        coverage: (result.fence as { coverage?: unknown }).coverage,
        speed_limit_kmh: (result.fence as { speedLimitKmh?: unknown }).speedLimitKmh ?? null,
      },
      result: ActionResult.SUCCESS,
    });
    return result;
  }

  @ApiOperation({ summary: '刪除電子圍籬' })
  @Delete(':id')
  @RequirePermission('site.virtual-fence.delete')
  async remove(@Param('id') id: string, @Req() req: AuthenticatedRequest) {
    const removed = await this.fences.remove(id);
    await this.audit.write({
      ...auditActor(req),
      actionType: 'VIRTUAL_FENCE_DELETE',
      targetType: 'VIRTUAL_FENCE',
      targetId: id,
      targetName: removed.name,
      actionDetail: { map_id: removed.mapId },
      result: ActionResult.SUCCESS,
    });
    return { deleted: id };
  }
}

function hasPermission(req: AuthenticatedRequest, code: string) {
  return Boolean(req.authUser?.permissions.includes(code));
}
