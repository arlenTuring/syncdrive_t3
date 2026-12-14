import { assertRevision, hasExpectedRevision, staleRevision } from '../common/revision';
import { BadRequestException, Injectable, Logger, OnModuleDestroy, OnModuleInit, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Socket } from 'node:net';
import { probeNtp } from './ntp-probe';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { SystemSetting } from '../database/entities/system-setting.entity';
import {
  createDefaultSystemFoundationSettings,
  foundationSettingsErrors,
  normalizeSystemFoundationSettings,
  SYSTEM_FOUNDATION_SETTINGS_KEY,
  type SystemFoundationSettings,
} from './system-foundation-settings';

const PASSWORD_MASK = '********';

const SYNC_INTERVAL_MS: Record<SystemFoundationSettings['ntp']['syncInterval'], number> = {
  '15m': 15 * 60_000,
  '1h': 60 * 60_000,
  '6h': 6 * 60 * 60_000,
  '12h': 12 * 60 * 60_000,
  '24h': 24 * 60 * 60_000,
};

/** 實際量到的校時狀態（只在記憶體；重啟後啟動時會重量一次） */
export type NtpRuntimeStatus = {
  /** 最後一次量測成功的伺服器 */
  server: string | null;
  lastSyncAt: string | null;
  offsetMs: number | null;
  lastAttemptAt: string | null;
  /** 最後一次量測失敗的原因；成功時為 null */
  lastError: string | null;
};

/** 系統實際使用的車輛通訊連線（部署設定 MQTT_URL；設定頁的 MQTT 欄位目前不套用到連線） */
export type MqttRuntimeStatus = { host: string; port: number; reachable: boolean; checkedAt: string };

function isPasswordMasked(value: string): boolean {
  return value.length === 0 || /^\*+$/.test(value);
}

/**
 * 系統基礎設定為全系統共用配置，存放於 system_settings。
 * API 回傳會遮罩 MQTT 密碼；私鑰永不經由此服務存放。
 */
@Injectable()
export class SystemFoundationSettingsService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(SystemFoundationSettingsService.name);
  private ntpStatus: NtpRuntimeStatus = { server: null, lastSyncAt: null, offsetMs: null, lastAttemptAt: null, lastError: null };
  private ntpTimer: NodeJS.Timeout | null = null;
  private ntpChecking: Promise<void> | null = null;

  constructor(
    @InjectRepository(SystemSetting)
    private readonly settings: Repository<SystemSetting>,
    @Optional() private readonly config?: ConfigService,
  ) {}

  onModuleInit(): void {
    if (process.env.NODE_ENV === 'test') return;
    // 每分鐘看一次是否到了設定的校時間隔
    this.ntpTimer = setInterval(() => void this.checkNtpIfDue(), 60_000);
    this.ntpTimer.unref?.();
    setTimeout(() => void this.checkNtpNow(), 5_000).unref?.();
  }

  onModuleDestroy(): void {
    if (this.ntpTimer) clearInterval(this.ntpTimer);
  }

  private async checkNtpIfDue(): Promise<void> {
    const { ntp } = await this.getStored().catch(() => createDefaultSystemFoundationSettings());
    const last = this.ntpStatus.lastAttemptAt ? Date.parse(this.ntpStatus.lastAttemptAt) : 0;
    // 失敗時 5 分鐘後重試，成功後照設定的間隔
    const lastFailed = this.ntpStatus.lastAttemptAt !== null && this.ntpStatus.lastSyncAt !== this.ntpStatus.lastAttemptAt;
    const interval = lastFailed ? 5 * 60_000 : SYNC_INTERVAL_MS[ntp.syncInterval] ?? SYNC_INTERVAL_MS['1h'];
    if (Date.now() - last >= interval) await this.checkNtpNow();
  }

  /** 依序量主要、備援伺服器，第一個成功的為準 */
  checkNtpNow(): Promise<void> {
    if (this.ntpChecking) return this.ntpChecking;
    this.ntpChecking = (async () => {
      const { ntp } = await this.getStored().catch(() => createDefaultSystemFoundationSettings());
      const servers = [ntp.primaryServer, ntp.backupServer].map((s) => s.trim()).filter(Boolean);
      const failures: string[] = [];
      const attemptAt = new Date().toISOString();
      for (const server of servers) {
        try {
          const result = await probeNtp(server);
          this.ntpStatus = { server, lastSyncAt: attemptAt, offsetMs: Math.round(result.offsetMs * 1000) / 1000, lastAttemptAt: attemptAt, lastError: failures.length ? failures.join('；') : null };
          return;
        } catch (error) {
          const reason = (error as NodeJS.ErrnoException).code === 'ENOTFOUND' ? '找不到這個伺服器名稱' : (error as Error).message;
          failures.push(`${server}：${reason}`);
        }
      }
      this.ntpStatus = { ...this.ntpStatus, lastAttemptAt: attemptAt, lastError: failures.join('；') || '沒有設定校時伺服器' };
      this.logger.warn(`校時量測失敗：${this.ntpStatus.lastError}`);
    })().finally(() => {
      this.ntpChecking = null;
    });
    return this.ntpChecking;
  }

  getNtpStatus(): NtpRuntimeStatus {
    return { ...this.ntpStatus };
  }

  private async mqttStatus(): Promise<MqttRuntimeStatus> {
    const url = this.config?.get<string>('MQTT_URL') ?? process.env.MQTT_URL ?? 'mqtt://127.0.0.1:1883';
    let host = '127.0.0.1';
    let port = 1883;
    try {
      const parsed = new URL(url.replace(/^mqtts?:/, 'http:'));
      host = parsed.hostname || host;
      port = parsed.port ? Number(parsed.port) : url.startsWith('mqtts') ? 8883 : 1883;
    } catch {
      // 用預設
    }
    const reachable = await new Promise<boolean>((resolve) => {
      const socket = new Socket();
      const done = (ok: boolean) => {
        socket.destroy();
        resolve(ok);
      };
      socket.setTimeout(2000, () => done(false));
      socket.once('error', () => done(false));
      socket.connect(port, host, () => done(true));
    });
    return { host, port, reachable, checkedAt: new Date().toISOString() };
  }

  private async getStored(): Promise<SystemFoundationSettings> {
    const row = await this.settings.findOne({
      where: { settingKey: SYSTEM_FOUNDATION_SETTINGS_KEY },
    });
    if (!row) return createDefaultSystemFoundationSettings();
    return normalizeSystemFoundationSettings(row.settingValue);
  }

  private redact(settings: SystemFoundationSettings): SystemFoundationSettings {
    return {
      ...settings,
      mqtt: {
        ...settings.mqtt,
        password: settings.mqtt.password ? PASSWORD_MASK : '',
      },
    };
  }

  async get(): Promise<SystemFoundationSettings> {
    return this.redact(await this.getStored());
  }

  /** 全域參數的車輛最高設計車速（km/h）；降級限速、圍籬速限以它為上限（BUG-036） */
  async vehicleMaxSpeedKmh(): Promise<number> {
    return (await this.getStored()).globalParams.vehicleMaxSpeedKmh;
  }

  /** 車速超過最高設計車速就丟 400，訊息寫出目前的上限與設定位置 */
  async assertWithinVehicleMaxSpeed(label: string, value: unknown): Promise<void> {
    if (value == null) return;
    const max = await this.vehicleMaxSpeedKmh();
    if (Number(value) > max) {
      throw new BadRequestException(
        `${label}最多 ${max} km/h（全域參數的車輛最高設計車速）`,
      );
    }
  }

  /**
   * 畫面用：設定加上 revision（存檔時間），儲存時帶回比對（BUG-075）。
   * 其他模組讀設定用 get()，不受影響。
   */
  async getWithRevision(): Promise<SystemFoundationSettings & { revision: string; runtime: { ntp: NtpRuntimeStatus; mqtt: MqttRuntimeStatus } }> {
    const row = await this.settings.findOne({ where: { settingKey: SYSTEM_FOUNDATION_SETTINGS_KEY } });
    return this.withRuntime({ ...(await this.get()), revision: String(row?.updatedAt ?? '') });
  }

  /** 校時欄位改用實際量到的值；另外附上實際的 MQTT 連線 */
  private async withRuntime<T extends SystemFoundationSettings>(settings: T): Promise<T & { runtime: { ntp: NtpRuntimeStatus; mqtt: MqttRuntimeStatus } }> {
    const ntp = this.getNtpStatus();
    return {
      ...settings,
      ntp: { ...settings.ntp, lastSyncAt: ntp.lastSyncAt, currentOffsetMs: ntp.offsetMs },
      runtime: { ntp, mqtt: await this.mqttStatus() },
    };
  }

  async save(
    raw: unknown,
    updatedBy?: string,
  ): Promise<SystemFoundationSettings & { revision: string }> {
    // 不合理的值整份不存，回 400 並列出原因（BUG-036）
    const errors = foundationSettingsErrors(raw);
    if (errors.length > 0) throw new BadRequestException(errors);
    const expectedRevision = (raw as { revision?: unknown } | null)?.revision;
    const stored = await this.settings.findOne({ where: { settingKey: SYSTEM_FOUNDATION_SETTINGS_KEY } });
    if (stored) assertRevision(stored.updatedAt, expectedRevision, '系統基礎設定');
    const incoming = normalizeSystemFoundationSettings(raw);
    const existing = await this.getStored();

    const mqttPassword = isPasswordMasked(incoming.mqtt.password)
      ? existing.mqtt.password
      : incoming.mqtt.password;

    // 校時狀態不存設定（BUG-008：以前存檔就把「上次成功同步」寫成存檔時間、偏移固定 0.842 ms）；
    // 實際值由 checkNtpNow 量測，讀取時帶出
    const value: SystemFoundationSettings = {
      ...incoming,
      mqtt: {
        ...incoming.mqtt,
        password: mqttPassword,
      },
      ntp: {
        ...incoming.ntp,
        lastSyncAt: null,
        currentOffsetMs: null,
      },
    };

    const now = Date.now();
    let row = stored;
    if (!row) {
      row = this.settings.create({
        settingKey: SYSTEM_FOUNDATION_SETTINGS_KEY,
        settingValue: value,
        valueType: 'json',
        description: '系統基礎設定（語系／NTP／備份／TLS 政策／安全／MQTT／全域參數）',
        updatedBy: updatedBy || undefined,
        createdAt: now,
        updatedAt: now,
      });
    } else {
      const previous = row.updatedAt;
      row.settingValue = value;
      row.valueType = 'json';
      if (updatedBy) row.updatedBy = updatedBy;
      row.updatedAt = Math.max(now, Number(previous ?? 0) + 1);
      if (hasExpectedRevision(expectedRevision)) {
        // 比對與寫入同一句 SQL，兩人幾乎同時存時也只有一個成功
        const result = await this.settings.update(
          { settingKey: SYSTEM_FOUNDATION_SETTINGS_KEY, updatedAt: previous },
          { settingValue: value as never, valueType: 'json', updatedAt: row.updatedAt, ...(updatedBy ? { updatedBy } : {}) },
        );
        if (!result.affected) throw staleRevision('系統基礎設定');
        await this.checkNtpNow().catch(() => undefined);
        return this.withRuntime({ ...this.redact(value), revision: String(row.updatedAt) });
      }
    }
    await this.settings.save(row);
    await this.checkNtpNow().catch(() => undefined);
    return this.withRuntime({ ...this.redact(value), revision: String(row.updatedAt) });
  }
}
