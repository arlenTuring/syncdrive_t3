import { AuditAction, setAuditContext } from '../audit/audit-action.decorator';
import { Body, Controller, Get, Param, Put, Query, Req } from '@nestjs/common';
import type { Request } from 'express';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { RequirePermission } from '../access-control/access.guard';
import {
  DashboardPlaneService,
  type DashboardPlanePayload,
  type ModuleDashboardPagePayload,
} from './dashboard-plane.service';

type PlaneLike = { planeId: string; name: string; width?: number; height?: number; viewportMode?: unknown; elements?: unknown; dataSettings?: unknown; isTemplate?: unknown };

const PLANE_PARTS: Array<[keyof PlaneLike, string]> = [
  ['name', '名稱'],
  ['width', '寬度'],
  ['height', '高度'],
  ['viewportMode', '顯示方式'],
  ['elements', '元件'],
  ['dataSettings', '資料設定'],
  ['isTemplate', '樣板'],
];

/** 一份版面改了哪些部分（只列名稱，不存整棵元件樹） */
function changedPlaneParts(before: PlaneLike, after: PlaneLike): string[] {
  return PLANE_PARTS.filter(([key]) => JSON.stringify(before[key] ?? null) !== JSON.stringify(after[key] ?? null)).map(([, label]) => label);
}

/** 整批儲存前後比對：新增、刪除、修改了哪幾份，紀錄對象寫版面名稱 */
function planeChanges(before: PlaneLike[], after: PlaneLike[]) {
  const was = new Map(before.map((p) => [p.planeId, p]));
  const now = new Map(after.map((p) => [p.planeId, p]));
  const added = after.filter((p) => !was.has(p.planeId));
  const removed = before.filter((p) => !now.has(p.planeId));
  const updated = after
    .filter((p) => was.has(p.planeId))
    .map((p) => ({ plane: p, parts: changedPlaneParts(was.get(p.planeId)!, p) }))
    .filter((entry) => entry.parts.length > 0);
  const touched = [...added, ...removed, ...updated.map((u) => u.plane)];
  const action = added.length && !removed.length && !updated.length ? 'DASHBOARD_CREATE' as const
    : removed.length && !added.length && !updated.length ? 'DASHBOARD_DELETE' as const
    : undefined;
  return {
    action,
    id: touched.length === 1 ? touched[0].planeId : null,
    name: touched.length ? touched.map((p) => p.name).join('、').slice(0, 200) : '（沒有變更）',
    detail: {
      ...(added.length ? { added: added.map((p) => p.name) } : {}),
      ...(removed.length ? { removed: removed.map((p) => p.name) } : {}),
      ...(updated.length ? { updated: updated.map((u) => ({ name: u.plane.name, changed: u.parts })) } : {}),
    },
  };
}

/**
 * 營運全景圖台 API（TP13C §1.4 介面資源）。
 *
 * 版面與模組頁面對應放在同一個控制器：兩者是同一件事的兩面——版面是內容，
 * 對應是「哪個模組要開哪一份版面」，前端也總是一起讀。
 */
@ApiTags('Dashboard Planes')
@Controller('syncdrive-api/dashboard')
@RequirePermission('dashboard.dashboard.view')
export class DashboardPlaneController {
  constructor(private readonly service: DashboardPlaneService) {}

  @Get('planes')
  @ApiOperation({ summary: '圖台版面清單' })
  async listPlanes() {
    return this.service.listPlanes();
  }

  @Get('planes/:planeId')
  @ApiOperation({ summary: '單一圖台版面' })
  async findPlane(@Param('planeId') planeId: string) {
    return this.service.findPlane(planeId);
  }

  @AuditAction('DASHBOARD_UPDATE', { detail: () => ({}) })
  @Put('planes')
  @RequirePermission('dashboard.dashboard.edit')
  @ApiOperation({ summary: '整批覆寫圖台版面（送進來的清單即為完整結果）' })
  async replacePlanes(
    @Body() body: { items?: (DashboardPlanePayload & { expectedVersion?: number | null })[]; updatedBy?: string; knownIds?: string[] },
    @Req() request: Request,
  ) {
    const before = await this.service.listPlanes();
    const saved = await this.service.replacePlanes(body?.items ?? [], body?.updatedBy, body?.knownIds);
    setAuditContext(request, planeChanges(before, saved));
    return saved;
  }

  @AuditAction('DASHBOARD_UPDATE', { param: 'planeId', detail: () => ({}) })
  @Put('planes/:planeId')
  @RequirePermission('dashboard.dashboard.edit')
  @ApiOperation({ summary: '新增或更新單一圖台版面（不刪除其他版面）' })
  async savePlane(
    @Param('planeId') planeId: string,
    @Body() body: Omit<DashboardPlanePayload, 'planeId'> & { expectedVersion?: number | null },
    @Req() request: Request,
  ) {
    const prior = await this.service.findPlane(planeId).catch(() => null);
    const saved = await this.service.savePlane({ ...body, planeId });
    setAuditContext(request, {
      ...(prior ? {} : { action: 'DASHBOARD_CREATE' as const }),
      id: saved.planeId,
      name: saved.name,
      detail: prior ? { changed: changedPlaneParts(prior, saved) } : { added: [saved.name] },
    });
    return saved;
  }

  @Get('module-pages')
  @ApiOperation({ summary: '模組與版面對應清單' })
  async listPages(@Query('module_id') moduleId?: string) {
    return this.service.listPages(moduleId);
  }

  @AuditAction('DASHBOARD_PAGES_UPDATE', { detail: () => ({}) })
  @Put('module-pages')
  @RequirePermission('dashboard.dashboard.edit')
  @ApiOperation({ summary: '整批覆寫模組與版面對應' })
  async replacePages(
    @Body() body: { items?: ModuleDashboardPagePayload[]; updatedBy?: string },
    @Req() request: Request,
  ) {
    setAuditContext(request, { name: '模組與儀表板對應', detail: { pages: (body?.items ?? []).length } });
    return this.service.replacePages(body?.items ?? [], body?.updatedBy);
  }
}
