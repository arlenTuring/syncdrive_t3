import { BadRequestException, Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { randomUUID } from 'crypto';
import { DataSource } from 'typeorm';
import { DispatchEngineService } from '../dispatch/dispatch-engine.service';
import type { PlannedDispatch } from '../dispatch/dispatch.plan';
import { OperatingClockService } from '../operating-day/operating-clock.service';
import { operatingDayOf } from '../operating-day/operating-day';
import {
  cardState,
  collectCards,
  compareVersions,
  DEFAULT_RUN_SCHEDULE_SETTINGS,
  DEVIATION_MS,
  DEVIATIONS,
  deviations,
  FLAG_LABELS,
  generateTimeOn,
  nextDay,
  parseSettings,
  planChanges,
  planDaysFor,
  targetDayAt,
  windowFor,
  type CardFlag,
  type LiveOrder,
  type RotationLegInput,
  type RunCard,
  type RunScheduleSettings,
} from '@syncdrive/dispatch-rotation-core';

const SETTINGS_KEY = 'vehicle_run_schedule.settings';
const TICK_MS = 60_000;
/** 紀錄一次寫幾筆；每筆 9 個參數，遠低於 PostgreSQL 一次 65535 個參數的上限 */
const LOG_BATCH = 500;
const LOG_COLUMNS = 9;

type LogInput = {
  scheduleId?: string;
  operatingDay?: string;
  kind: LogKind;
  title: string;
  detail: Record<string, unknown>;
  actor?: string;
  dedupeKey?: string;
  notify?: boolean;
  at?: number;
};
/** 現行計畫重建很重：這段時間（實際時間）內重用 */
const CURRENT_CACHE_MS = 50_000;
/** 班表保留幾天（營運時間） */
const KEEP_DAYS = 60;
const DAY_MS = 86_400_000;

type ScheduleRow = {
  id: string;
  operating_day: string;
  window_start: string;
  window_end: string;
  trigger: 'auto' | 'manual';
  settings: RunScheduleSettings;
  cards: RunCard[];
  generated_at: string;
  generated_by: string | null;
};

type OrderRow = {
  order_id: string;
  plan_order_id: string | null;
  vehicle_code: string;
  status: string;
  planned_start: string | null;
  planned_end: string | null;
  started: string | null;
  ended: string | null;
  cancel_at: string | null;
  closed_reason: string | null;
  cancel_source: string | null;
  trip_code: string | null;
};

export type LogKind = 'generate' | 'settings' | 'plan_change' | 'deviation';

const num = (value: string | null | undefined): number | null => (value == null || value === '' ? null : Number(value));

/**
 * 車輛運行班表：每天在設定的時刻產出下一個營運日的班表，畫面上跟現行計畫、現場訂單比對，
 * 計畫有變、現場沒照班表走的地方標出來並記進更新紀錄（偏差另標「要通知」，通知機制之後做）。
 */
@Injectable()
export class VehicleRunScheduleService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(VehicleRunScheduleService.name);
  private timer: NodeJS.Timeout | null = null;
  private ticking = false;
  private current: { key: string; at: number; cards: RunCard[] } | null = null;
  private lastCleanupDay: string | null = null;
  /** 目前班表已寫過的紀錄去重鍵（見 logMany） */
  private loggedKeys: { scheduleId: string; keys: Set<string> } | null = null;

  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly engine: DispatchEngineService,
    private readonly clock: OperatingClockService,
  ) {}

  onModuleInit(): void {
    this.timer = setInterval(() => void this.tick(), TICK_MS);
    this.timer.unref?.();
  }

  onModuleDestroy(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  async tick(): Promise<void> {
    if (this.ticking) return;
    this.ticking = true;
    try {
      await this.autoGenerate();
      await this.recordChanges();
      await this.cleanup();
    } catch (error) {
      this.logger.error(`車輛運行班表檢查失敗：${(error as Error).message}`);
    } finally {
      this.ticking = false;
    }
  }

  async settings(): Promise<{ settings: RunScheduleSettings; updatedAt: number | null; updatedBy: string | null }> {
    const rows: Array<{ setting_value: { settings?: Partial<RunScheduleSettings> }; updated_at: string | null; updated_by: string | null }> =
      await this.dataSource.query('SELECT setting_value, updated_at, updated_by FROM system_settings WHERE setting_key = $1', [SETTINGS_KEY]);
    const row = rows[0];
    return {
      settings: { ...DEFAULT_RUN_SCHEDULE_SETTINGS, ...(row?.setting_value?.settings ?? {}) },
      updatedAt: num(row?.updated_at),
      updatedBy: row?.updated_by ?? null,
    };
  }

  async saveSettings(input: unknown, by: string): Promise<RunScheduleSettings> {
    let settings: RunScheduleSettings;
    try {
      settings = parseSettings(input);
    } catch (error) {
      throw new BadRequestException((error as Error).message);
    }
    const before = (await this.settings()).settings;
    const now = Date.now();
    await this.dataSource.query(
      `INSERT INTO system_settings (setting_key, setting_value, value_type, description, updated_by, created_at, updated_at)
       VALUES ($1, $2::jsonb, 'json', '車輛運行班表設定', $3, $4, $4)
       ON CONFLICT (setting_key) DO UPDATE SET
         setting_value = EXCLUDED.setting_value, updated_by = EXCLUDED.updated_by, updated_at = EXCLUDED.updated_at`,
      [SETTINGS_KEY, JSON.stringify({ settings }), by, now],
    );
    await this.log({
      kind: 'settings',
      title: `設定改為每天 ${settings.generateAt} 產出，${describeRange(settings)}`,
      detail: { before, after: settings },
      actor: by,
    });
    // 範圍改了就把還在用的那幾天重產，畫面馬上照新設定
    if (before.beforeHours !== settings.beforeHours || before.afterHours !== settings.afterHours) {
      const rows: Array<{ operating_day: string }> = await this.dataSource.query(
        'SELECT DISTINCT operating_day FROM vehicle_run_schedules WHERE operating_day >= $1 ORDER BY operating_day',
        [this.clock.operatingDay()],
      );
      for (const row of rows) await this.generate(row.operating_day, settings, 'manual', by);
    }
    return settings;
  }

  /** 立刻產生此刻應該看的那一張（過了今天的產出時刻就是明天那張） */
  async generateNow(by: string): Promise<{ id: string; operatingDay: string }> {
    const { settings } = await this.settings();
    const day = targetDayAt(this.clock.now(), settings);
    const id = await this.generate(day, settings, 'manual', by);
    return { id, operatingDay: day };
  }

  private async autoGenerate(): Promise<void> {
    const { settings } = await this.settings();
    const now = this.clock.now();
    const today = this.clock.operatingDay();
    if (now < generateTimeOn(today, settings)) return;
    const target = nextDay(today);
    const rows = await this.dataSource.query(
      `SELECT 1 FROM vehicle_run_schedules WHERE operating_day = $1 AND trigger = 'auto' LIMIT 1`,
      [target],
    );
    if (rows.length > 0) return;
    await this.generate(target, settings, 'auto', '系統');
  }

  private async generate(day: string, settings: RunScheduleSettings, trigger: 'auto' | 'manual', by: string): Promise<string> {
    const window = windowFor(day, settings);
    const cards = await this.buildCards(window, true);
    const previous = await this.latestFor(day);
    const id = randomUUID();
    const at = this.clock.now();
    await this.dataSource.query(
      `INSERT INTO vehicle_run_schedules (id, operating_day, window_start, window_end, trigger, settings, cards, generated_at, generated_by)
       VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7::jsonb, $8, $9)`,
      [id, day, window.start, window.end, trigger, JSON.stringify(settings), JSON.stringify(cards), at, by],
    );
    const diff = previous ? compareVersions(previous.cards, cards) : null;
    const vehicles = new Set(cards.map((card) => card.vehicle)).size;
    const rotation = cards.filter((card) => card.kind === 'rotation').length;
    await this.log({
      scheduleId: id,
      operatingDay: day,
      kind: 'generate',
      title: `${trigger === 'auto' ? '自動產出' : '立刻產生'} ${day} 班表：${vehicles} 台車、${cards.length} 張卡${rotation ? `（輪替 ${rotation} 段）` : ''}`,
      detail: { trigger, window, cards: cards.length, vehicles, rotation, diffFromPrevious: diff, previousId: previous?.id ?? null },
      actor: by,
      at,
    });
    this.current = null;
    return id;
  }

  /** 範圍內真的會下的單：各營運日的每日計畫（含輪替）加上輪替監看要下的其他調車段 */
  private async buildCards(window: { start: number; end: number }, fresh = false): Promise<RunCard[]> {
    const key = `${window.start}|${window.end}`;
    if (!fresh && this.current?.key === key && Date.now() - this.current.at < CURRENT_CACHE_MS) return this.current.cards;
    const today = this.clock.operatingDay();
    const days = planDaysFor(window);
    const plans: Array<{ day: string; planned: PlannedDispatch[] }> = [];
    for (const day of days) {
      const plan = await this.engine.planForDay(day, { allowAuto: day >= today }).catch((error) => {
        this.logger.warn(`${day} 計畫展開失敗：${(error as Error).message}`);
        return null;
      });
      if (plan) plans.push({ day, planned: plan.planned });
    }
    const legs: Array<{ operating_day: string; shunts: RotationLegInput[] }> = await this.dataSource.query(
      `SELECT operating_day, shunts FROM vehicle_rotation_items
       WHERE status IN ('confirmed', 'done', 'aborted') AND operating_day = ANY($1)
         AND (clock_run IS NULL OR clock_run = $2::text)`,
      [days, this.clock.testRun()],
    );
    const cards = collectCards({
      plans,
      rotationLegs: legs.map((row) => ({ operatingDay: row.operating_day, legs: row.shunts ?? [] })),
      window,
    });
    this.current = { key, at: Date.now(), cards };
    return cards;
  }

  private async latestFor(day: string): Promise<{ id: string; cards: RunCard[] } | null> {
    const [row]: Array<{ id: string; cards: RunCard[] }> = await this.dataSource.query(
      `SELECT id, cards FROM vehicle_run_schedules WHERE operating_day = $1 ORDER BY generated_at DESC LIMIT 1`,
      [day],
    );
    return row ?? null;
  }

  private async schedule(id?: string): Promise<ScheduleRow | null> {
    if (id) {
      const [row] = await this.dataSource.query('SELECT * FROM vehicle_run_schedules WHERE id = $1', [id]);
      return row ?? null;
    }
    // 此刻在用的那一張：相鄰兩天的範圍會重疊（前一天延到隔天清晨、隔天從前一晚開始），
    // 重疊時段以「此刻的營運日」那一張為準；凌晨 00:00～06:00 不能還停在前一天（BUG-064）。
    // 此刻的營運日沒有產出時，才退回範圍涵蓋此刻、最晚開始的那一張，再退回最近一張還沒結束的。
    const now = this.clock.now();
    const today = this.clock.operatingDay();
    const [row] = await this.dataSource.query(
      `SELECT * FROM vehicle_run_schedules
       WHERE window_end > $1
       ORDER BY (operating_day = $2 AND window_start <= $1) DESC,
                (window_start <= $1) DESC,
                CASE WHEN window_start <= $1 THEN window_start END DESC,
                window_start ASC,
                generated_at DESC
       LIMIT 1`,
      [now, today],
    );
    if (row) {
      const [latest] = await this.dataSource.query(
        `SELECT * FROM vehicle_run_schedules WHERE operating_day = $1 ORDER BY generated_at DESC LIMIT 1`,
        [row.operating_day],
      );
      return latest ?? row;
    }
    const [last] = await this.dataSource.query('SELECT * FROM vehicle_run_schedules ORDER BY generated_at DESC LIMIT 1');
    return last ?? null;
  }

  async versions(): Promise<Array<{ id: string; operating_day: string; trigger: string; generated_at: number; generated_by: string | null; cards: number }>> {
    const rows: Array<{ id: string; operating_day: string; trigger: string; generated_at: string; generated_by: string | null; cards: string }> =
      await this.dataSource.query(
        `SELECT id, operating_day, trigger, generated_at, generated_by, jsonb_array_length(cards) AS cards
         FROM vehicle_run_schedules ORDER BY generated_at DESC LIMIT 60`,
      );
    return rows.map((row) => ({ ...row, generated_at: Number(row.generated_at), cards: Number(row.cards) }));
  }

  /**
   * 畫面：產出那一版的卡，對上現行計畫與現場訂單。卡的時刻以現行計畫為準（計畫改了就顯示新的），
   * 產出時的時刻放在 published；拿掉的卡留著、標成取消。
   */
  async view(id?: string) {
    const { settings } = await this.settings();
    const row = await this.schedule(id);
    const now = this.clock.now();
    const fleet = await this.engine.activeFleet();
    if (!row) {
      return { schedule: null, settings, now, next_generate_at: this.nextGenerateAt(settings, now), vehicles: fleet, cards: [] };
    }
    const window = { start: Number(row.window_start), end: Number(row.window_end) };
    const live = window.end > now;
    const current = live ? await this.buildCards(window) : row.cards;
    const merged = await this.merge(row.cards, current, window, now, live);
    const vehicles = [...new Set([...fleet, ...merged.map((card) => card.vehicle)])].sort((a, b) => a.localeCompare(b));
    const latest = await this.latestFor(row.operating_day);
    return {
      schedule: {
        id: row.id,
        operating_day: row.operating_day,
        window_start: window.start,
        window_end: window.end,
        trigger: row.trigger,
        settings: row.settings,
        generated_at: Number(row.generated_at),
        generated_by: row.generated_by,
        live,
        is_latest: latest?.id === row.id,
      },
      settings,
      now,
      next_generate_at: this.nextGenerateAt(settings, now),
      vehicles,
      cards: merged,
      counts: {
        cards: merged.length,
        rotation: merged.filter((card) => card.kind === 'rotation').length,
        changed: merged.filter((card) => card.flags.some((flag) => !DEVIATIONS.has(flag))).length,
        deviations: merged.filter((card) => card.flags.some((flag) => DEVIATIONS.has(flag))).length,
      },
    };
  }

  private nextGenerateAt(settings: RunScheduleSettings, now: number): number {
    const today = operatingDayOf(now);
    const at = generateTimeOn(today, settings);
    return now < at ? at : generateTimeOn(nextDay(today), settings);
  }

  private async merge(published: readonly RunCard[], current: readonly RunCard[], window: { start: number; end: number }, now: number, live: boolean) {
    const before = new Map(published.map((card) => [card.id, card]));
    const after = new Map(current.map((card) => [card.id, card]));
    const ids = [...new Set([...before.keys(), ...after.keys()])];
    const vehicles = [...new Set([...published, ...current].map((card) => card.vehicle))];
    const orders = await this.ordersFor(ids, vehicles, window);
    const byId = new Map<string, LiveOrder>();
    for (const order of orders) {
      // 同一個編號有好幾張時取最新的（輸出依建立時間排序）
      if (order.planOrderId) byId.set(order.planOrderId, order);
      byId.set(order.orderId, order);
    }
    const cards = ids.map((id) => {
      const publishedCard = before.get(id);
      const currentCard = after.get(id);
      const card = (currentCard ?? publishedCard)!;
      const order = byId.get(id);
      const flags: CardFlag[] = [...planChanges(publishedCard, currentCard)];
      if (live && currentCard) flags.push(...deviations(currentCard, order, now));
      return {
        ...card,
        published: publishedCard ? { start: publishedCard.start, end: publishedCard.end, vehicle: publishedCard.vehicle } : null,
        state: cardState(order),
        actual: order
          ? { order_id: order.orderId, vehicle: order.vehicle, started_at: order.startedAt, ended_at: order.endedAt, status: order.status }
          : null,
        flags,
        flag_labels: flags.map((flag) => FLAG_LABELS[flag]),
      };
    });
    // 範圍內派給這些車、但不在班表上的單（人工派單、補發的單）
    const known = new Set(ids);
    for (const order of orders) {
      if (known.has(order.orderId) || (order.planOrderId && known.has(order.planOrderId))) continue;
      if (order.plannedStart == null || order.plannedEnd == null) continue;
      if (order.cancelRequested) continue;
      known.add(order.orderId);
      cards.push({
        id: order.orderId,
        vehicle: order.vehicle,
        kind: 'movement',
        lane: 'dispatch',
        baseKind: 'movement',
        tripCode: order.tripCode ?? order.orderId,
        label: order.tripCode ?? order.orderId,
        badge: null,
        from: null,
        to: null,
        start: order.plannedStart,
        end: order.plannedEnd,
        planDay: operatingDayOf(order.plannedStart),
        rotationRole: null,
        published: null,
        state: cardState(order),
        actual: { order_id: order.orderId, vehicle: order.vehicle, started_at: order.startedAt, ended_at: order.endedAt, status: order.status },
        flags: ['unplanned'],
        flag_labels: [FLAG_LABELS.unplanned],
      });
    }
    return cards.sort((a, b) => a.vehicle.localeCompare(b.vehicle) || a.start - b.start);
  }

  private async ordersFor(ids: readonly string[], vehicles: readonly string[], window: { start: number; end: number }): Promise<LiveOrder[]> {
    if (ids.length === 0 && vehicles.length === 0) return [];
    const rows: OrderRow[] = await this.dataSource.query(
      `SELECT order_id, payload->>'plan_order_id' AS plan_order_id, vehicle_code, status, planned_start, planned_end,
              payload->>'op_started_at' AS started, payload->>'op_completed_at' AS ended,
              payload->>'cancel_requested_at' AS cancel_at, payload->>'closed_reason' AS closed_reason,
              payload->>'cancel_source' AS cancel_source, trip_code
       FROM operation_orders
       WHERE order_id = ANY($1) OR payload->>'plan_order_id' = ANY($1)
          OR (vehicle_code = ANY($2) AND planned_start < $4 AND planned_end > $3)
       ORDER BY created_at ASC`,
      [ids, vehicles, window.start, window.end],
    );
    return rows.map((row) => ({
      orderId: row.order_id,
      planOrderId: row.plan_order_id,
      vehicle: row.vehicle_code,
      status: row.status,
      plannedStart: num(row.planned_start),
      plannedEnd: num(row.planned_end),
      startedAt: num(row.started),
      endedAt: num(row.ended),
      cancelRequested: row.cancel_at != null,
      closedReason: row.closed_reason,
      cancelSource: row.cancel_source,
      tripCode: row.trip_code,
    }));
  }

  /** 此刻在用的班表：新的計畫變更、現場偏差各記一次（同一張卡同一種只記一次） */
  private async recordChanges(): Promise<void> {
    const row = await this.schedule();
    if (!row) return;
    const now = this.clock.now();
    const window = { start: Number(row.window_start), end: Number(row.window_end) };
    if (window.end <= now) return;
    const current = await this.buildCards(window);
    const cards = await this.merge(row.cards, current, window, now, true);
    const generatedAt = Number(row.generated_at);
    const entries: LogInput[] = [];
    for (const card of cards) {
      for (const flag of card.flags) {
        const deviation = DEVIATIONS.has(flag);
        // 偏差只看已經開始（或該開始）的卡；產出時就已經過時未開始的只在畫面上標，不記也不通知。計畫變更隨時都記
        if (deviation && card.start > now) continue;
        if (flag === 'not_started' && card.start + DEVIATION_MS < generatedAt) continue;
        entries.push({
          scheduleId: row.id,
          operatingDay: row.operating_day,
          kind: deviation ? 'deviation' : 'plan_change',
          title: `${card.vehicle} ${card.tripCode}：${FLAG_LABELS[flag]}`,
          detail: {
            card_id: card.id,
            flag,
            vehicle: card.vehicle,
            trip_code: card.tripCode,
            start: card.start,
            end: card.end,
            published: card.published,
            actual: card.actual,
            rotation_role: card.rotationRole,
          },
          dedupeKey: `${row.id}|${card.id}|${flag}`,
          notify: deviation,
          at: now,
        });
      }
    }
    await this.logMany(row.id, entries);
  }

  /**
   * 每分鐘的檢查都會再看到同樣的變更與偏差：只寫還沒寫過的，而且一次多筆。
   * 以前每張卡各打一次 INSERT（靠 ON CONFLICT 去重），異狀上千張時每分鐘上千次寫入，
   * 2026-12-07 換車測試時把資料庫塞住，訂單 API 逾時、模擬器錯過發車。
   */
  private async logMany(scheduleId: string, entries: LogInput[]): Promise<void> {
    if (this.loggedKeys?.scheduleId !== scheduleId) {
      const rows: Array<{ dedupe_key: string }> = await this.dataSource.query(
        'SELECT dedupe_key FROM vehicle_run_schedule_log WHERE schedule_id = $1 AND dedupe_key IS NOT NULL',
        [scheduleId],
      );
      this.loggedKeys = { scheduleId, keys: new Set(rows.map((item) => item.dedupe_key)) };
    }
    const { keys } = this.loggedKeys;
    const fresh: LogInput[] = [];
    for (const entry of entries) {
      if (entry.dedupeKey && keys.has(entry.dedupeKey)) continue;
      if (entry.dedupeKey) keys.add(entry.dedupeKey);
      fresh.push(entry);
    }
    for (let index = 0; index < fresh.length; index += LOG_BATCH) {
      const batch = fresh.slice(index, index + LOG_BATCH);
      const params: unknown[] = [];
      const values = batch.map((entry) => {
        const base = params.length;
        params.push(...this.logParams(entry));
        return `(${Array.from({ length: LOG_COLUMNS }, (_, column) => `$${base + column + 1}${column === 5 ? '::jsonb' : ''}`).join(', ')})`;
      });
      await this.dataSource.query(
        `INSERT INTO vehicle_run_schedule_log (schedule_id, operating_day, kind, at, title, detail, dedupe_key, notify, actor)
         VALUES ${values.join(', ')}
         ON CONFLICT (dedupe_key) DO NOTHING`,
        params,
      );
    }
  }

  async logs(limit = 200, kind?: string) {
    const take = Math.min(Math.max(Number(limit) || 200, 1), 1000);
    const rows: Array<Record<string, unknown>> = await this.dataSource.query(
      `SELECT id, schedule_id, operating_day, kind, at, title, detail, notify, notified_at, actor
       FROM vehicle_run_schedule_log
       WHERE ($2::text IS NULL OR kind = $2)
       ORDER BY at DESC, id DESC LIMIT $1`,
      [take, kind || null],
    );
    return rows.map((row) => ({ ...row, id: Number(row.id), at: Number(row.at), notified_at: num(row.notified_at as string | null) }));
  }

  private async log(entry: LogInput): Promise<void> {
    await this.dataSource.query(
      `INSERT INTO vehicle_run_schedule_log (schedule_id, operating_day, kind, at, title, detail, dedupe_key, notify, actor)
       VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7, $8, $9)
       ON CONFLICT (dedupe_key) DO NOTHING`,
      this.logParams(entry),
    );
  }

  private logParams(entry: LogInput): unknown[] {
    return [
      entry.scheduleId ?? null,
      entry.operatingDay ?? null,
      entry.kind,
      entry.at ?? this.clock.now(),
      entry.title,
      JSON.stringify(entry.detail),
      entry.dedupeKey ?? null,
      entry.notify ?? false,
      entry.actor ?? null,
    ];
  }

  /** 一天清一次過期的班表與紀錄 */
  private async cleanup(): Promise<void> {
    const today = this.clock.operatingDay();
    if (this.lastCleanupDay === today) return;
    this.lastCleanupDay = today;
    const before = this.clock.now() - KEEP_DAYS * DAY_MS;
    await this.dataSource.query('DELETE FROM vehicle_run_schedules WHERE generated_at < $1', [before]);
    await this.dataSource.query('DELETE FROM vehicle_run_schedule_log WHERE at < $1', [before]);
  }
}

function describeRange(settings: RunScheduleSettings): string {
  const start = settings.beforeHours >= 0 ? `當日前 ${settings.beforeHours} 小時` : `當日 ${-settings.beforeHours} 小時`;
  const end = settings.afterHours >= 0 ? `隔日 ${settings.afterHours} 小時` : `隔日前 ${-settings.afterHours} 小時`;
  return `從${start}到${end}`;
}
