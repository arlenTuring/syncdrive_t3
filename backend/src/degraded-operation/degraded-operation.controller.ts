import { AuditAction } from '../audit/audit-action.decorator';
import {
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  AdjustExecutionDto,
  CreateDegradedOperationPlanDto,
  ExecutionVersionDto,
  ExecuteDegradedOperationDto,
  InteractionEventDto,
  RestoreExecutionDto,
  SaveDraftDto,
  UpdateDegradedOperationPlanDto,
  UpdateExecutionContentDto,
} from './degraded-operation.dto';
import { DEGRADED_START_ENABLED, DegradedOperationService } from './degraded-operation.service';
import { DegradedReplayService } from '../degraded-replay/degraded-replay.service';
import { createParamDecorator, type ExecutionContext } from '@nestjs/common';
import { RequirePermission, type AuthenticatedRequest } from '../access-control/access.guard';

/**
 * 操作者＝登入的帳號（BUG-080：原本只看前端沒送的 x-syncdrive-operator 標頭，執行紀錄都記成 unknown）。
 * 沒有登入資訊時（外部呼叫）才退回標頭。
 */
const Operator = createParamDecorator((_data: unknown, context: ExecutionContext) => {
  const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
  const header = request.headers['x-syncdrive-operator'];
  return request.authUser?.account_name ?? (typeof header === 'string' && header.trim() ? header.trim() : undefined);
});

@ApiTags('Degraded Operation')
@Controller('syncdrive-api/degraded-operation')
@RequirePermission('operations.degraded.view')
export class DegradedOperationController {
  constructor(
    private readonly service: DegradedOperationService,
    private readonly replay: DegradedReplayService,
  ) {}

  /*
   * 歷史紀錄與回放：全部唯讀。不改營運時鐘、不寫訂單、不送 MQTT、不下發指令。
   * 跟本模組其他端點一樣只在內部 port 開放（ExternalPortGuard），對外 port 一律 404。
   */

  @Get('executions')
  @ApiOperation({ summary: '歷史降級紀錄（依開始時間新到舊，分頁）' })
  history(@Query('page') page?: string, @Query('page_size') pageSize?: string) {
    return this.replay.listHistory({
      page: Number(page),
      pageSize: Number(pageSize),
    });
  }

  @Get('executions/:id')
  @ApiOperation({ summary: '單筆降級紀錄詳情與參數變更紀錄' })
  historyDetail(@Param('id') id: string) {
    return this.replay.detail(id);
  }

  @Get('executions/:id/replay')
  @ApiOperation({ summary: '回放 metadata：時段、地圖版本、保存範圍與缺段' })
  replayMeta(@Param('id') id: string) {
    return this.replay.replayMeta(id);
  }

  @Get('executions/:id/replay/map')
  @ApiOperation({ summary: '降級開始時保存的地圖（當時版本）' })
  replayMap(@Param('id') id: string) {
    return this.replay.replayMap(id);
  }

  @Get('executions/:id/replay/snapshot')
  @ApiOperation({
    summary: '指定營運時刻的重建起點（各串流在該時刻以前最後一筆）',
  })
  replaySnapshot(@Param('id') id: string, @Query('at') at?: string, @Query('seq') seq?: string) {
    return this.replay.snapshot(id, at, seq);
  }

  @Get('executions/:id/replay/neighbor')
  @ApiOperation({ summary: '游標前一筆／後一筆（逐幀跨出已載入範圍時用）' })
  replayNeighbor(
    @Param('id') id: string,
    @Query('at') at?: string,
    @Query('seq') seq?: string,
    @Query('dir') dir?: string,
  ) {
    return this.replay.neighbor(id, { at, seq, dir });
  }

  @Get('executions/:id/replay/frames')
  @ApiOperation({ summary: '一段營運時間內的回放資料（有界分段）' })
  replayFrames(
    @Param('id') id: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('after_seq') afterSeq?: string,
    @Query('limit') limit?: string,
  ) {
    return this.replay.frames(id, { from, to, after_seq: afterSeq, limit });
  }

  @Get('status')
  @ApiOperation({ summary: '取得目前場域營運模式' })
  status() {
    return this.service.getOperationStatus();
  }

  @Get('plans')
  @ApiOperation({ summary: '取得降級計畫清單與總數' })
  list(
    @Query('sort_by') sortBy?: string,
    @Query('sort_direction') direction?: string,
    @Query('page') page?: string,
    @Query('page_size') pageSize?: string,
  ) {
    return this.service.list({
      sortBy,
      direction,
      page: Number(page),
      pageSize: Number(pageSize),
    });
  }

  @Get('plans/:id')
  @ApiOperation({ summary: '取得單一降級計畫' })
  get(@Param('id') id: string) {
    return this.service.get(id);
  }

  @AuditAction('DEGRADED_PLAN_CREATE')
  @Post('plans')
  @RequirePermission('operations.degraded.create')
  @ApiOperation({ summary: '建立降級計畫（不啟用、不下發速限）' })
  create(
    @Body() body: CreateDegradedOperationPlanDto,
    @Operator() operator?: string,
  ) {
    return this.mutation('plan_create_failed', operator, {}, () =>
      this.service.create(body, operator),
    );
  }

  @AuditAction('DEGRADED_PLAN_UPDATE')
  @Patch('plans/:id')
  @RequirePermission('operations.degraded.edit')
  @ApiOperation({ summary: '更新降級計畫（不啟用、不下發速限）' })
  update(
    @Param('id') id: string,
    @Body() body: UpdateDegradedOperationPlanDto,
    @Operator() operator?: string,
  ) {
    return this.mutation('plan_update_failed', operator, { planId: id }, () =>
      this.service.update(id, body, operator),
    );
  }

  @AuditAction('DEGRADED_PLAN_DELETE')
  @Delete('plans/:id')
  @RequirePermission('operations.degraded.delete')
  @ApiOperation({ summary: '刪除降級計畫（不解除執行狀態、不刪除歷史快照）' })
  remove(
    @Param('id') id: string,
    @Operator() operator?: string,
  ) {
    return this.mutation('plan_delete_failed', operator, { planId: id }, () =>
      this.service.remove(id, operator),
    );
  }

  @AuditAction('DEGRADED_EXECUTE', {
    correlation: (_req, result) => (result as { id?: string } | undefined)?.id,
    // 對象編號＝這次降級執行的編號（BUG-080：原本空白）
    target: (_req, result) => {
      const execution = result as { id?: string; name?: string } | undefined;
      return execution?.id ? { id: execution.id, name: execution.name } : null;
    },
  })
  @Post('executions')
  @RequirePermission('operations.degraded.execute')
  @ApiOperation({ summary: '建立降級執行快照；控制流程未接通時不下發指令' })
  execute(
    @Body() body: ExecuteDegradedOperationDto,
    @Operator() operator?: string,
  ) {
    return this.mutation(
      'execution_submit_failed',
      operator,
      { planId: body.source_plan_id },
      async () => {
        if (!DEGRADED_START_ENABLED) throw new ForbiddenException('降級運轉尚未開放啟動');
        return this.service.execute(body, operator);
      },
    );
  }

  @AuditAction('DEGRADED_CANCEL', { correlation: (req) => String(req.params.id) })
  @Post('executions/:id/cancel')
  @RequirePermission('operations.degraded.execute')
  @ApiOperation({ summary: '取消待執行的降級預約' })
  cancel(
    @Param('id') id: string,
    @Body() body: ExecutionVersionDto,
    @Operator() operator?: string,
  ) {
    return this.mutation(
      'schedule_cancel_failed',
      operator,
      { executionId: id },
      () => this.service.cancelScheduled(id, body.version, operator),
    );
  }

  @AuditAction('DEGRADED_PARAMETERS', { correlation: (req) => String(req.params.id) })
  @Patch('executions/:id/parameters')
  @RequirePermission('operations.degraded.execute')
  @ApiOperation({ summary: '調整目前降級執行參數（不修改來源範本）' })
  adjust(
    @Param('id') id: string,
    @Body() body: AdjustExecutionDto,
    @Operator() operator?: string,
  ) {
    return this.mutation(
      'parameters_adjust_failed',
      operator,
      { executionId: id },
      () => this.service.adjust(id, body, operator),
    );
  }

  @AuditAction('DEGRADED_CONTENT', { correlation: (req) => String(req.params.id) })
  @Patch('executions/:id/content')
  @RequirePermission('operations.degraded.execute')
  @ApiOperation({ summary: '更新本次降級內容（不修改來源範本）' })
  content(
    @Param('id') id: string,
    @Body() body: UpdateExecutionContentDto,
    @Operator() operator?: string,
  ) {
    return this.mutation(
      'content_update_failed',
      operator,
      { executionId: id },
      () => this.service.updateContent(id, body, operator),
    );
  }

  @AuditAction('DEGRADED_RESTORE', { correlation: (req) => String(req.params.id) })
  @Post('executions/:id/restore')
  @RequirePermission('operations.degraded.execute')
  @ApiOperation({ summary: '完成安全確認並解除本次降級管理狀態' })
  restore(
    @Param('id') id: string,
    @Body() body: RestoreExecutionDto,
    @Operator() operator?: string,
  ) {
    return this.mutation('restore_failed', operator, { executionId: id }, () =>
      this.service.restore(id, body, operator),
    );
  }

  @Get('drafts/:kind')
  @ApiOperation({ summary: '取得目前操作者的降級表單草稿' })
  draft(
    @Param('kind') kind: string,
    @Operator() operator?: string,
  ) {
    return this.service.getDraft(kind, operator);
  }

  @Post('drafts/:kind')
  @RequirePermission('operations.degraded.edit')
  @ApiOperation({ summary: '保存目前操作者的降級表單草稿' })
  saveDraft(
    @Param('kind') kind: string,
    @Body() body: SaveDraftDto,
    @Operator() operator?: string,
  ) {
    return this.service.saveDraft(kind, body, operator);
  }

  @Post('events')
  @RequirePermission('operations.degraded.execute')
  @ApiOperation({ summary: '記錄降級操作介面事件' })
  event(
    @Body() body: InteractionEventDto,
    @Operator() operator?: string,
  ) {
    return this.service.recordInteraction(body, operator);
  }

  @Get('events')
  @ApiOperation({ summary: '查詢降級操作紀錄' })
  events(@Query('execution_id') executionId?: string) {
    return this.service.listEvents(executionId);
  }

  private async mutation<T>(
    failureAction: string,
    operator: string | undefined,
    links: { planId?: string; executionId?: string },
    action: () => Promise<T>,
  ): Promise<T> {
    try {
      return await action();
    } catch (error) {
      await this.service.recordFailure(failureAction, operator, links, error);
      throw error;
    }
  }
}
