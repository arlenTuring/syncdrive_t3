import { Injectable, Logger, OnModuleDestroy, OnModuleInit, Optional } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { OperatingClockService } from '../operating-day/operating-clock.service';

export type NotificationLevel = 'INFO' | 'WARNING' | 'ERROR';

export interface PublishInput {
  level: NotificationLevel;
  title: string;
  message: string;
  source: string;
  payload?: Record<string, unknown>;
  /** 同一件事只通知一次 */
  dedupeKey?: string;
  /** 多久後不再顯示（毫秒），預設 24 小時 */
  ttlMs?: number;
}

export interface NotificationRow {
  id: string;
  level: NotificationLevel;
  title: string;
  message: string;
  source_module: string | null;
  payload: Record<string, unknown> | null;
  created_at: number;
  read: boolean;
}

const DEFAULT_TTL_MS = 24 * 3600_000;
const PUMP_MS = 15_000;
/** 超過 30 分鐘還沒通知的偏差不補發 */
const STALE_DEVIATION_MS = 30 * 60_000;
const FUTURE_TOLERANCE_MS = 5 * 60_000;

/** 運行班表偏差 → 通知等級：故障、逾時結案、未開始最急 */
const DEVIATION_LEVEL: Record<string, NotificationLevel> = {
  faulted: 'ERROR',
  expired: 'ERROR',
  not_started: 'WARNING',
  started_late: 'WARNING',
  overrun: 'WARNING',
  vehicle_mismatch: 'WARNING',
  unplanned: 'WARNING',
  cancelled: 'INFO',
};

/**
 * 頁首通知（BUG-062）。
 *
 * 來源：
 * - 車輛運行班表的執行偏差（vehicle_run_schedule_log 的 notify＝true）：故障、逾時結案、過時未開始、晚開始、超時。
 *   每 15 秒把還沒通知的偏差轉成通知，寫回 notified_at。
 * - 車端回報的嚴重事件（CRITICAL）：由 MqttService 直接發，不等運行班表下一輪比對。
 *
 * 通知對所有人；已讀狀態各帳號分開記（notification_reads）。
 */
@Injectable()
export class NotificationService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(NotificationService.name);
  private timer?: NodeJS.Timeout;
  private pumping = false;

  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    @Optional() private readonly clock?: OperatingClockService,
  ) {}

  onModuleInit(): void {
    this.timer = setInterval(() => void this.pumpRunScheduleDeviations(), PUMP_MS);
    this.timer.unref?.();
  }

  onModuleDestroy(): void {
    if (this.timer) clearInterval(this.timer);
  }

  async publish(input: PublishInput): Promise<void> {
    const now = Date.now();
    await this.dataSource.query(
      `INSERT INTO notifications (level, title, message, source_module, payload, dedupe_key, expires_at, created_at)
       VALUES ($1, $2, $3, $4, $5::jsonb, $6, $7, $8)
       ON CONFLICT (dedupe_key) DO NOTHING`,
      [
        input.level,
        input.title.slice(0, 200),
        input.message,
        input.source,
        JSON.stringify(input.payload ?? {}),
        input.dedupeKey ?? null,
        now + (input.ttlMs ?? DEFAULT_TTL_MS),
        now,
      ],
    );
  }

  /** 安全版：通知失敗不能影響呼叫端（事件寫入、訂單處理） */
  async publishSafe(input: PublishInput): Promise<void> {
    try {
      await this.publish(input);
    } catch (error) {
      this.logger.warn(`通知寫入失敗：${(error as Error).message}`);
    }
  }

  async list(accountId: string, limit = 50): Promise<{ items: NotificationRow[]; unread: number }> {
    const now = Date.now();
    const visible = `(n.target_account_id IS NULL OR n.target_account_id = $1) AND (n.expires_at IS NULL OR n.expires_at > $2)`;
    const rows: Array<Omit<NotificationRow, 'read' | 'created_at'> & { created_at: string; read: boolean }> =
      await this.dataSource.query(
        `SELECT n.id, n.level, n.title, n.message, n.source_module, n.payload, n.created_at,
                (r.notification_id IS NOT NULL) AS read
         FROM notifications n
         LEFT JOIN notification_reads r ON r.notification_id = n.id AND r.account_id = $1
         WHERE ${visible}
         ORDER BY n.created_at DESC
         LIMIT $3`,
        [accountId, now, Math.max(1, Math.min(200, limit))],
      );
    const [{ unread }] = await this.dataSource.query(
      `SELECT COUNT(*)::int AS unread FROM notifications n
       WHERE ${visible}
         AND NOT EXISTS (SELECT 1 FROM notification_reads r WHERE r.notification_id = n.id AND r.account_id = $1)`,
      [accountId, now],
    );
    return {
      items: rows.map((row) => ({ ...row, created_at: Number(row.created_at), read: Boolean(row.read) })),
      unread: Number(unread),
    };
  }

  /** ids 省略＝全部標示已讀 */
  async markRead(accountId: string, ids?: string[]): Promise<void> {
    const now = Date.now();
    if (ids && ids.length === 0) return;
    await this.dataSource.query(
      `INSERT INTO notification_reads (notification_id, account_id, read_at)
       SELECT n.id, $1::varchar, $2::bigint FROM notifications n
       WHERE (n.target_account_id IS NULL OR n.target_account_id = $1::varchar)
         AND (n.expires_at IS NULL OR n.expires_at > $2::bigint)
         ${ids ? 'AND n.id = ANY($3::uuid[])' : ''}
       ON CONFLICT DO NOTHING`,
      ids ? [accountId, now, ids] : [accountId, now],
    );
  }

  /** 運行班表還沒通知的偏差 → 通知 */
  async pumpRunScheduleDeviations(): Promise<number> {
    if (this.pumping) return 0;
    this.pumping = true;
    try {
      const now = Date.now();
      // 太舊或時間在未來的（加速重播留下的）偏差不通知，直接標成已處理；不然一開機就湧出上萬則
      await this.dataSource.query(
        `UPDATE vehicle_run_schedule_log SET notified_at = $1
         WHERE notify = true AND notified_at IS NULL AND (at < $2 OR at > $3)`,
        [now, now - STALE_DEVIATION_MS, now + FUTURE_TOLERANCE_MS],
      );
      const rows: Array<{ id: string; title: string; detail: Record<string, unknown> | null; operating_day: string | null; at: string }> =
        await this.dataSource.query(
          `SELECT id, title, detail, operating_day, at FROM vehicle_run_schedule_log
           WHERE notify = true AND notified_at IS NULL
           ORDER BY at ASC LIMIT 200`,
        );
      const timeZone = rows.length && this.clock ? await this.clock.timeZone() : undefined;
      for (const row of rows) {
        const flag = String(row.detail?.flag ?? '');
        await this.publish({
          level: DEVIATION_LEVEL[flag] ?? 'WARNING',
          title: row.title,
          message: deviationMessage(row.detail ?? {}, timeZone),
          source: 'vehicle-run-schedule',
          payload: { log_id: Number(row.id), operating_day: row.operating_day, ...(row.detail ?? {}) },
          dedupeKey: `rsl:${row.id}`,
        });
      }
      if (rows.length) {
        await this.dataSource.query(
          `UPDATE vehicle_run_schedule_log SET notified_at = $1 WHERE id = ANY($2::bigint[])`,
          [Date.now(), rows.map((row) => row.id)],
        );
      }
      return rows.length;
    } catch (error) {
      this.logger.warn(`運行班表偏差轉通知失敗：${(error as Error).message}`);
      return 0;
    } finally {
      this.pumping = false;
    }
  }
}

/** 時間照系統基礎設定的時區（BUG-093） */
export function deviationMessage(detail: Record<string, unknown>, timeZone = 'Asia/Taipei'): string {
  const time = (value: unknown) => {
    const ms = Number(value);
    if (!Number.isFinite(ms) || ms <= 0) return null;
    return new Date(ms).toLocaleTimeString('zh-TW', { hour12: false, hour: '2-digit', minute: '2-digit', timeZone });
  };
  const start = time(detail.start);
  const parts = [`車輛 ${detail.vehicle ?? '—'}`, `班次 ${detail.trip_code ?? '—'}`];
  if (start) parts.push(`計畫 ${start} 開始`);
  return `${parts.join('，')}。詳見車輛運行班表。`;
}
