import { All, Controller, ForbiddenException, Req, Res, ServiceUnavailableException } from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import type { Response } from 'express';
import * as https from 'node:https';
import { type AuthenticatedRequest, RequirePermission } from '../access-control/access.guard';
import { SUPER_ADMIN_ROLE_CODE } from '../access-control/access.service';

const PREFIX = '/syncdrive-api/system-update/ui';

/**
 * 進階管理模式「系統資料更新」：畫面與工作都在主機上的更新代理（9443）裡，
 * 後端只檢查是不是最高管理員，再帶著更新代理金鑰轉送。
 * 系統更新會重開後端：轉送中斷時工作照常在主機上跑，畫面自己重連。
 */
@ApiExcludeController()
@Controller('syncdrive-api/system-update')
@RequirePermission('system.data-admin.view')
export class SystemUpdateController {
  @All(['ui', 'ui/*path'])
  proxy(@Req() req: AuthenticatedRequest, @Res() res: Response): void {
    if (!req.authUser?.roles.some((role) => role.code === SUPER_ADMIN_ROLE_CODE)) {
      throw new ForbiddenException('系統資料更新只限最高管理員');
    }
    const token = process.env.UPDATE_AGENT_TOKEN ?? '';
    if (!token) throw new ServiceUnavailableException('這台主機沒有設定更新代理');
    const agent = new URL(process.env.UPDATE_AGENT_URL || 'https://host.docker.internal:9443');
    const sub = req.originalUrl.slice(PREFIX.length) || '/';

    // express 已經把 JSON 本文讀掉了：重新序列化送出；其他（沒有本文）照原樣接過去
    const json = req.is('application/json') ? Buffer.from(JSON.stringify(req.body ?? {})) : null;
    const headers: Record<string, string> = { authorization: `Bearer ${token}` };
    for (const name of ['content-type', 'accept', 'range']) {
      const value = req.headers[name];
      if (typeof value === 'string') headers[name] = value;
    }
    if (json) headers['content-length'] = String(json.length);

    const upstream = https.request(
      {
        host: agent.hostname,
        port: Number(agent.port || 9443),
        path: `/v1/ui${sub.startsWith('/') ? sub : `/${sub}`}`,
        method: req.method,
        headers,
        // shortcut: 更新代理是同一台主機的自簽憑證，經 Docker 內部閘道連線不驗憑證；代理移到別台主機時要改成釘選指紋
        rejectUnauthorized: false,
      },
      (up) => {
        const out: Record<string, string> = { 'X-Accel-Buffering': 'no' };
        for (const name of ['content-type', 'content-length', 'content-disposition', 'cache-control', 'x-job-id']) {
          const value = up.headers[name];
          if (typeof value === 'string') out[name] = value;
        }
        res.writeHead(up.statusCode ?? 502, out);
        up.pipe(res);
      },
    );
    upstream.on('error', (err) => {
      if (!res.headersSent) res.status(502).json({ statusCode: 502, message: `連不上主機的更新代理：${err.message}` });
      else res.destroy();
    });
    res.on('close', () => upstream.destroy());
    if (json) upstream.end(json);
    else req.pipe(upstream);
  }
}
