import { Injectable, Logger, OnModuleDestroy, OnModuleInit, Optional } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import type { Repository } from 'typeorm';
import { EventsGateway } from '../events/events.gateway';
import { RedisService } from '../redis/redis.service';
import { VTMS_VEHICLE_CODES } from '../common/vehicle-codes';
import { withDerivedOffline } from '../common/vehicle-liveness';
import { Vehicle } from '../database/entities/vehicle.entity';
import { MqttService } from '../mqtt/mqtt.service';

/**
 * 失聯巡檢。
 *
 * <h3>為什麼需要主動掃</h3>
 * 失聯的定義是「一段時間沒收到東西」，而「沒收到」本身不會觸發任何事件——沒有訊息
 * 進來，就沒有程式被叫起來。圖台如果只在收到心跳時才更新，一台斷線的車會永遠停在
 * 它最後一次回報的狀態，看起來一切正常。
 *
 * 所以要有人固定去問「現在幾點了、上一次收到是什麼時候」。
 *
 * <h3>只在狀態翻轉時推播</h3>
 * 每一拍都推等於自己製造 11 Hz 的流量，而且蓋掉車端真正的健康狀態。只有
 * 在線↔失聯<strong>換邊</strong>時才送一次。
 */
const SWEEP_INTERVAL_MS = 1_000;
/**
 * 巡檢比預定晚這麼多才跑，代表後端主執行緒剛被別的工作卡住（例如處理很大的班表資料）。
 * 卡住期間車輛訊息其實有到、只是還排在後面沒處理，這時判失聯會誤報（BUG-014）。
 */
const LOOP_STALL_MS = 1_500;
/** 卡住之後，給排隊中的訊息多少時間處理完，才恢復判定失聯 */
const STALL_GRACE_MS = 3_000;

@Injectable()
export class VehicleLivenessService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(VehicleLivenessService.name);
  private timer: ReturnType<typeof setInterval> | null = null;
  /** 上一輪判定的結果，用來認出翻轉；啟動時未知，第一輪一律視為翻轉 */
  private readonly lastOffline = new Map<string, boolean>();
  private lastTick = 0;
  /** 這個時刻之前不把在線的車判成失聯（主執行緒剛卡住過） */
  private graceUntil = 0;

  constructor(
    private readonly redis: RedisService,
    private readonly events: EventsGateway,
    @Optional() private readonly mqtt?: MqttService,
    @Optional()
    @InjectRepository(Vehicle)
    private readonly vehicles?: Repository<Vehicle>,
  ) {}

  onModuleInit() {
    this.lastTick = Date.now();
    this.timer = setInterval(() => {
      const now = Date.now();
      const late = now - this.lastTick - SWEEP_INTERVAL_MS;
      this.lastTick = now;
      if (late >= LOOP_STALL_MS) {
        this.graceUntil = now + STALL_GRACE_MS;
        this.logger.warn(`後端主執行緒卡住約 ${Math.round(late / 100) / 10} 秒，暫緩失聯判定 ${STALL_GRACE_MS / 1000} 秒`);
      }
      void this.sweep(now).catch((err) => {
        this.logger.warn(
          `失聯巡檢失敗：${err instanceof Error ? err.message : String(err)}`,
        );
      });
    }, SWEEP_INTERVAL_MS);
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  /**
   * 通訊中斷事件（BUG-077）：沒收到心跳超過失聯門檻的兩倍才記，同一段失聯只記一次。
   * 失聯門檻本身只差一拍就會翻轉（心跳間隔抖一下），每次翻轉都記會灌爆事件中心。
   * 從沒收到過心跳的車（剛註冊、後端剛啟動）不記。
   */
  private readonly commLostRecorded = new Set<string>();

  private async maybeRecordCommLost(
    code: string,
    isOffline: boolean,
    mark: { receivedAt: number } | null,
    now: number,
  ): Promise<void> {
    if (!isOffline) {
      this.commLostRecorded.delete(code);
      return;
    }
    if (!mark || this.commLostRecorded.has(code)) return;
    if (now - mark.receivedAt < this.redis.offlineAfterMs * 2) return;
    this.commLostRecorded.add(code);
    const eventId = await this.mqtt?.recordCommLostEvent(code, mark.receivedAt, now);
    if (eventId) {
      this.events.broadcastEvent({
        id: eventId,
        vehicleCode: code,
        event_code: 'VEHICLE_COMM_LOST',
        severity: 'WARNING',
        timestamp: now,
        source: 'LIVENESS_MONITOR',
      });
    }
  }

  /** 測試用：模擬主執行緒剛卡住 */
  holdOfflineUntil(until: number) {
    this.graceUntil = until;
  }

  async sweep(now = Date.now()): Promise<{ offline: string[]; changed: string[] }> {
    const offline: string[] = [];
    const changed: string[] = [];

    const registered = this.vehicles
      ? await this.vehicles.find({ where: { isActive: true }, select: { vehicleCode: true } })
      : [];
    const vehicleCodes = registered.length > 0
      ? registered.map((vehicle) => vehicle.vehicleCode)
      : [...VTMS_VEHICLE_CODES];

    for (const code of vehicleCodes) {
      const mark = await this.redis.getLivenessMark(code);
      const stale = mark === null || now - mark.receivedAt > this.redis.offlineAfterMs;
      // 主執行緒剛卡住：原本在線的車先不判失聯，等排隊的訊息處理完再看
      const isOffline = stale && !(now < this.graceUntil && this.lastOffline.get(code) === false);
      if (isOffline) offline.push(code);

      await this.maybeRecordCommLost(code, isOffline, mark, now);

      const previous = this.lastOffline.get(code);
      if (previous === isOffline) continue;
      this.lastOffline.set(code, isOffline);
      // 啟動後第一輪：還沒收到任何心跳的車本來就該是失聯，不值得記一筆
      if (previous === undefined && isOffline) continue;
      changed.push(code);

      const health = await this.redis.getHealth(code);
      this.events.broadcastHealth(code, withDerivedOffline(health, isOffline, mark));
      this.logger.warn(
        isOffline
          ? `${code} 失聯：最後一次收到心跳是 ${
              mark ? `${Math.round((now - mark.receivedAt) / 1000)} 秒前` : '從未收到'
            }`
          : `${code} 恢復連線`,
      );
    }

    return { offline, changed };
  }
}
