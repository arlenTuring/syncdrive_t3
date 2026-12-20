import { AuditAction } from '../audit/audit-action.decorator';
import { ApiOperation } from '@nestjs/swagger';
import { Body, Controller, Delete, Get, Param, Post, Put, Query, Req } from '@nestjs/common';
import { type AuthenticatedRequest, RequirePermission } from '../access-control/access.guard';
import { DataAdminService, type ExecuteAdminQuery } from './data-admin.service';
import { LiveDataResetService } from './live-data-reset.service';
import { DataRetentionService } from './data-retention.service';
import { SystemBackupService } from './system-backup.service';

@Controller('syncdrive-api/data-admin')
@RequirePermission('system.data-admin.view')
export class DataAdminController {
  constructor(
    private readonly service: DataAdminService,
    private readonly liveReset: LiveDataResetService,
    private readonly retention: DataRetentionService,
    private readonly backup: SystemBackupService,
  ) {}

  @ApiOperation({ summary: '資料保留類別' })
  @Get('retention/categories')
  retentionCategories() { return this.retention.categories(); }

  @ApiOperation({ summary: '各類資料目前筆數與占用空間' })
  @Get('retention/overview')
  retentionOverview() { return this.retention.overview(); }

  @ApiOperation({ summary: '資料保留政策' })
  @Get('retention/policies')
  retentionPolicies() { return this.retention.policies(); }

  @ApiOperation({ summary: '手動清理預覽（會刪幾筆）' })
  @Post('cleanup/preview')
  @RequirePermission('system.data-admin.cleanup')
  cleanupPreview(@Body() body: unknown, @Req() request: AuthenticatedRequest) {
    return this.retention.preview(body, request.authUser!.id);
  }

  @AuditAction('DATA_CLEANUP', { param: 'planId' })
  @ApiOperation({ summary: '執行手動清理計畫' })
  @Post('cleanup/plans/:planId/execute')
  @RequirePermission('system.data-admin.cleanup')
  cleanupExecute(@Param('planId') planId: string, @Req() request: AuthenticatedRequest) {
    return this.retention.execute(planId, request.authUser!.id);
  }

  @ApiOperation({ summary: '清理工作清單與進度' })
  @Get('cleanup/jobs')
  cleanupJobs(@Query('limit') limit?: string) { return this.retention.jobs(Number(limit ?? 50)); }

  @ApiOperation({ summary: '停止清理工作' })
  @Post('cleanup/jobs/:jobId/stop')
  @RequirePermission('system.data-admin.cleanup')
  cleanupStop(@Param('jobId') jobId: string) { return this.retention.stop(jobId); }

  @ApiOperation({ summary: '保留政策變更前預覽' })
  @Post('retention/policies/:category/preview')
  @RequirePermission('system.data-admin.policy')
  policyPreview(@Param('category') category: string, @Body() body: unknown, @Req() request: AuthenticatedRequest) {
    return this.retention.previewPolicy(category, body, request.authUser!.id);
  }

  @AuditAction('DATA_RETENTION_POLICY', { param: 'category' })
  @ApiOperation({ summary: '儲存保留政策' })
  @Put('retention/policies/:category')
  @RequirePermission('system.data-admin.policy')
  policySave(@Param('category') category: string, @Body() body: unknown, @Req() request: AuthenticatedRequest) {
    return this.retention.savePolicy(category, body, request.authUser!.id);
  }

  @ApiOperation({ summary: '備份設定與最近的備份紀錄' })
  @Get('backup')
  backupStatus() { return this.backup.status(); }

  @ApiOperation({ summary: '檢查備份目錄是否可寫' })
  @Post('backup/check-dir')
  @RequirePermission('system.data-admin.policy')
  backupCheckDir(@Body() body: { dir?: unknown }) { return this.backup.inspectDir(body?.dir); }

  @AuditAction('SYSTEM_BACKUP_SETTINGS')
  @ApiOperation({ summary: '儲存備份設定' })
  @Put('backup/settings')
  @RequirePermission('system.data-admin.policy')
  backupSaveSettings(@Body() body: unknown, @Req() request: AuthenticatedRequest) {
    return this.backup.saveSettings(body, request.authUser!.id);
  }

  @AuditAction('SYSTEM_BACKUP_RUN')
  @ApiOperation({ summary: '立即備份' })
  @Post('backup/runs')
  @RequirePermission('system.data-admin.policy')
  backupRun(@Req() request: AuthenticatedRequest) { return this.backup.start('manual', request.authUser!.id); }

  @ApiOperation({ summary: '停止進行中的備份' })
  @Post('backup/runs/:id/stop')
  @RequirePermission('system.data-admin.policy')
  backupStop(@Param('id') id: string) { return this.backup.stop(id); }

  @AuditAction('SYSTEM_BACKUP_DELETE', { param: 'id' })
  @ApiOperation({ summary: '刪除備份紀錄與檔案' })
  @Delete('backup/runs/:id')
  @RequirePermission('system.data-admin.cleanup')
  backupDelete(@Param('id') id: string) { return this.backup.remove(id); }

  @ApiOperation({ summary: '資料表與欄位清單（進階資料管理）' })
  @Get('metadata')
  metadata() {
    return this.service.metadata();
  }

  @ApiOperation({ summary: '資料表抽樣資料' })
  @Get('sample')
  sample(
    @Query('schema') schema = 'public',
    @Query('table') table: string,
    @Query('limit') limit?: string,
  ) {
    return this.service.sample(schema, table, Number(limit ?? 20));
  }

  @ApiOperation({ summary: '訂單清理預覽' })
  @Get('previews/order-cleanup')
  orderCleanupPreview() {
    return this.service.orderCleanupPreview();
  }

  @AuditAction('DATA_QUERY_EXECUTE', { detail: () => ({}) })
  @ApiOperation({ summary: '執行進階資料管理指令（需雙重確認）' })
  @Post('execute')
  @RequirePermission('system.data-admin.execute')
  execute(@Body() body: ExecuteAdminQuery, @Req() request: AuthenticatedRequest) {
    return this.service.execute(body, {
      operatorId: request.authUser!.id,
      sourceIp: request.ip,
    });
  }

  @ApiOperation({ summary: '取消執行中的資料管理指令' })
  @Post('executions/:requestId/cancel')
  @RequirePermission('system.data-admin.execute')
  cancel(@Param('requestId') requestId: string) {
    return this.service.cancel(requestId);
  }

  @ApiOperation({ summary: '營運資料重置預覽' })
  @Get('live-reset/preview')
  liveResetPreview() {
    return this.liveReset.preview();
  }

  @AuditAction('DATA_LIVE_RESET')
  @ApiOperation({ summary: '執行營運資料重置' })
  @Post('live-reset/execute')
  @RequirePermission('system.data-admin.execute')
  liveResetExecute(@Body() body: { vehicleCodes: string[] }) {
    return this.liveReset.execute(body.vehicleCodes);
  }

  @ApiOperation({ summary: '繼續未完成的營運資料重置' })
  @Post('live-reset/resume')
  @RequirePermission('system.data-admin.execute')
  liveResetResume(@Body() body: { vehicleCodes: string[] }) {
    return this.liveReset.resume(body.vehicleCodes);
  }
}
