import { AuditAction } from '../audit/audit-action.decorator';
import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
  Req,
  Res,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import {
  ScheduleEngineRunnerService,
  type ScheduleEngineProgress,
} from './schedule-engine.runner';
import {
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiQuery,
  ApiTags,
} from '@nestjs/swagger';
import { ExternalApi } from '../common/external-api.decorator';
import {
  StationEtasResponseDto,
  TimetableTripsResponseDto,
} from './dto/timetable.dto';
import {
  OperationShiftUsageStatus,
} from '../database/entities/operation-shift.entity';
import { OperationShiftService } from './operation-shift.service';
import { ModuleRef } from '@nestjs/core';
import { DispatchEngineService } from '../dispatch/dispatch-engine.service';
import { OperatingClockService } from '../operating-day/operating-clock.service';
import { AllowApiKey, RequirePermission } from '../access-control/access.guard';

export const ENGINE_PROGRESS_HEARTBEAT_MS = 20_000;

@ApiTags('Operation Shifts')
@Controller('syncdrive-api/operation-shift')
@RequirePermission('schedule.shift-list.view')
export class OperationShiftController {
  /** 定時重送最後一次進度的間隔（毫秒）；供單元測試覆寫以縮短等待時間 */
  engineHeartbeatMs = ENGINE_PROGRESS_HEARTBEAT_MS;

  constructor(
    private readonly operationShiftService: OperationShiftService,
    private readonly moduleRef: ModuleRef,
  ) {}

  @Get('list')
  @AllowApiKey()
  @ApiOperation({ summary: '正線班表列表（分頁、篩選）' })
  async listShifts(
    @Query('keyword') keyword?: string,
    @Query('usage_status') usage_status?: string,
    @Query('page') page?: string,
    @Query('page_size') page_size?: string,
  ) {
    const us =
      usage_status === OperationShiftUsageStatus.IDLE ||
      usage_status === OperationShiftUsageStatus.IN_USE
        ? usage_status
        : 'all';

    return this.operationShiftService.listShifts({
      keyword,
      usage_status: us,
      page: page ? Number(page) : undefined,
      page_size: page_size ? Number(page_size) : undefined,
    });
  }

  @Get('check-name')
  @ApiOperation({ summary: '檢查班表名稱是否唯一' })
  async checkName(
    @Query('name') name?: string,
    @Query('exclude_id') exclude_id?: string,
  ) {
    return {
      unique: await this.operationShiftService.isShiftNameUnique(
        name ?? '',
        exclude_id,
      ),
    };
  }

  @Get('timetable/trips')
  @RequirePermission()
  @ExternalApi('班表計畫')
  @ApiOperation({
    summary: '取得班次清單與各站計畫時刻',
    description:
      '回傳目前使用中班表之全部班次，含各班次的逐站計畫抵達與發車時刻。' +
      '任務類型涵蓋正線、保養、行檢、充電、待命與調度。' +
      '本端點為計畫值，與車輛實際位置無關；即時值見車輛即時 ETA。',
  })
  @ApiQuery({
    name: 'from',
    required: false,
    description: 'HH:MM:SS 或秒，預設 00:00:00',
  })
  @ApiQuery({
    name: 'to',
    required: false,
    description: 'HH:MM:SS 或秒，預設 24:00:00',
  })
  @ApiOkResponse({ type: TimetableTripsResponseDto })
  @ApiNotFoundResponse({ description: '庫內沒有任何含排班結果的班表：回 {"error":"NO_TIMETABLE","detail":"…"}' })
  async getTimetableTrips(
    @Query('from') from?: string,
    @Query('to') to?: string,
  ) {
    return this.operationShiftService.getTimetableTrips({ from, to });
  }

  @Get('timetable/station-etas')
  @RequirePermission()
  @ExternalApi('班表計畫')
  @ApiOperation({
    summary: '取得各停靠點之計畫事件流',
    description:
      '以停靠點為主鍵，回傳由班表推算之抵達與離站事件序列。' +
      '本端點為計畫值，事件不帶車輛識別；需要車輛識別時使用車輛即時 ETA。' +
      '可用 from／to 限定時間區間，station_id 限定單一停靠點。',
  })
  @ApiQuery({
    name: 'from',
    required: false,
    description: 'HH:MM:SS 或秒，預設 00:00:00',
  })
  @ApiQuery({
    name: 'to',
    required: false,
    description: 'HH:MM:SS 或秒，預設 24:00:00',
  })
  @ApiQuery({ name: 'station_id', required: false, description: '只取單一站' })
  @ApiOkResponse({ type: StationEtasResponseDto })
  @ApiNotFoundResponse({ description: '庫內沒有任何含排班結果的班表：回 {"error":"NO_TIMETABLE","detail":"…"}' })
  async getStationEtas(
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('station_id') station_id?: string,
  ) {
    return this.operationShiftService.getStationEtas({
      from,
      to,
      station_id,
    });
  }

  @Get('detail/:id')
  @ApiOperation({ summary: '取得班表詳情（含 body）' })
  async getShiftDetail(@Param('id') id: string) {
    return this.operationShiftService.getShiftDetail(id);
  }

  @AuditAction('SHIFT_CREATE')
  @Post('draft')
  @RequirePermission('schedule.shift-list.create')
  @ApiOperation({ summary: '建立班表草稿' })
  async createDraft(
    @Body() body: { name?: string; body?: Record<string, unknown> },
  ) {
    return this.operationShiftService.createDraft({
      name: body?.name ?? '',
      body: body?.body ?? {},
    });
  }


  @AuditAction('SHIFT_DEPLOY')
  @Post('detail/:id/deploy')
  @RequirePermission('schedule.shift-list.publish')
  @ApiOperation({
    summary: '部署班表為使用中（先做排班安全檢查）；已有其他使用中的班表要先停用，否則回 409',
  })
  async deployShift(
    @Param('id') id: string,
    @Body() body?: { reviewer_name?: string },
  ) {
    const deployed = await this.operationShiftService.deployShift(id, {
      reviewerName: body?.reviewer_name,
    });
    // 正式部署也立即保存完整每日計畫；不建立任何執行訂單。
    const engine = this.moduleRef.get(DispatchEngineService, { strict: false });
    const clock = this.moduleRef.get(OperatingClockService, { strict: false });
    const { adoption } = await engine.adoptDailyPlan({
      shiftId: id,
      day: clock.operatingDay(),
      via: 'deploy',
      by: body?.reviewer_name ?? null,
    });
    return {
      ...deployed,
      daily_plan: {
        operating_day: adoption.operating_day,
        shift_id: adoption.shift_id,
        shift_version: adoption.shift_version,
        plan_digest: adoption.plan_digest,
        tasks: adoption.tasks.length,
        counts: adoption.counts,
      },
    };
  }

  @AuditAction('SHIFT_STOP')
  @Post('detail/:id/stop')
  @RequirePermission('schedule.shift-list.publish')
  @ApiOperation({
    summary: '停用使用中的班表（部署新班表前的第一步；同時暫停調度、不再發新訂單，已發出的照常跑完）',
  })
  async stopShift(
    @Param('id') id: string,
    @Body() body?: { reviewer_name?: string },
  ) {
    const stopped = await this.operationShiftService.stopShift(id, {
      reviewerName: body?.reviewer_name,
    });
    const engine = this.moduleRef.get(DispatchEngineService, { strict: false });
    await engine.setEnabled(false);
    return { ...stopped, dispatch_enabled: false };
  }

  @AuditAction('SHIFT_DUPLICATE')
  @Post('detail/:id/duplicate')
  @RequirePermission('schedule.shift-list.duplicate')
  @ApiOperation({ summary: '以此複製新版班表草稿' })
  async duplicateDraft(@Param('id') id: string) {
    return this.operationShiftService.duplicateAsNewDraft(id);
  }

  @AuditAction('SHIFT_DUPLICATE')
  @Post('detail/:id/duplicate-as-manual')
  @RequirePermission('schedule.shift-list.duplicate')
  @ApiOperation({ summary: '參數生成班表複製成手動製作草稿' })
  async duplicateAsManualDraft(@Param('id') id: string) {
    return this.operationShiftService.duplicateAsManualDraft(id);
  }

  @AuditAction('SHIFT_UPDATE')
  @Patch('detail/:id')
  @RequirePermission('schedule.shift-list.edit')
  @ApiOperation({ summary: '更新班表草稿' })
  async updateDraft(
    @Param('id') id: string,
    @Body() body: { name?: string; body?: Record<string, unknown>; expected_revision?: unknown },
  ) {
    return this.operationShiftService.updateDraft(id, {
      name: body?.name ?? '',
      body: body?.body ?? {},
      expectedRevision: body?.expected_revision,
    });
  }

  @Post('engine/generate')
  @RequirePermission('schedule.shift-list.create', 'schedule.shift-list.edit')
  @ApiOperation({ summary: '於後端背景執行緒執行排班引擎並以 NDJSON 串流回傳進度與結果' })
  async runScheduleEngine(
    @Body() body: { input?: unknown },
    @Req() req: Request,
    @Res() res: Response,
  ) {
    res.setHeader('Content-Type', 'application/x-ndjson; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();

    const abort = new AbortController();
    let lastProgress: ScheduleEngineProgress = {
      stage: 'normalize',
      message: '整理輸入、派車',
      fraction: 0,
    };
    let heartbeatTimer: NodeJS.Timeout | null = null;
    const stopHeartbeat = () => {
      if (heartbeatTimer !== null) {
        clearInterval(heartbeatTimer);
        heartbeatTimer = null;
      }
    };
    const onClose = () => {
      stopHeartbeat();
      if (!res.writableEnded) abort.abort();
    };
    req.on('close', onClose);

    const writeLine = (payload: Record<string, unknown>) => {
      if (!res.writableEnded && !abort.signal.aborted) {
        res.write(`${JSON.stringify(payload)}\n`);
      }
    };

    writeLine({ type: 'progress', progress: lastProgress });
    heartbeatTimer = setInterval(() => {
      writeLine({ type: 'progress', progress: lastProgress });
    }, this.engineHeartbeatMs);

    try {
      const runner = this.moduleRef.get(ScheduleEngineRunnerService, { strict: false });
      const result = await runner.generate(body?.input, {
        signal: abort.signal,
        onProgress: (progress) => {
          lastProgress = progress;
          writeLine({ type: 'progress', progress });
        },
      });
      writeLine({ type: 'result', result });
    } catch (error) {
      if (!abort.signal.aborted) {
        writeLine({
          type: 'error',
          message: error instanceof Error ? error.message : String(error),
        });
      }
    } finally {
      stopHeartbeat();
      req.off('close', onClose);
      if (!res.writableEnded) res.end();
    }
  }

  @AuditAction('SHIFT_DELETE')
  @Delete('detail/:id')
  @RequirePermission('schedule.shift-list.delete')
  @ApiOperation({ summary: '刪除班表' })
  async deleteShift(@Param('id') id: string) {
    await this.operationShiftService.deleteShift(id);
    return { ok: true };
  }
}
