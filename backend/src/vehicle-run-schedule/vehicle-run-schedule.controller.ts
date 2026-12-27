import { BadRequestException, Body, Controller, Get, Post, Put, Query, Req } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { type AuthenticatedRequest, RequirePermission } from '../access-control/access.guard';
import { AuditAction } from '../audit/audit-action.decorator';
import { VehicleRunScheduleService } from './vehicle-run-schedule.service';

const actor = (request: AuthenticatedRequest) => request.authUser?.display_name ?? request.authUser?.id ?? '系統';

@ApiTags('車輛運行班表')
@Controller('syncdrive-api/vehicle-run-schedule')
@RequirePermission('operations.dispatch.view')
export class VehicleRunScheduleController {
  constructor(private readonly service: VehicleRunScheduleService) {}

  @Get()
  // 班表部署管理的班次表格用同一份卡片列整天班次（deploy.html），所以部署檢視權限也能讀
  @RequirePermission('operations.dispatch.view', 'operations.shift-deployment.view')
  @ApiOperation({
    summary: '車輛運行班表',
    description: '不帶 id 是此刻在用的那一張。卡片已對上現行計畫與現場訂單：flags 標出計畫變更與執行偏差。',
  })
  view(@Query('id') id?: string) {
    // 班表編號是 UUID；格式不對直接回 400，不要讓資料庫拋 500（BUG-058）
    if (id && !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) {
      throw new BadRequestException('班表編號格式不正確');
    }
    return this.service.view(id || undefined);
  }

  @Get('versions')
  @ApiOperation({ summary: '產出過的班表（新的在前）' })
  versions() {
    return this.service.versions();
  }

  @Get('logs')
  @ApiOperation({ summary: '更新紀錄：產出、設定變更、計畫變更、執行偏差' })
  logs(@Query('limit') limit?: string, @Query('kind') kind?: string) {
    return this.service.logs(Number(limit) || 200, kind);
  }

  @Get('settings')
  @ApiOperation({ summary: '產出時間與涵蓋範圍' })
  settings() {
    return this.service.settings();
  }

  @AuditAction('VEHICLE_RUN_SCHEDULE_SETTINGS')
  @Put('settings')
  @RequirePermission('operations.dispatch.edit')
  @ApiOperation({ summary: '儲存產出時間與涵蓋範圍', description: '涵蓋範圍改了，今天起已產出的班表會立刻照新範圍重產；產出時間從下一次起生效。' })
  saveSettings(@Body() body: unknown, @Req() request: AuthenticatedRequest) {
    return this.service.saveSettings(body, actor(request));
  }

  @AuditAction('VEHICLE_RUN_SCHEDULE_GENERATE')
  @Post('generate')
  @RequirePermission('operations.dispatch.edit')
  @ApiOperation({ summary: '立刻產生', description: '過了今天的產出時刻就產生明天那張，還沒到就重產今天那張。' })
  generate(@Req() request: AuthenticatedRequest) {
    return this.service.generateNow(actor(request));
  }
}
