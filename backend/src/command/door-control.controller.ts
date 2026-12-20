import { BadRequestException, Body, Controller, ForbiddenException, Get, Param, Post, Req } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { RequirePermission, type AuthenticatedRequest } from '../access-control/access.guard';
import { auditActor } from '../audit/audit-action.decorator';
import { AuditService } from '../audit/audit.service';
import { REGISTERED_VEHICLE_CODE_PATTERN } from '../common/vehicle-codes';
import { CommandType } from '../database/entities/command-log.entity';
import { ActionResult, OperatorActionType } from '../database/entities/operator-action-log.entity';
import { CommandService } from './command.service';

const DOOR_ACTIONS = ['OPEN', 'CLOSE'] as const;
const DOOR_IDS = ['ALL', 'RF', 'RR', 'LF', 'LR'] as const;

/**
 * 車門月台控制頁的門控（BUG-001）。
 *
 * 協議只有車門 DOOR_CONTROL 的開門、關門（動態控制與特殊事件協議 §2）；
 * 停止、鎖定與月台門控制協議沒有定義，畫面上不開放。
 * 車速不是 0 時車端會拒絕，結果在 ack 回來，畫面用 GET door-command/:id 查。
 */
@ApiTags('PSD control')
@Controller('syncdrive-api/psd-control')
export class DoorControlController {
  constructor(
    private readonly commands: CommandService,
    private readonly audit: AuditService,
  ) {}

  @ApiOperation({ summary: '送出車門／月台門指令' })
  @Post('door-command')
  @RequirePermission('operations.psd-control.control')
  async send(
    @Body() body: { vehicle_code?: string; door_action?: string; door_id?: string },
    @Req() req: AuthenticatedRequest,
  ) {
    const vehicleCode = String(body?.vehicle_code ?? '');
    const doorAction = String(body?.door_action ?? '').toUpperCase();
    const doorId = String(body?.door_id ?? 'ALL').toUpperCase();
    if (!REGISTERED_VEHICLE_CODE_PATTERN.test(vehicleCode)) throw new BadRequestException('車號格式不正確');
    if (!(DOOR_ACTIONS as readonly string[]).includes(doorAction)) {
      throw new BadRequestException('門控只支援開門、關門；停止與鎖定在協議中沒有定義');
    }
    if (!(DOOR_IDS as readonly string[]).includes(doorId)) throw new BadRequestException('車門代號只能是 ALL、RF、RR、LF、LR');
    if (!req.authUser) throw new ForbiddenException('請先登入');
    const params = { door_action: doorAction, door_id: doorId };
    const row = await this.commands.executeCommand({ vehicle_code: vehicleCode, action: CommandType.DOOR_CONTROL, params });
    await this.audit.write({
      ...auditActor(req),
      actionType: OperatorActionType.COMMAND_DISPATCH,
      targetVehicle: vehicleCode,
      correlationId: row.commandId,
      actionDetail: { command_id: row.commandId, action: CommandType.DOOR_CONTROL, params },
      result: ActionResult.SUCCESS,
    });
    return { command_id: row.commandId, sent_at: Number(row.sentAt) };
  }

  @ApiOperation({ summary: '查詢車門指令執行狀態' })
  @Get('door-command/:id')
  @RequirePermission('operations.psd-control.view')
  status(@Param('id') id: string) {
    if (!/^CMD-[0-9]{8}-[0-9A-F]{6}$/.test(id)) throw new BadRequestException('指令編號格式不正確');
    return this.commands.commandStatus(id);
  }
}
