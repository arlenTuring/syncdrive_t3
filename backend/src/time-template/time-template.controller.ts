import { AuditAction, setAuditContext } from '../audit/audit-action.decorator';
import { Body, Controller, Delete, Get, Param, Patch, Post, Query, Req } from '@nestjs/common';
import type { Request } from 'express';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { TimeTemplateService } from './time-template.service';
import { RequirePermission } from '../access-control/access.guard';

@ApiTags('Time Templates')
@Controller('syncdrive-api/time-template')
@RequirePermission('schedule.time-template.view')
export class TimeTemplateController {
  constructor(private readonly timeTemplateService: TimeTemplateService) {}

  @Get('list')
  @ApiOperation({ summary: '時間模板列表（分頁、篩選）' })
  async listTemplates(
    @Query('keyword') keyword?: string,
    @Query('page') page?: string,
    @Query('page_size') page_size?: string,
  ) {
    return this.timeTemplateService.listTemplates({
      keyword,
      page: page ? Number(page) : undefined,
      page_size: page_size ? Number(page_size) : undefined,
    });
  }

  @Get('detail/:id')
  @ApiOperation({ summary: '取得時間模板詳情（含 body）' })
  async getTemplateDetail(@Param('id') id: string) {
    return this.timeTemplateService.getTemplateDetail(id);
  }

  @AuditAction('TIME_TEMPLATE_UPDATE')
  @Patch('detail/:id')
  @RequirePermission('schedule.time-template.edit')
  @ApiOperation({ summary: '更新時間模板草稿' })
  async updateDraft(
    @Param('id') id: string,
    @Body() body: { name?: string; body?: Record<string, unknown>; expected_revision?: unknown },
    @Req() request: Request,
  ) {
    const before = await this.timeTemplateService.getTemplateDetail(id);
    // 沒帶的欄位維持原值（只改內容時不會把名稱改成「未完成的時間模板」，也不會清空內容）
    const saved = await this.timeTemplateService.updateDraft(id, {
      name: body?.name ?? before.name,
      body: body?.body ?? before.body,
      expectedRevision: body?.expected_revision,
    });
    const after = await this.timeTemplateService.getTemplateDetail(id);
    setAuditContext(request, {
      name: after.name,
      before: { 名稱: before.name, 內容: before.body },
      after: { 名稱: after.name, 內容: after.body },
    });
    return saved;
  }

  @AuditAction('TIME_TEMPLATE_DELETE')
  @Delete('detail/:id')
  @RequirePermission('schedule.time-template.delete')
  @ApiOperation({ summary: '刪除時間模板' })
  async deleteTemplate(@Param('id') id: string, @Req() request: Request) {
    const before = await this.timeTemplateService.getTemplateDetail(id);
    setAuditContext(request, { name: before.name, detail: { usage_status: before.usage_status } });
    await this.timeTemplateService.deleteTemplate(id);
    return { ok: true };
  }

  @AuditAction('TIME_TEMPLATE_DUPLICATE')
  @Post('detail/:id/duplicate')
  @RequirePermission('schedule.time-template.duplicate')
  @ApiOperation({ summary: '複製時間模板為新草稿（「原名（複製）」，撞名往後編號）' })
  async duplicateDraft(@Param('id') id: string, @Req() request: Request) {
    const source = await this.timeTemplateService.getTemplateDetail(id);
    const created = await this.timeTemplateService.duplicateAsNewDraft(id);
    // 紀錄的對象是新建出來的模板，來源記在內容裡
    setAuditContext(request, {
      id: created.template_id,
      name: created.name,
      detail: { source_id: source.template_id, source_name: source.name },
    });
    return created;
  }

  @AuditAction('TIME_TEMPLATE_CREATE')
  @Post('draft')
  @RequirePermission('schedule.time-template.create')
  @ApiOperation({ summary: '建立時間模板草稿' })
  async createDraft(@Body() body: { name?: string; body?: Record<string, unknown> }, @Req() request: Request) {
    const created = await this.timeTemplateService.createDraft({
      name: body?.name ?? '',
      body: body?.body ?? {},
    });
    setAuditContext(request, { id: created.template_id, name: created.name });
    return created;
  }

  @AuditAction('TIME_TEMPLATE_EXPORT', { detail: () => ({}) })
  @Post('export')
  @RequirePermission('schedule.time-template.export')
  @ApiOperation({ summary: '匯出時間模板 JSON（依 template_id 列表）' })
  async exportTemplates(@Body() body: { ids?: string[] }) {
    const ids = Array.isArray(body?.ids) ? body.ids : [];
    return this.timeTemplateService.exportTemplates(ids);
  }
}
