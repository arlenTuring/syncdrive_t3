import { AuditAction } from '../audit/audit-action.decorator';
import { Controller, Get, Post, Put, Delete, Param, Body, Query, BadRequestException } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBody } from '@nestjs/swagger';
import { DatasourceService } from './datasource.service';
import { DashboardDemoSeedService } from '../database/dashboard-demo-seed.service';
import { PublicEndpoint, RequirePermission } from '../access-control/access.guard';
import {
  DatasourceDefinitionsService,
  type DataSourceDefinitionPayload,
} from './datasource-definitions.service';

@ApiTags('Datasource')
@Controller('syncdrive-api/datasource')
@RequirePermission('system.datasource.view')
export class DatasourceController {
  constructor(
    private readonly datasourceService: DatasourceService,
    private readonly definitions: DatasourceDefinitionsService,
    private readonly dashboardDemoSeed: DashboardDemoSeedService,
  ) {}

  /** 共用資料來源定義；畫布只保存穩定的 sourceKey，不保存密碼或 token。 */
  @ApiOperation({ summary: '列出儀表板資料源定義' })
  @Get('definitions')
  async listDefinitions() {
    return this.definitions.list();
  }

  @AuditAction('DATASOURCE_SAVE', { param: 'sourceKey', detail: () => ({}) })
  @ApiOperation({ summary: '新增或更新資料源定義' })
  @Put('definitions/:sourceKey')
  @RequirePermission('system.datasource.manage')
  async saveDefinition(
    @Param('sourceKey') sourceKey: string,
    @Body() body: DataSourceDefinitionPayload,
  ) {
    return this.definitions.save(sourceKey, body);
  }

  @AuditAction('DATASOURCE_DELETE', { param: 'sourceKey' })
  @ApiOperation({ summary: '刪除資料源定義' })
  @Delete('definitions/:sourceKey')
  @RequirePermission('system.datasource.manage')
  async deleteDefinition(@Param('sourceKey') sourceKey: string) {
    await this.definitions.remove(sourceKey);
    return { ok: true };
  }

  /** 連線測試 */
  @Get('ping')
  // 健康檢查（本機 dev-start.sh、部署機容器 healthcheck）：只回 ok 與延遲，不需登入
  @PublicEndpoint()
  @ApiOperation({ summary: '測試後端資料庫連線狀態' })
  async ping() {
    return this.datasourceService.ping();
  }

  /** 取得所有資料表 */
  @Get('tables')
  @ApiOperation({ summary: '取得 public schema 下所有資料表清單' })
  async getTables() {
    const tables = await this.datasourceService.getTables();
    return { tables: tables.map(t => t.table_name) };
  }

  /** 取得資料表欄位結構 */
  @Get('schema')
  @ApiOperation({ summary: '取得指定資料表的欄位結構' })
  async getSchema(@Query('table') table: string) {
    if (!table) throw new BadRequestException('table parameter is required');
    return this.datasourceService.getTableSchema(table);
  }

  /** 執行 SELECT 查詢 */
  @Post('query')
  /*
   * 營運圖台（儀表板）與班表部署管理的畫面都靠這支讀資料：只有檢視權限的人也要看得到真資料，
   * 不然畫面退回示範數字。只允許 SELECT，帳號、權限、登入等表另由 PROTECTED_TABLES 擋掉。
   */
  @RequirePermission('system.datasource.manage', 'system.datasource.view', 'dashboard.monitor.view', 'dashboard.dashboard.view', 'operations.shift-deployment.view')
  @ApiOperation({ summary: '執行 SELECT 查詢並回傳結果（限 SELECT）' })
  @ApiBody({
    schema: {
      example: {
        // telemetry_logs 只有 raw_payload 一個 jsonb 欄位，沒有 speed_kmh 這種展開欄位；
        // 車端速度單位是 m/s（車端介接說明書 §四.2），換算只在顯示端做一次。
        query:
          "SELECT vehicle_code, (raw_payload->'kinematics'->>'velocity')::float AS velocity_mps, timestamp"
          + ' FROM telemetry_logs ORDER BY timestamp DESC',
        limit: 100,
      },
    },
  })
  async runQuery(@Body() body: { query: string; limit?: number }) {
    if (!body?.query) throw new BadRequestException('query is required');
    try {
      return await this.datasourceService.runQuery(body.query, body.limit ?? 200);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      throw new BadRequestException(`SQL 查詢失敗：${msg}`);
    }
  }

  /** 寫入事件中心／班次中心示範資料（可重複執行） */
  @AuditAction('DATASOURCE_SEED', { target: () => ({ id: 'seed-panels' }) })
  @Post('seed-panels')
  @RequirePermission('system.datasource.manage')
  @ApiOperation({ summary: '載入儀表板事件／班次示範資料到資料庫' })
  async seedPanels() {
    return this.dashboardDemoSeed.reseedPanels();
  }

  /** 寫入 11 台 PMS 車輛與調度訂單（車輛狀態列，可重複執行） */
  @AuditAction('DATASOURCE_SEED', { target: () => ({ id: 'seed-vehicles' }) })
  @Post('seed-vehicles')
  @RequirePermission('system.datasource.manage')
  @ApiOperation({ summary: '載入儀表板 PMS 車輛與調度訂單示範資料' })
  async seedVehicles() {
    return this.dashboardDemoSeed.reseedVehicles();
  }

  /** 一次載入儀表板全部示範 SQL 種子 */
  @AuditAction('DATASOURCE_SEED', { target: () => ({ id: 'seed-dashboard' }) })
  @Post('seed-dashboard')
  @RequirePermission('system.datasource.manage')
  @ApiOperation({ summary: '載入儀表板全部示範資料（車輛 + 事件 + 運能 + 整備）' })
  async seedDashboard() {
    return this.dashboardDemoSeed.reseedAll();
  }
}
