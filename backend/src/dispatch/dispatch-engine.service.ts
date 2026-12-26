import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
  Optional,
} from '@nestjs/common';
import { DISPATCH_EXECUTOR_LOCK } from '../common/dispatch-executor-lock';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { Vehicle } from '../database/entities/vehicle.entity';
import { DatasourceInvalidationService, DS_TAGS } from '../events/datasource-invalidation.service';
import { OperationOrder } from '../database/entities/operation-order.entity';
import { OperationShiftService } from '../operation-shift/operation-shift.service';
import { resolveMapIdFromShiftBody } from '../operation-shift/timetable/station-alias';
import { OrderService } from '../order/order.service';
import { dispatchConfig } from './dispatch.config';
import {
  dispatchDecision,
  dropDuplicateOrderIds,
  fillMissingEndpoints,
  localMidnight,
  planDispatches,
  planYardMoves,
  planStationHolds,
  planYardTasks,
  vehicleForRow,
  type PlannedDispatch,
} from './dispatch.plan';
import { extractYardMoves } from './dispatch.yard-moves';
import { extractStationHolds, extractYardTasks } from './dispatch.yard-tasks';
import { buildChargingLookup } from './dispatch.charging';
import { MaintenanceTaskService } from '../maintenance-task/maintenance-task.service';
import { dispatchOrderFields } from './dispatch-order-kind';
import { planDigestOf, planVersionOf } from './dispatch.simulation-plan';
import { DailyPlanStore } from './daily-plan.store';
import {
  buildAdoption,
  DAILY_PLAN_PAYLOAD_KEYS,
  describeSwitch,
  type DailyPlanAdoption,
  type DailyPlanAdoptionVia,
} from './daily-plan';
import {
  operatingDayOf,
  operatingDayReference,
  operatingDayStart,
} from '../operating-day/operating-day';
import { ScheduledOrderService } from '../order/scheduled-order.service';
import { RotationOverlayStore } from './rotation-overlay.store';
import { ControlPointNodesService } from './control-point-nodes.service';
import type { ControlPointNode } from '@syncdrive/schedule-engine-core';
import { applyRotationOverlay, assignByHandover, fleetAfterRotations } from '@syncdrive/dispatch-rotation-core';

type ShiftSource = Awaited<ReturnType<OperationShiftService['getShiftTrips']>>;

/**
 * 即時調度引擎。
 *
 * 職責只有一件：<strong>把部署中的班表，按時刻變成一張張營運訂單。</strong>
 * 訂單發出去之後的事（車輛怎麼開、怎麼回報）由〈營運任務狀態協議〉那一條鏈負責，
 * 這裡不介入。
 *
 * <pre>
 *   部署中的班表
 *      │ 展開成今日班次（與對外 timetable API 同一支展開函式）
 *      ▼
 *   今日待下訂單清單  ──每 tick 檢查一次──▶  發車前 leadSeconds 內？
 *                                              │是
 *                                              ▼
 *                                    OrderService.createOrder()
 *                                              │
 *                                              ▼
 *                          MQTT v1/vtms/{車}/operation/assign
 * </pre>
 *
 * <h3>為什麼是輪詢而不是排程器</h3>
 * 用 setTimeout 對每一班精準排程看起來更漂亮，但班表會被重新部署、程序會重啟、
 * 系統時間會被校正——每一種都要把既有的 timer 全部作廢重建。改成每幾秒問一次
 * 「現在該發哪些」，這些情況全部自動正確：狀態只有一份（班表本身），沒有需要
 * 同步的影子狀態。
 *
 * <h3>重複發送的防線有兩層</h3>
 * 記憶體裡的 issued 集合擋掉同一支程序內的重複；資料庫查詢擋掉重啟後的重複。
 * 只靠記憶體的話，重啟會把整個補發窗口內的訂單再發一次——車端會收到重複的
 * assign。所以每個 tick 都會對候選訂單查一次庫。
 */
@Injectable()
export class DispatchEngineService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(DispatchEngineService.name);

  private timer: NodeJS.Timeout | null = null;

  /** 本次程序已發過的 order_id。跨日時清掉，避免無限成長。 */
  private issued = new Set<string>();

  /** issued 集合對應的日期（當地零點）。換日就重置。 */
  private issuedDay = 0;

  /** 前一營運日延續到今天凌晨的卡（見 previousDayTail）；同一份採用紀錄一分鐘內不重算 */
  private tailCache: {
    key: string;
    builtAt: number;
    value: Awaited<ReturnType<DispatchEngineService['buildPreviousDayTail']>>;
  } | null = null;

  private static readonly ENABLED_SETTING = 'dispatch.execution.enabled';
  private static readonly EXECUTOR_LOCK = DISPATCH_EXECUTOR_LOCK;

  private lastTickAt: number | null = null;

  private lastError: string | null = null;

  private readonly recentlyIssued: Array<{
    orderId: string;
    vehicleCode: string;
    tripCode: string;
    departAt: number;
    issuedAt: number;
    lateSeconds: number;
  }> = [];

  constructor(
    private readonly operationShiftService: OperationShiftService,
    private readonly orderService: OrderService,
    private readonly maintenanceTaskService: MaintenanceTaskService,
    @InjectRepository(Vehicle)
    private readonly vehicleRepository: Repository<Vehicle>,
    @InjectRepository(OperationOrder)
    private readonly orderRepository: Repository<OperationOrder>,
    private readonly dailyPlans: DailyPlanStore,
    private readonly scheduledOrders: ScheduledOrderService,
    private readonly rotationOverlays: RotationOverlayStore,
    private readonly controlPoints: ControlPointNodesService,
    @Optional() private readonly invalidation?: DatasourceInvalidationService,
  ) {}

  /**
   * 計時器<strong>一律建立</strong>，停用與否由每次 tick 自己判斷。
   *
   * 停用時直接不建計時器看起來更省，但那會讓 <code>POST /dispatch/enable</code>
   * 變成一個沒有作用的按鈕：回應說已啟用、卻永遠不會有人去 tick。要開就得重啟
   * 後端——那正是這支端點想避免的事。
   *
   * 停用時每次 tick 在第一個判斷就返回，成本是每 5 秒一次的函式呼叫。
   */
  onModuleInit(): void {
    const interval = Math.max(1, dispatchConfig.tickSeconds) * 1000;
    this.timer = setInterval(() => {
      void this.tick();
    }, interval);
    // 讓 timer 不要擋住程序結束（測試與優雅關閉）
    this.timer.unref?.();
    this.logger.log(
      `即時調度計時器啟動：每 ${dispatchConfig.tickSeconds} 秒檢查一次；` +
        '是否下單以資料庫中的持久開關為準',
    );
  }

  onModuleDestroy(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  /** 線上開關。停用時保留既有訂單，只是不再發新的。 */
  async setEnabled(enabled: boolean): Promise<void> {
    await this.orderRepository.manager.query(
      `
      INSERT INTO system_settings
        (setting_key, setting_value, value_type, description, updated_by, created_at, updated_at)
      VALUES ($1, $2::jsonb, 'boolean', '調度下單持久開關；完整重置後保持停用', 'dispatch', $3, $3)
      ON CONFLICT (setting_key) DO UPDATE SET
        setting_value = EXCLUDED.setting_value,
        updated_by = EXCLUDED.updated_by,
        updated_at = EXCLUDED.updated_at
    `,
      [
        DispatchEngineService.ENABLED_SETTING,
        JSON.stringify(enabled),
        Date.now(),
      ],
    );
    this.invalidation?.emit([DS_TAGS.OPERATION_STATUS], 'dispatch_enabled');
    this.logger.log(`即時調度引擎${enabled ? '啟用' : '停用'}（已保存）`);
  }

  private async isEnabled(): Promise<boolean> {
    const rows = await this.orderRepository.manager.query(
      'SELECT setting_value FROM system_settings WHERE setting_key = $1',
      [DispatchEngineService.ENABLED_SETTING],
    );
    if (rows.length) return rows[0].setting_value === true;
    await this.setEnabled(dispatchConfig.enabled);
    return dispatchConfig.enabled;
  }

  /**
   * 目前的車隊，依代號排序。
   *
   * 排序是「第 N 列 → 第 N 台」這個對應的前提，所以不能省：資料庫回傳順序沒有
   * 保證，不排的話重啟後同一列可能換一台車。
   */
  /**
   * 某營運日採用的班表內容與車隊：時間線第 N 列由車隊第 N 台擔任（跟下單同一套，見 vehicleForRow）。
   * 營運分佈用它看「此刻在計畫上做什麼」（例如月台上等下一班，那種等待不會產生訂單）。
   * `at` 是要看的時刻：生效日換手完成之前還是原本的順序（見 fleetAfterRotations）。
   */
  async dailyPlanTimeline(
    day: string,
    at?: number,
  ): Promise<{
    shiftId: string;
    body: Record<string, unknown>;
    fleet: string[];
  } | null> {
    const adoption = await this.ensureDailyPlan(day);
    if (!adoption) return null;
    const source = await this.operationShiftService.getShiftTrips(
      adoption.shift_id,
    );
    return {
      shiftId: source.shiftId,
      body: source.body,
      fleet: fleetAfterRotations(
        await this.loadFleet(),
        await this.rotationOverlays.overlaysUntil(day),
        day,
        at,
      ),
    };
  }

  private async loadFleet(): Promise<string[]> {
    const vehicles = await this.vehicleRepository.find({
      where: { isActive: true, serviceEnabled: true },
    });
    return vehicles
      .map((vehicle) => vehicle.vehicleCode)
      .filter(Boolean)
      .sort((a, b) => a.localeCompare(b));
  }

  /**
   * 今日全部待下訂單（不管有沒有下過）。
   *
   * 來源是<strong>該營運日採用的每日計畫</strong>（daily-plan.ts）：正式部署、模擬器部署都會建立
   * 採用紀錄；沒有紀錄時採用部署中的班表並記下來。這樣調度發的單與班次中心統計的永遠是同一份。
   */
  async planToday(reference = Date.now()): Promise<{
    shiftId: string;
    shiftName: string;
    planned: PlannedDispatch[];
    skipped: Array<{ tripCode: string; reason: string }>;
    operatingDay: string;
    planDigest: string;
    /** 不含輪替的計畫版本（訂單 payload.plan_version） */
    planVersion: string;
    /** 採用紀錄的版本；跟 planDigest 不同代表班表在採用後被改過或輪替生效 */
    adoptedDigest: string;
    /** 班表引用的地圖（站點 ID 屬於這張圖）；舊班表沒記就是 null */
    mapId: string | null;
  } | null> {
    const day = operatingDayOf(localMidnight(reference));
    const resolved = await this.resolveDailySource(day, { allowAuto: true });
    if (!resolved) return null;
    const source = await resolved.load();
    const plan = await this.buildPlan(source, reference);
    const planDigest = planDigestOf(plan.planned);
    let adoption = resolved.adoption;
    if (resolved.adoptVia) {
      adoption = await this.saveAdoption(
        day,
        source,
        plan,
        planDigest,
        resolved.adoption,
        resolved.adoptVia,
      );
    } else {
      adoption = await this.attachPlanVersion(adoption, plan);
    }
    return {
      ...plan,
      operatingDay: day,
      planDigest,
      adoptedDigest: adoption!.plan_digest,
      mapId: resolveMapIdFromShiftBody(source.body),
    };
  }

  /**
   * 某營運日採用的每日計畫；需要時（今天還沒有紀錄、或之後有新的正式部署）先建立。
   * 只有當天會自動採用部署中的班表——過去的日子沒有紀錄就是沒有，不拿現在的班表回填。
   */
  async ensureDailyPlan(day: string): Promise<DailyPlanAdoption | null> {
    const allowAuto = day === operatingDayOf(Date.now());
    const resolved = await this.resolveDailySource(day, { allowAuto });
    if (!resolved) return null;
    if (!resolved.adoptVia) return resolved.adoption;
    const reference = operatingDayReference(day) ?? Date.now();
    const source = await resolved.load();
    const plan = await this.buildPlan(source, reference);
    return this.saveAdoption(
      day,
      source,
      plan,
      planDigestOf(plan.planned),
      resolved.adoption,
      resolved.adoptVia,
    );
  }

  /**
   * 明確採用某份班表為某營運日的每日計畫（模擬器「部署並開始」、維運手動切換）。
   * expectedPlanDigest 有給就要一致：呼叫端載入後班表又被改過，就不能把另一個版本當成它載入的那份。
   */
  async adoptDailyPlan(args: {
    shiftId: string;
    day: string;
    via: DailyPlanAdoptionVia;
    by?: string | null;
    expectedPlanDigest?: string | null;
    loadDigest?: string | null;
  }): Promise<{
    previous: DailyPlanAdoption | null;
    adoption: DailyPlanAdoption;
  }> {
    const reference = operatingDayReference(args.day);
    if (reference == null) throw new Error(`營運日格式不對：${args.day}`);
    const source = await this.operationShiftService.getShiftTrips(args.shiftId);
    const plan = await this.buildPlan(source, reference);
    const planDigest = planDigestOf(plan.planned);
    if (args.expectedPlanDigest && args.expectedPlanDigest !== planDigest) {
      throw new DailyPlanVersionMismatch(args.expectedPlanDigest, planDigest);
    }
    const previous = await this.dailyPlans.get(args.day);
    const adoption = await this.saveAdoption(
      args.day,
      source,
      plan,
      planDigest,
      previous,
      args.via,
      args.by ?? null,
      args.loadDigest ?? null,
    );
    return { previous, adoption };
  }

  private async saveAdoption(
    day: string,
    source: Pick<ShiftSource, 'shiftId' | 'shiftName' | 'trips' | 'body'> & {
      row?: ShiftSource['row'];
    },
    plan: {
      planned: PlannedDispatch[];
      planVersion: string;
      skipped: Array<{ tripCode: string; reason: string }>;
    },
    planDigest: string,
    previous: DailyPlanAdoption | null,
    via: DailyPlanAdoptionVia,
    by: string | null = null,
    loadDigest: string | null = null,
  ): Promise<DailyPlanAdoption> {
    const version =
      typeof source.body.version === 'string' && source.body.version.trim()
        ? source.body.version.trim()
        : null;
    const updatedAt = source.row ? Number(source.row.updatedAt) : NaN;
    const adoption = buildAdoption({
      operatingDay: day,
      shift: {
        id: source.shiftId,
        name: source.shiftName,
        version,
        updatedAt: Number.isFinite(updatedAt) ? updatedAt : null,
      },
      planDigest,
      planVersion: plan.planVersion,
      loadDigest,
      planned: plan.planned,
      scheduleTrips: source.trips.map((trip) => {
        const dayStart = operatingDayStart(day);
        return {
          trip_code: trip.trip_code,
          task_type: trip.task_type,
          start:
            dayStart == null ? null : dayStart + trip.card_start_second * 1000,
          end: dayStart == null ? null : dayStart + trip.card_end_second * 1000,
        };
      }),
      skipped: plan.skipped.length,
      via,
      by,
      now: Date.now(),
      previous,
    });
    await this.dailyPlans.save(adoption);
    if (!previous || describeSwitch(previous, adoption).changed) {
      this.logger.log(
        `${day} 每日計畫採用「${adoption.shift_name}」（${adoption.passenger_trips.length} 班載客，${via}）`,
      );
    }
    return adoption;
  }

  /**
   * 舊採用紀錄沒有計畫版本：用同一份班表展開的計畫補上，其餘欄位（摘要、採用時間、歷史）不動。
   * 補上之後輪替生效後發的訂單（帶 plan_version）才算進這份計畫。
   */
  private async attachPlanVersion(
    adoption: DailyPlanAdoption | null,
    plan: { shiftId: string; planVersion: string },
  ): Promise<DailyPlanAdoption | null> {
    if (!adoption || adoption.plan_version || adoption.shift_id !== plan.shiftId) return adoption;
    const upgraded = { ...adoption, plan_version: plan.planVersion };
    await this.dailyPlans.save(upgraded);
    this.logger.log(`${adoption.operating_day} 每日計畫補上計畫版本 ${plan.planVersion}（不含輪替）`);
    return upgraded;
  }

  /**
   * 該營運日要用哪份班表。
   *
   * 正式部署（usage_status＝in_use）晚於採用紀錄，或還沒有紀錄時，改採部署中的那份——部署本身就是
   * 明確的動作。其餘照採用紀錄（例如模擬器部署的班表），不因為部署中是另一份就被換掉。
   */
  private async resolveDailySource(
    day: string,
    options: { allowAuto: boolean },
  ): Promise<{
    adoption: DailyPlanAdoption | null;
    adoptVia: DailyPlanAdoptionVia | null;
    load: () => Promise<
      ShiftSource | (Omit<ShiftSource, 'row'> & { row?: undefined })
    >;
  } | null> {
    const adoption = await this.dailyPlans.get(day);
    const deployed = options.allowAuto
      ? await this.operationShiftService.getDeployedShift()
      : null;
    const deployedAt =
      Number(
        (deployed?.body.deployment as { deployedAt?: unknown } | undefined)
          ?.deployedAt,
      ) || 0;
    const loadDeployed = async () => {
      const trips = await this.operationShiftService.getDeployedTrips();
      if (!trips) throw new Error('部署中的班表已不存在');
      return trips;
    };
    if (
      deployed &&
      (!adoption ||
        (adoption.shift_id !== deployed.shiftId &&
          deployedAt > adoption.adopted_at))
    ) {
      return {
        adoption,
        adoptVia: adoption ? 'deploy' : 'auto_deployed',
        load: loadDeployed,
      };
    }
    if (!adoption) return null;
    const load =
      deployed && adoption.shift_id === deployed.shiftId
        ? loadDeployed
        : () => this.operationShiftService.getShiftTrips(adoption.shift_id);
    return {
      adoption,
      // 舊快照只有載客明細；第一次讀取時用同一份班表原地補齊，不改版本或採用歷史。
      adoptVia:
        adoption.task_snapshot_version === 2 ? null : adoption.adopted_via,
      load,
    };
  }

  /**
   * <strong>指定</strong>班表的今日完整計畫（模擬器依班表 ID 載入用）。
   *
   * 跟 {@link planToday} 走同一支 {@link buildPlan}：同樣的班次展開、空車移動、整備任務、
   * 車輛指派與補齊端點，只是來源換成呼叫端指定的那一份——不看它是不是部署中。
   * 找不到班表就丟 NotFound，不退回其他班表。純讀取，不下訂單、不改班表狀態。
   */
  async planForShift(shiftId: string, reference = Date.now()) {
    const source = await this.operationShiftService.getShiftTrips(shiftId);
    const plan = await this.buildPlan(source, reference);
    return {
      ...plan,
      row: source.row,
      body: source.body,
      tripsInSchedule: source.trips,
    };
  }

  /** 班表的發布阻擋原因（模擬前置檢查用，不丟例外） */
  shiftPublishBlockReason(body: Record<string, unknown>): string | null {
    return this.operationShiftService.publishBlockReason(body);
  }

  /**
   * 某營運日的計畫，不含當天輪替的調車與取消，車輛指派已含之前的輪替。
   * 輪替報告用它算換手點：還沒確認的換手不能影響計算的基準。
   */
  async planForRotation(day: string) {
    const reference = operatingDayReference(day);
    if (reference == null) throw new Error(`營運日格式不對：${day}`);
    const resolved = await this.resolveDailySource(day, { allowAuto: true });
    if (!resolved) return null;
    const source = await resolved.load();
    const plan = await this.buildPlan(source, reference, { rotationOverlay: false });
    return { ...plan, rows: shiftTimelineRows(source.body) };
  }

  /**
   * 某營運日真的會下的單（含輪替的取消、接替與對調），跟 tick 發單用同一套展開。
   * 純讀取：不建立採用紀錄。車輛運行班表用它看前後幾天；過去的日子要給 allowAuto=false，
   * 沒有採用紀錄就是沒有（跟 previousDayTail 一樣，不拿現在的班表回填）。
   */
  async planForDay(
    day: string,
    options: { allowAuto?: boolean } = {},
  ): Promise<{ shiftId: string; shiftName: string; planned: PlannedDispatch[] } | null> {
    const reference = operatingDayReference(day);
    if (reference == null) throw new Error(`營運日格式不對：${day}`);
    const resolved = await this.resolveDailySource(day, { allowAuto: options.allowAuto ?? true });
    if (!resolved) return null;
    const source = await resolved.load();
    const plan = await this.buildPlan(source, reference);
    return { shiftId: plan.shiftId, shiftName: plan.shiftName, planned: plan.planned };
  }

  /** 營運中的車（車號排序）：時間線第 N 列由第 N 台擔任之前的原始順序 */
  async activeFleet(): Promise<string[]> {
    return this.loadFleet();
  }

  /**
   * 輪替監看直接下的單：重發的調車、中止時補發被換車的任務、接替車開回格位。
   * 這些單依現場狀況產生，不在每日計畫裡，訂單欄位跟計畫裡的單一樣。
   */
  async issueRotationOrder(item: PlannedDispatch, day: string): Promise<void> {
    const reference = operatingDayReference(day);
    if (reference == null) throw new Error(`營運日格式不對：${day}`);
    const resolved = await this.resolveDailySource(day, { allowAuto: true });
    if (!resolved) throw new Error(`${day} 沒有可用的班表`);
    const source = await resolved.load();
    const plan = await this.buildPlan(source, reference, { rotationOverlay: false });
    const existing = await this.orderRepository.findOne({ where: { id: item.orderId }, select: { id: true } });
    if (existing) return;
    const mapId = resolveMapIdFromShiftBody(source.body);
    // 控制點的先後要看換過車之後的計畫；這張調車單改過時刻，用改過的
    const adopted = await this.buildPlan(source, reference);
    const others = adopted.planned.filter((other) => other.orderId !== item.orderId);
    const nodes = await this.controlPoints.nodesFor([item], [...others, item], mapId);
    await this.issueOrder(
      item,
      {
        shiftId: plan.shiftId,
        shiftName: plan.shiftName,
        operatingDay: day,
        planDigest: planDigestOf(plan.planned),
        planVersion: plan.planVersion,
        mapId,
      },
      nodes.get(item.orderId),
    );
    this.issued.add(item.orderId);
  }

  /** 班表內容 → 今日待下訂單。planToday 與 planForShift 共用，演算法只有這一份。 */
  private async buildPlan(
    deployed: {
      shiftId: string;
      shiftName: string;
      trips: Awaited<
        ReturnType<OperationShiftService['getShiftTrips']>
      >['trips'];
      body: Record<string, unknown>;
    },
    reference: number,
    options: { rotationOverlay?: boolean } = {},
  ): Promise<{
    shiftId: string;
    shiftName: string;
    planned: PlannedDispatch[];
    /** 不含輪替的計畫版本：用套用調車與取消之前、不看車號的計畫算 */
    planVersion: string;
    skipped: Array<{ tripCode: string; reason: string }>;
  }> {
    const day = operatingDayOf(localMidnight(reference));
    const overlays = await this.rotationOverlays.overlaysUntil(day);
    const baseFleet = await this.loadFleet();
    // 先用換手完成後的順序展開，最後再把換手完成前開始的任務改回原本的車（見 assignByHandover）
    const fleet = fleetAfterRotations(baseFleet, overlays, day);
    const taskTypes = dispatchConfig.taskTypes;

    // 空車移動要走 extractYardMoves，不能讓它再從班次展開結果進來一次。
    //
    // 展開結果裡也有 taskType='dispatch' 的卡，但那份<strong>沒有站序</strong>——
    // 空車移動的起訖點是場區設施，不在 stationDwells 裡。兩邊都收的話同一趟會被
    // 排兩次：一份有起訖點、一份兩端都空，後者還會去搶相鄰卡的補齊來源。
    const includeMoves = taskTypes.includes('dispatch');
    const trips = planDispatches({
      trips: deployed.trips,
      fleet,
      taskTypes: taskTypes.filter((type) => type !== 'dispatch'),
      reference,
    });

    const rawMoves = includeMoves
      ? extractYardMoves(deployed.body)
      : { moves: [], skipped: [] };
    const moves = planYardMoves({ moves: rawMoves.moves, fleet, reference });

    // 整備班次同樣要下訂單：整備格位的佔用、車輛卡片的徽章、班次運行紀錄的
    // 整備分頁，全部是從 line_kind='MAINTENANCE' 的訂單長出來的。
    const includeTasks = taskTypes.includes('maintenance');
    const rawTasks = includeTasks
      ? extractYardTasks(deployed.body)
      : { tasks: [], skipped: [] };
    const yardTasks = planYardTasks({
      tasks: rawTasks.tasks,
      fleet,
      reference,
      chargingFor: rawTasks.tasks.some((task) => task.taskType === 'charging')
        ? await this.chargingLookupFor(deployed.body)
        : undefined,
    });

    // 月台上的暫停、待命卡（車在月台等下一班）：跟整備一起開關，排班排出的每一張卡都要是訂單
    const rawHolds = includeTasks
      ? extractStationHolds(deployed.body)
      : { holds: [], skipped: [] };
    const stationHolds = planStationHolds({ holds: rawHolds.holds, fleet, reference });

    // 補齊只記了一端的移動卡，要在兩種來源合併之後做——缺的那一端通常在正線班次上
    const merged = fillMissingEndpoints(
      [...trips.planned, ...moves.planned, ...yardTasks.planned, ...stationHolds.planned].sort(
        (a, b) => a.departAt - b.departAt,
      ),
    );

    const skipped = [
      ...trips.skipped,
      ...moves.skipped,
      ...yardTasks.skipped,
      ...stationHolds.skipped,
      ...[...rawMoves.skipped, ...rawTasks.skipped, ...rawHolds.skipped].map((item) => ({
        tripCode: item.blockId,
        reason: item.reason,
      })),
    ];

    // 補完還缺一端的不發。半邊的任務對車輛沒有意義，發了只會讓它停在原地等。
    const planned: PlannedDispatch[] = [];
    for (const item of merged) {
      if (item.origin && item.destination) {
        planned.push(item);
        continue;
      }
      skipped.push({
        tripCode: item.tripCode,
        reason: `補不到${item.origin ? '終點' : '起點'}，不發訂單`,
      });
    }

    // 對調看換手完成的時刻，不看生效日 00:00：換手落在午夜之後，生效日開頭的任務還是原本的車做
    const assigned = assignByHandover(planned, baseFleet, overlays, day, vehicleForRow);
    const withRotation =
      options.rotationOverlay === false
        ? assigned
        : applyRotationOverlay(assigned, overlays, day);
    const unique = dropDuplicateOrderIds(withRotation);
    skipped.push(...unique.skipped);

    return {
      shiftId: deployed.shiftId,
      shiftName: deployed.shiftName,
      planned: unique.planned,
      planVersion: planVersionOf(assigned),
      skipped,
    };
  }

  /**
   * 前一營運日延續到今天凌晨的卡。
   *
   * 班表的一天是完全循環：日尾的卡會跨過午夜（計畫分鐘 ≥ 1440），接到隔天日首那一段。這些卡屬於
   * <strong>前一個營運日</strong>，但訂單是開車前才發——過了午夜 tick 只讀今天的計畫，前一天剩下的卡
   * 就再也沒有人發。2026-11-17～19 每天 PMS07 凌晨的兩趟正線、進 E3、在 E3 充電，PMS06 01:32 的
   * E1 → CHG → H3，全都沒有訂單；只有 00:00 整點的卡因為午夜前就進了發車窗口才發出去。
   *
   * 只收發車時刻在今天零點（再往前一個補發窗口）之後的卡；更早的卡前一天就已經在窗口裡發過。
   * 前一天沒有採用紀錄就沒有（不拿現在的班表回填過去的日子）。
   */
  async previousDayTail(now: number): Promise<{
    shiftId: string;
    shiftName: string;
    operatingDay: string;
    planDigest: string;
    planVersion: string;
    mapId: string | null;
    planned: PlannedDispatch[];
    /** 前一天整天的卡：剛過午夜時，零點前發車的車還在路上（控制點先後要看） */
    wholeDay: PlannedDispatch[];
  } | null> {
    const today = localMidnight(now);
    const day = operatingDayOf(today - 1);
    const adoption = await this.dailyPlans.get(day);
    if (!adoption) return null;
    const key = `${day}|${adoption.shift_id}|${adoption.plan_digest}|${adoption.adopted_at}`;
    const realNow = Date.now();
    if (this.tailCache?.key === key && realNow - this.tailCache.builtAt < 60_000) {
      return this.tailCache.value;
    }
    const value = await this.buildPreviousDayTail(day, today);
    this.tailCache = { key, builtAt: realNow, value };
    return value;
  }

  private async buildPreviousDayTail(day: string, today: number) {
    const reference = operatingDayReference(day);
    if (reference == null) return null;
    const resolved = await this.resolveDailySource(day, { allowAuto: false });
    if (!resolved) return null;
    const source = await resolved.load();
    const plan = await this.buildPlan(source, reference);
    await this.attachPlanVersion(resolved.adoption, plan);
    const from = today - dispatchConfig.catchUpSeconds * 1000;
    return {
      shiftId: plan.shiftId,
      shiftName: plan.shiftName,
      operatingDay: day,
      planDigest: planDigestOf(plan.planned),
      planVersion: plan.planVersion,
      mapId: resolveMapIdFromShiftBody(source.body),
      planned: plan.planned.filter((item) => item.departAt >= from),
      wholeDay: plan.planned,
    };
  }

  /**
   * 一次檢查。<code>dryRun</code> 時只回報「會發什麼」，不真的發。
   */
  async tick(options?: { dryRun?: boolean; now?: number }): Promise<{
    checked: number;
    issued: PlannedDispatch[];
    expired: PlannedDispatch[];
    skipped: Array<{ tripCode: string; reason: string }>;
  }> {
    const now = options?.now ?? Date.now();
    const dryRun = options?.dryRun ?? false;
    this.lastTickAt = now;

    const empty = { checked: 0, issued: [], expired: [], skipped: [] };
    if (!dryRun && !(await this.isEnabled())) return empty;

    // 同一資料庫即使啟動多個後端，也只有取得 advisory lock 的程序可下單。
    const lockRunner =
      this.orderRepository.manager.connection.createQueryRunner();
    if (!dryRun) {
      await lockRunner.connect();
      const locked = await lockRunner.query(
        'SELECT pg_try_advisory_lock($1) AS locked',
        [DispatchEngineService.EXECUTOR_LOCK],
      );
      if (!locked[0]?.locked) {
        await lockRunner.release();
        return empty;
      }
    }

    try {
      // 換日就把記憶體的已發清單重置——昨天的 order_id 今天不會再出現
      const today = localMidnight(now);
      if (today !== this.issuedDay) {
        this.issued = new Set();
        this.issuedDay = today;
      }

      // 人工排程與班表共用同一把資料庫鎖、同一個 tick 及同一個 OrderService；
      // 即使當天沒有部署班表，合法保存的人工排程仍會到期發布。
      const manual = dryRun
        ? { checked: 0, published: [] as string[] }
        : await this.scheduledOrders.publishDue(
            now,
            dispatchConfig.leadSeconds,
            dispatchConfig.catchUpSeconds,
          );

      let plan: Awaited<ReturnType<typeof this.planToday>>;
      try {
        plan = await this.planToday(now);
        this.lastError = null;
      } catch (error) {
        this.lastError = error instanceof Error ? error.message : String(error);
        this.logger.error(`即時調度引擎讀班表失敗：${this.lastError}`);
        return empty;
      }
      if (!plan) {
        this.lastError = '目前沒有部署中的班表';
        return { ...empty, checked: manual.checked };
      }

      const due: PlannedDispatch[] = [];
      const expired: PlannedDispatch[] = [];
      // 換手可能落在午夜之後：那時今天的計畫已換成下一營運日，前一天的調車要另外帶上
      const previousDay = operatingDayOf(localMidnight(now - 86_400_000));
      const lateShunts = (await this.rotationOverlays.overlaysUntil(previousDay))
        .filter((overlay) => overlay.operatingDay === previousDay)
        .flatMap((overlay) => overlay.shunts);
      // 前一天班表延續到今天凌晨的卡：屬於前一個營運日，照前一天的計畫發
      let tail: Awaited<ReturnType<typeof this.previousDayTail>> = null;
      try {
        tail = await this.previousDayTail(now);
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        this.logger.error(`讀前一營運日延續到凌晨的卡失敗：${message}`);
      }
      const tailItems = new Set(tail?.planned ?? []);
      const seen = new Set<string>();
      for (const item of [...plan.planned, ...(tail?.planned ?? []), ...lateShunts]) {
        if (this.issued.has(item.orderId)) continue;
        if (seen.has(item.orderId)) continue;
        seen.add(item.orderId);
        const decision = dispatchDecision({
          departAt: item.departAt,
          now,
          leadSeconds: dispatchConfig.leadSeconds,
          catchUpSeconds: dispatchConfig.catchUpSeconds,
          windowEndAt: item.kind === 'maintenance' ? item.arriveAt : null,
        });
        if (decision === 'dispatch') due.push(item);
        else if (decision === 'expired') expired.push(item);
      }

      if (due.length === 0) {
        return {
          checked: plan.planned.length,
          issued: [],
          expired,
          skipped: plan.skipped,
        };
      }

      // 第二層防重：重啟後記憶體是空的，庫裡卻可能已經有這些訂單
      const existing = await this.orderRepository.find({
        where: { id: In(due.map((item) => item.orderId)) },
        select: { id: true },
      });
      const existingIds = new Set(existing.map((row) => row.id));

      const nodes = await this.controlPoints.nodesFor(
        due.filter((item) => !existingIds.has(item.orderId)),
        [
          ...new Map(
            [...(tail?.wholeDay ?? []), ...plan.planned, ...lateShunts].map((item) => [item.orderId, item]),
          ).values(),
        ],
        plan.mapId,
      );
      const issued: PlannedDispatch[] = [];
      for (const item of due) {
        if (existingIds.has(item.orderId)) {
          // 已經在庫裡＝上一次程序發過了。記進記憶體避免每個 tick 都再查一次。
          this.issued.add(item.orderId);
          continue;
        }
        if (dryRun) {
          issued.push(item);
          continue;
        }
        try {
          await this.issueOrder(item, tail && tailItems.has(item) ? tail : plan, nodes.get(item.orderId));
          this.issued.add(item.orderId);
          issued.push(item);
        } catch (error) {
          const message =
            error instanceof Error ? error.message : String(error);
          this.lastError = `下訂單 ${item.orderId} 失敗：${message}`;
          this.logger.error(this.lastError);
          // 不記進 issued——下個 tick 還在補發窗口內的話會再試一次
        }
      }

      return {
        checked: plan.planned.length,
        issued,
        expired,
        skipped: plan.skipped,
      };
    } finally {
      if (!dryRun) {
        await lockRunner.query('SELECT pg_advisory_unlock($1)', [
          DispatchEngineService.EXECUTOR_LOCK,
        ]);
        await lockRunner.release();
      }
    }
  }

  /** 班表綁定的整備任務 → 充電參數查詢表。取不到就讓每張充電單都帶著原因。 */
  private async chargingLookupFor(body: Record<string, unknown>) {
    const taskId =
      typeof body.maintenanceTaskId === 'string'
        ? body.maintenanceTaskId.trim()
        : '';
    if (!taskId) return buildChargingLookup(null);
    try {
      const task = await this.maintenanceTaskService.getTaskDetail(taskId);
      return buildChargingLookup({ id: task.task_id, body: task.body });
    } catch (err) {
      const reason = `找不到班表綁定的整備任務 ${taskId}：${(err as Error).message}`;
      this.logger.warn(reason);
      return buildChargingLookup(null, reason);
    }
  }

  /**
   * 真的下一張訂單。
   *
   * <code>payload</code> 是車端唯一能拿到 A/B 點的地方——
   * <code>GET /order/queryById</code> 回的就是這一整包。車輛是自駕，知道起訖點就
   * 自己會規劃路徑，所以我們給的是「去哪、幾點該到」，不是路徑。
   */
  private async issueOrder(
    item: PlannedDispatch,
    plan: {
      shiftId: string;
      shiftName: string;
      operatingDay: string;
      planDigest: string;
      planVersion: string;
      mapId?: string | null;
    },
    nodes?: ControlPointNode[],
  ): Promise<void> {
    const { shiftId, shiftName } = plan;
    const fields = dispatchOrderFields(item);
    await this.orderService.createOrder({
      order_id: item.orderId,
      vehicle_code: item.vehicleCode,
      trip_code: item.tripCode,
      // 業務分類與資料來源分開：載客、空車過渡、整備各自保留結構化用途。
      line_kind: fields.line_kind,
      maint_type_label: fields.maint_type_label,
      maint_type_bg: fields.maint_type_bg,
      maint_type_color: fields.maint_type_color,
      maint_station: fields.maint_station,
      planned_start: item.departAt,
      planned_end: item.arriveAt,
      payload: {
        source: 'dispatch_engine',
        ...fields.payload,
        shift_id: shiftId,
        shift_name: shiftName,
        // 每日計畫關聯（daily-plan.ts）：模擬器下的單寫同一組欄位，班次中心只看這組
        [DAILY_PLAN_PAYLOAD_KEYS.operatingDay]: plan.operatingDay,
        [DAILY_PLAN_PAYLOAD_KEYS.shiftId]: shiftId,
        [DAILY_PLAN_PAYLOAD_KEYS.planDigest]: plan.planDigest,
        [DAILY_PLAN_PAYLOAD_KEYS.planVersion]: plan.planVersion,
        [DAILY_PLAN_PAYLOAD_KEYS.tripCode]: item.tripCode,
        ...(item.planBlockId
          ? { [DAILY_PLAN_PAYLOAD_KEYS.blockId]: item.planBlockId }
          : {}),
        // 站點 ID 屬於哪張圖：現行站名依「同一張圖、同一個站點 ID」解析最新保存的名稱
        ...(plan.mapId ? { plan_map_id: plan.mapId } : {}),
        planned_depart_at: item.departAt,
        planned_arrive_at: item.arriveAt,
        origin: item.origin && {
          id: item.origin.id,
          name: item.origin.name,
          kind: item.origin.kind,
          depart_at: item.origin.departAt,
        },
        destination: item.destination && {
          id: item.destination.id,
          name: item.destination.name,
          kind: item.destination.kind,
          arrive_at: item.destination.arriveAt,
        },
        stations: item.stations.map((station) => ({
          order: station.order,
          station_id: station.stationId,
          station_name: station.stationName,
          role: station.role,
          arrive_at: station.arriveAt,
          depart_at: station.departAt,
          dwell_seconds: station.dwellSeconds,
        })),
        // 空陣列＝照控制點走、不用等誰；沒有這一欄＝車端看路口號誌
        ...(nodes ? { nodes } : {}),
      },
    });

    const lateSeconds = Math.round((Date.now() - item.departAt) / 1000);
    this.recentlyIssued.unshift({
      orderId: item.orderId,
      vehicleCode: item.vehicleCode,
      tripCode: item.tripCode,
      departAt: item.departAt,
      issuedAt: Date.now(),
      lateSeconds,
    });
    this.recentlyIssued.length = Math.min(this.recentlyIssued.length, 50);

    this.logger.log(
      `下訂單 ${item.orderId} → ${item.vehicleCode}` +
        `（${item.origin?.name ?? '?'} → ${item.destination?.name ?? '?'}）`,
    );
  }

  /** 給內部監看用的狀態快照 */
  async status(): Promise<Record<string, unknown>> {
    const now = Date.now();
    const plan = await this.planToday(now).catch(() => null);
    const upcoming = (plan?.planned ?? [])
      .filter((item) => item.departAt >= now && !this.issued.has(item.orderId))
      .slice(0, 10);

    return {
      enabled: await this.isEnabled(),
      config: {
        tick_seconds: dispatchConfig.tickSeconds,
        lead_seconds: dispatchConfig.leadSeconds,
        catch_up_seconds: dispatchConfig.catchUpSeconds,
        task_types: dispatchConfig.taskTypes,
      },
      deployed_shift: plan ? { id: plan.shiftId, name: plan.shiftName } : null,
      last_tick_at: this.lastTickAt,
      last_error: this.lastError,
      today_trip_count: plan?.planned.length ?? 0,
      issued_today: this.issued.size,
      skipped: plan?.skipped ?? [],
      upcoming: upcoming.map((item) => ({
        order_id: item.orderId,
        vehicle_code: item.vehicleCode,
        trip_code: item.tripCode,
        depart_at: item.departAt,
        depart_in_seconds: Math.round((item.departAt - now) / 1000),
        origin: item.origin?.name ?? null,
        destination: item.destination?.name ?? null,
      })),
      recently_issued: this.recentlyIssued.slice(0, 10),
    };
  }
}

/** 呼叫端載入的計畫版本跟班表目前展開的不同 */
export class DailyPlanVersionMismatch extends Error {
  constructor(
    readonly expected: string,
    readonly actual: string,
  ) {
    super(
      `班表內容已在載入後變更（載入時 ${expected}，目前 ${actual}），請重新載入後再部署`,
    );
  }
}

/**
 * 部署中班表的時間線列號（1、2、3…）。照班表排出來的每一條時間線列出，當天沒有任務的那條也算，
 * 不看今天的計畫裡出現了哪些列。讀不到排班結果時回空陣列。
 */
export function shiftTimelineRows(body: Record<string, unknown>): number[] {
  const output = body.scheduleOutput;
  const plan = output && typeof output === 'object' ? (output as Record<string, unknown>).plan : null;
  const timelines = plan && typeof plan === 'object' ? (plan as Record<string, unknown>).timelines : null;
  if (!Array.isArray(timelines)) return [];
  const rows = new Set<number>();
  for (const timeline of timelines) {
    const row = timeline && typeof timeline === 'object' ? Number((timeline as Record<string, unknown>).row) : NaN;
    if (Number.isInteger(row) && row > 0) rows.add(row);
  }
  return [...rows].sort((a, b) => a - b);
}
