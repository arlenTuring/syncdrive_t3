import { AuditAction, setAuditContext } from '../audit/audit-action.decorator';
import { Body, Controller, Get, Put, Req } from '@nestjs/common';
import type { Request } from 'express';
import { ApiBody, ApiOperation, ApiTags } from '@nestjs/swagger';
import { RequirePermission } from '../access-control/access.guard';
import {
  HttpsCertificateService,
  type HttpsCertificateStatus,
} from './https-certificate.service';
import { SystemFoundationSettingsService } from './system-foundation-settings.service';
import type { SystemFoundationSettings } from './system-foundation-settings';

/** 比對改前改後時拿掉量測值與版本（每次都會變，不是使用者改的） */
function comparable(settings: unknown): unknown {
  if (!settings || typeof settings !== 'object') return settings;
  const { runtime: _runtime, revision: _revision, ...rest } = settings as Record<string, unknown>;
  const ntp = rest.ntp && typeof rest.ntp === 'object' ? { ...(rest.ntp as Record<string, unknown>) } : undefined;
  if (ntp) {
    delete ntp.lastSyncAt;
    delete ntp.currentOffsetMs;
    rest.ntp = ntp;
  }
  return rest;
}

class RotateHttpsCertificateDto {
  /** PEM 憑證（可含憑證鏈） */
  certificatePem!: string;
  /** PEM 私鑰；僅寫入伺服器，永不回傳 */
  privateKeyPem!: string;
}

@ApiTags('SystemFoundation')
@Controller('syncdrive-api/system/foundation')
@RequirePermission('system.foundation.view')
export class SystemFoundationController {
  constructor(
    private readonly foundationSettings: SystemFoundationSettingsService,
    private readonly httpsCertificates: HttpsCertificateService,
  ) {}

  @Get('settings')
  @ApiOperation({ summary: '取得系統基礎設定（全系統共用；密碼已遮罩）' })
  async getSettings(): Promise<SystemFoundationSettings & { revision: string }> {
    return this.foundationSettings.getWithRevision();
  }

  /**
   * 車輛最高設計車速（BUG-036）。降級、虛擬圍籬的表單用它當上限，
   * 有那兩頁檢視權限、但沒有系統設定權限的人也要讀得到，所以另開一支只回這個值。
   */
  @Get('vehicle-speed-limits')
  @RequirePermission('system.foundation.view', 'operations.degraded.view', 'site.virtual-fence.view')
  @ApiOperation({ summary: '車輛最高設計車速與解除後恢復車速（全域參數）' })
  async getVehicleSpeedLimits(): Promise<{ vehicle_max_speed_kmh: number; default_vehicle_speed_limit_kmh: number }> {
    const { globalParams } = await this.foundationSettings.get();
    return {
      vehicle_max_speed_kmh: globalParams.vehicleMaxSpeedKmh,
      default_vehicle_speed_limit_kmh: globalParams.defaultVehicleSpeedLimitKmh,
    };
  }

  /** 控制點是否停用：地圖編輯器決定要不要顯示，看得到地圖的人都要讀得到 */
  @Get('control-points')
  @RequirePermission('system.foundation.view', 'site.map.view')
  @ApiOperation({ summary: '控制點是否停用（全域參數）' })
  async getControlPoints(): Promise<{ disabled: boolean }> {
    return { disabled: (await this.foundationSettings.get()).globalParams.controlPointsDisabled };
  }

  @AuditAction('SYSTEM_SETTINGS_UPDATE')
  @Put('settings')
  @RequirePermission('system.foundation.edit')
  @ApiOperation({ summary: '儲存系統基礎設定（全系統共用）' })
  @ApiBody({ description: '系統基礎設定完整物件' })
  async putSettings(
    @Body() body: SystemFoundationSettings,
    @Req() request: Request,
  ): Promise<SystemFoundationSettings> {
    const before = await this.foundationSettings.getWithRevision();
    const saved = await this.foundationSettings.save(body);
    setAuditContext(request, { id: 'system-foundation', name: '系統基礎設定', before: comparable(before), after: comparable(saved) });
    return saved;
  }

  @Get('ssl/certificate')
  @ApiOperation({
    summary: '取得 HTTPS 傳輸憑證狀態（僅公開 metadata，不含私鑰）',
  })
  getCertificateStatus(): HttpsCertificateStatus {
    return this.httpsCertificates.getStatus();
  }

  @AuditAction('SYSTEM_SSL_UPDATE', { detail: () => ({}) })
  @Put('ssl/certificate')
  @RequirePermission('system.foundation.edit')
  @ApiOperation({
    summary: '上傳／輪替 HTTPS 憑證與私鑰（私鑰只寫入磁碟，回應不含私鑰）',
  })
  @ApiBody({ type: RotateHttpsCertificateDto })
  rotateCertificate(
    @Body() body: RotateHttpsCertificateDto,
    @Req() request: Request,
  ): HttpsCertificateStatus {
    setAuditContext(request, { id: 'https-certificate', name: 'HTTPS 傳輸憑證' });
    return this.httpsCertificates.rotate(
      body?.certificatePem ?? '',
      body?.privateKeyPem ?? '',
    );
  }
}
