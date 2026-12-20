import { Body, Controller, Get, Param, Post, Query, Req } from '@nestjs/common';
import { ApiOperation } from '@nestjs/swagger';
import type { Request } from 'express';
import { RequirePermission } from '../access-control/access.guard';
import { auditActor } from '../audit/audit-action.decorator';
import { AuditService } from '../audit/audit.service';
import { ActionResult } from '../database/entities/operator-action-log.entity';
import { ScheduledOrderService } from './scheduled-order.service';

@Controller('syncdrive-api/order/schedule')
export class ScheduledOrderController {
  constructor(
    private readonly scheduledOrders: ScheduledOrderService,
    private readonly audit: AuditService,
  ) {}

  @ApiOperation({ summary: '排程訂單建立選項（車輛、站點、任務類型）' })
  @Get('options')
  @RequirePermission('service.scheduled-orders.view')
  options() {
    return this.scheduledOrders.options();
  }

  @ApiOperation({ summary: '排程訂單日曆（指定期間，可依車輛篩選）' })
  @Get('calendar')
  @RequirePermission('service.scheduled-orders.view')
  calendar(
    @Query('from') from: string,
    @Query('to') to: string,
    @Query('vehicle_code') vehicleCode?: string,
    @Query('limit_per_group') limitPerGroup?: string,
  ) {
    return this.scheduledOrders.calendar(
      Number(from),
      Number(to),
      vehicleCode?.trim() || undefined,
      limitPerGroup == null ? 20 : Number(limitPerGroup),
    );
  }

  @ApiOperation({ summary: '排程訂單明細（依來源與編號）' })
  @Get('detail')
  @RequirePermission('service.scheduled-orders.view')
  detail(@Query('source') source: string, @Query('id') id: string) {
    return this.scheduledOrders.detail(
      source === 'schedule' || source === 'plan' ? source : 'order',
      id,
    );
  }

  @ApiOperation({ summary: '排程紀錄篩選選項' })
  @Get('records/options')
  @RequirePermission('service.order-records.view')
  recordOptions() {
    return this.scheduledOrders.recordOptions();
  }

  @ApiOperation({ summary: '排程紀錄查詢（關鍵字、期間、車輛、分頁、排序）' })
  @Get('records')
  @RequirePermission('service.order-records.view')
  records(
    @Query('keyword') keyword?: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('vehicle_code') vehicleCode?: string,
    @Query('category') category?: string,
    @Query('page') page?: string,
    @Query('page_size') pageSize?: string,
    @Query('sort_by') sortBy?: string,
    @Query('direction') direction?: string,
    @Query('snapshot') snapshot?: string,
  ) {
    return this.scheduledOrders.records({
      keyword,
      from: Number(from),
      to: Number(to),
      vehicleCode,
      category,
      page: Number(page),
      pageSize: Number(pageSize),
      sortBy,
      direction,
      snapshot: snapshot == null ? undefined : Number(snapshot),
    });
  }

  @ApiOperation({ summary: '排程紀錄明細' })
  @Get('records/detail')
  @RequirePermission('service.order-records.view')
  recordDetail(@Query('id') id: string) {
    return this.scheduledOrders.detail('order', id);
  }

  @ApiOperation({ summary: '取消排程訂單' })
  @Post(':id/cancel')
  @RequirePermission(
    'operations.dispatch.create',
    'service.scheduled-orders.create',
  )
  async cancel(@Param('id') id: string, @Req() req: Request) {
    const actor = auditActor(req);
    const result = await this.scheduledOrders.cancel(id, actor.operatorName ?? actor.operatorId ?? null);
    await this.audit.write({
      ...actor,
      actionType: 'SCHEDULED_ORDER_CANCEL',
      targetType: 'SCHEDULED_ORDER',
      targetId: id,
      targetName: result.display_name,
      targetVehicle: result.vehicle_code,
      correlationId: id,
      actionDetail: { planned_start: result.planned_start },
      result: ActionResult.SUCCESS,
    });
    return result;
  }

  @ApiOperation({ summary: '建立排程訂單' })
  @Post()
  @RequirePermission(
    'operations.dispatch.create',
    'service.scheduled-orders.create',
  )
  async create(
    @Body()
    body: {
      request_key?: string;
      display_name?: string;
      vehicle_code?: string;
      route_id?: string;
      planned_start?: number;
    },
    @Req() req: Request,
  ) {
    const actor = auditActor(req);
    const result = await this.scheduledOrders.create(body, actor.operatorId);
    await this.audit.write({
      ...actor,
      actionType: 'SCHEDULED_ORDER_CREATE',
      targetType: 'SCHEDULED_ORDER',
      targetId: result.schedule_id,
      targetName: result.display_name,
      targetVehicle: result.vehicle_code,
      correlationId: result.schedule_id,
      actionDetail: {
        route_id: result.route_id,
        planned_start: result.planned_start,
      },
      result: ActionResult.SUCCESS,
    });
    return result;
  }
}
