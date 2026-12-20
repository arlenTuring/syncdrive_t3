import { Body, Controller, Get, Post, Query, Req, UnauthorizedException } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { readCookie, type AuthenticatedRequest } from '../access-control/access.guard';
import { AuthService } from '../access-control/auth.service';
import { NotificationService } from './notification.service';

/**
 * 頁首通知：登入即可看，不另設權限。
 * 全域守衛只在有 @RequirePermission 時驗登入，所以這裡自己驗（寫入要帶 CSRF）。
 */
@ApiTags('Notifications')
@Controller('syncdrive-api/notifications')
export class NotificationController {
  constructor(
    private readonly notifications: NotificationService,
    private readonly auth: AuthService,
  ) {}

  @ApiOperation({ summary: '目前登入者的通知' })
  @Get()
  async list(@Req() req: AuthenticatedRequest, @Query('limit') limit?: string) {
    return this.notifications.list(await this.accountOf(req, false), Number(limit) || 50);
  }

  @ApiOperation({ summary: '標記通知為已讀' })
  @Post('read')
  async read(@Req() req: AuthenticatedRequest, @Body() body: { ids?: string[] }) {
    const account = await this.accountOf(req, true);
    const ids = Array.isArray(body?.ids) ? body.ids.filter((id) => /^[0-9a-f-]{36}$/i.test(String(id))) : undefined;
    await this.notifications.markRead(account, ids);
    return this.notifications.list(account);
  }

  private async accountOf(req: AuthenticatedRequest, mutating: boolean): Promise<string> {
    const session = await this.auth.authenticate(readCookie(req), req.header('x-csrf-token') ?? undefined, mutating);
    if (!session) throw new UnauthorizedException('請先登入');
    return session.user.id;
  }
}
