import { assertDraftContent, draftNameErrors, operationShiftBodyErrors } from '../common/draft-content-check';
import { assertRevision, hasExpectedRevision, staleRevision } from '../common/revision';
import { DAY_END_SECOND } from './timetable/clock';
import { closeKindOf } from '../order/order-close-reason';
import { OperatingClockService } from '../operating-day/operating-clock.service';
import { BadRequestException, ConflictException, Injectable, Logger, NotFoundException, OnApplicationBootstrap, Optional } from '@nestjs/common';
import { DatasourceInvalidationService, DS_TAGS } from '../events/datasource-invalidation.service';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import {
  OperationShift,
  OperationShiftUsageStatus,
} from '../database/entities/operation-shift.entity';
import {
  toOperationShiftListItem,
  UNTITLED_OPERATION_SHIFT_NAME,
  type OperationShiftListItem,
} from './operation-shift-list.util';
import { MapService } from '../map/map.service';
import {
  describeSafetyFailure,
  runStoredShiftSafetyCheck,
} from './safety/schedule-safety';
import {
  expandStationEtas,
  expandTimetableTrips,
  groupStationEtasIncludingMapAliases,
  parseTimeRangeQuery,
  type StationEtaEventDto,
  type TimetableTripDto,
} from './timetable/expand-timetable';
import { formatSecondToHms } from './timetable/clock';
import { checkShiftCardCodes, describeCardCodeConflict, formatHhmm } from './card-code';
import { freeCopyName } from '../common/copy-name';
import {
  loadMapDocumentForShift,
  resolveMapIdFromShiftBody,
} from './timetable/station-alias';

export type ListOperationShiftsQuery = {
  keyword?: string;
  usage_status?: 'all' | OperationShiftUsageStatus;
  page?: number;
  page_size?: number;
};

export type SaveOperationShiftDraftInput = {
  name: string;
  body?: Record<string, unknown>;
  /** 當初讀到的 revision；期間有別人存過就回 409（BUG-075） */
  expectedRevision?: unknown;
};

/**
 * 時刻表讀的是哪一份班表。班表只有使用中／未使用，沒有草稿／發布之分（2026-11-28）：
 * in_use＝部署中的班表（正式時刻）；latest_saved＝沒有部署中的班表，取最新儲存且有排班結果的那份，僅供參考。
 */
export type TimetableSource = 'in_use' | 'latest_saved';

export type TimetableSourceMeta = {
  shift_id: string;
  name: string;
  usage_status: string;
  source: TimetableSource;
  generated_at: string | null;
  updated_at: string;
  map_id: string | null;
};

/** 班次今天的實際狀態（附在班次時刻 API 每一筆後面） */
export type LiveTripState = {
  order_id: string | null;
  vehicle_code: string | null;
  /** not_issued 尚未下單｜pending 待執行｜running 執行中｜completed 完成｜cancelled 人工取消｜reassigned 改派｜expired 逾時未執行｜faulted 故障 */
  order_status: 'not_issued' | 'pending' | 'running' | 'completed' | 'cancelled' | 'reassigned' | 'expired' | 'faulted';
};

export function liveTripStateOf(row: { order_id: string; status: string; vehicle_code: string | null; cancel_requested_at: string | null; closed_reason: string | null; cancel_source: string | null }): LiveTripState {
  const base = { order_id: row.order_id, vehicle_code: row.vehicle_code };
  if (row.status === 'END') return { ...base, order_status: 'completed' };
  if (row.status === 'PROCESSING') return { ...base, order_status: 'running' };
  if (row.status === 'PENDING') return { ...base, order_status: 'pending' };
  if (row.cancel_requested_at) {
    const kind = closeKindOf(row.closed_reason, row.cancel_source);
    return { ...base, order_status: kind === 'expired' ? 'expired' : kind === 'rotation' ? 'reassigned' : 'cancelled' };
  }
  return { ...base, order_status: 'faulted' };
}

@Injectable()
export class OperationShiftService implements OnApplicationBootstrap {
  private readonly logger = new Logger(OperationShiftService.name);
  /**
   * 時間模板、整備任務的「使用中」跟著使用中的班表走（BUG-015）：被使用中班表引用（body.timeTemplateId、
   * body.maintenanceTaskId）就是使用中，其餘是未使用。原本部署班表只改班表自己，被引用的模板與任務
   * 一直顯示未使用，也擋不住刪除。部署、停用後與啟動時各同步一次。
   */
  async syncReferencedUsage(): Promise<void> {
    try {
      await this.repo.manager.query(`
        WITH used AS (
          SELECT body->>'timeTemplateId' AS template_id FROM operation_shifts WHERE usage_status = 'in_use'
        )
        UPDATE time_templates t
           SET usage_status = CASE WHEN t.template_id IN (SELECT template_id FROM used WHERE template_id IS NOT NULL) THEN 'in_use' ELSE 'idle' END
         WHERE t.usage_status IS DISTINCT FROM CASE WHEN t.template_id IN (SELECT template_id FROM used WHERE template_id IS NOT NULL) THEN 'in_use' ELSE 'idle' END`);
      await this.repo.manager.query(`
        WITH used AS (
          -- 班表勾了「不使用整備任務」時，留著的任務編號不算引用
          SELECT body->>'maintenanceTaskId' AS task_id FROM operation_shifts
           WHERE usage_status = 'in_use' AND COALESCE(body->>'maintenanceTaskSkipped', 'false') <> 'true'
        )
        UPDATE maintenance_tasks m
           SET usage_status = CASE WHEN m.task_id IN (SELECT task_id FROM used WHERE task_id IS NOT NULL) THEN 'in_use' ELSE 'idle' END
         WHERE m.usage_status IS DISTINCT FROM CASE WHEN m.task_id IN (SELECT task_id FROM used WHERE task_id IS NOT NULL) THEN 'in_use' ELSE 'idle' END`);
    } catch (err) {
      this.logger.warn(`同步時間模板／整備任務的使用狀態失敗：${(err as Error).message}`);
    }
  }

  async onApplicationBootstrap(): Promise<void> {
    await this.syncReferencedUsage();
  }

  constructor(
    @InjectRepository(OperationShift)
    private readonly repo: Repository<OperationShift>,
    private readonly mapService: MapService,
    @Optional() private readonly invalidation?: DatasourceInvalidationService,
    @Optional() private readonly operatingClock?: OperatingClockService,
  ) {}

  /**
   * 今天（營運日）每個班次實際的訂單狀態（BUG-074）：班次時刻 API 原本只照範本輸出，人工取消、
   * 改派、故障都看不出來。同一班次有多張單時，完成的優先，其餘取最後建立的那張。
   */
  private async liveTripStates(tripCodes: string[]): Promise<{ day: string | null; byTrip: Map<string, LiveTripState> }> {
    const byTrip = new Map<string, LiveTripState>();
    const day = this.operatingClock?.operatingDay() ?? null;
    if (!day || !tripCodes.length) return { day, byTrip };
    const rows: Array<{ order_id: string; trip_code: string; status: string; vehicle_code: string | null; cancel_requested_at: string | null; closed_reason: string | null; cancel_source: string | null }> =
      await this.repo.manager.query(
        `SELECT order_id, COALESCE(payload->>'plan_trip_code', trip_code) AS trip_code, status, vehicle_code,
                payload->>'cancel_requested_at' AS cancel_requested_at, payload->>'closed_reason' AS closed_reason,
                payload->>'cancel_source' AS cancel_source
           FROM operation_orders
          WHERE payload->>'operating_day' = $1
            AND COALESCE(payload->>'plan_trip_code', trip_code) = ANY($2::text[])
          ORDER BY created_at ASC`,
        [day, tripCodes],
      );
    for (const row of rows) {
      const state = liveTripStateOf(row);
      const previous = byTrip.get(row.trip_code);
      if (previous?.order_status === 'completed' && state.order_status !== 'completed') continue;
      byTrip.set(row.trip_code, state);
    }
    return { day, byTrip };
  }

  async listShifts(query: ListOperationShiftsQuery): Promise<{
    items: OperationShiftListItem[];
    total: number;
    page: number;
    page_size: number;
  }> {
    const page = Math.max(1, Number(query.page) || 1);
    const pageSize = Math.min(100, Math.max(1, Number(query.page_size) || 20));

    const qb = this.repo.createQueryBuilder('s');

    const keyword = String(query.keyword ?? '').trim();
    if (keyword) {
      qb.andWhere('(s.shift_id ILIKE :kw OR s.name ILIKE :kw)', { kw: `%${keyword}%` });
    }

    const usageStatus = query.usage_status;
    if (usageStatus && usageStatus !== 'all') {
      qb.andWhere('s.usage_status = :us', { us: usageStatus });
    }


    qb.orderBy('s.updated_at', 'DESC').addOrderBy('s.created_at', 'DESC');

    const total = await qb.getCount();
    const rows = await qb
      .skip((page - 1) * pageSize)
      .take(pageSize)
      .getMany();

    return {
      items: rows.map(toOperationShiftListItem),
      total,
      page,
      page_size: pageSize,
    };
  }

  async getShiftById(id: string): Promise<OperationShift> {
    const row = await this.repo.findOne({ where: { id } });
    if (!row) {
      throw new NotFoundException(`Operation shift '${id}' not found`);
    }
    return row;
  }

  async getShiftDetail(id: string): Promise<{
    shift_id: string;
    name: string;
    usage_status: string;
    body: Record<string, unknown>;
    created_at: string;
    updated_at: string;
    revision: string;
  }> {
    const row = await this.getShiftById(id);
    return {
      revision: String(row.updatedAt ?? ''),
      shift_id: row.id,
      name: row.name,
      usage_status: row.usageStatus,
      body: row.body ?? {},
      created_at: row.createdAt,
      updated_at: row.updatedAt,
    };
  }

  async isShiftNameUnique(name: string, excludeShiftId?: string): Promise<boolean> {
    const trimmed = String(name ?? '').trim();
    if (!trimmed || trimmed === UNTITLED_OPERATION_SHIFT_NAME) return true;

    const qb = this.repo
      .createQueryBuilder('s')
      .where('LOWER(s.name) = LOWER(:name)', { name: trimmed });

    if (excludeShiftId) {
      qb.andWhere('s.shift_id != :excludeId', { excludeId: excludeShiftId });
    }

    const existing = await qb.getOne();
    return !existing;
  }

  async createDraft(input: SaveOperationShiftDraftInput): Promise<OperationShiftListItem> {
    const name = this.resolveDraftName(input.name);
    assertDraftContent([...draftNameErrors(input.name), ...operationShiftBodyErrors(input.body)]);
    if (!(await this.isShiftNameUnique(name))) {
      throw new BadRequestException('此班表名稱已存在，請重新輸入');
    }

    const now = String(Date.now());
    const row = this.repo.create({
      id: this.generateShiftId(),
      name,
      usageStatus: OperationShiftUsageStatus.IDLE,
      body: input.body ?? {},
      createdAt: now,
      updatedAt: now,
    });

    const saved = await this.repo.save(row);
    return toOperationShiftListItem(saved);
  }

  async updateDraft(id: string, input: SaveOperationShiftDraftInput): Promise<OperationShiftListItem> {
    const name = this.resolveDraftName(input.name);
    assertDraftContent([...draftNameErrors(input.name), ...operationShiftBodyErrors(input.body)]);
    if (!(await this.isShiftNameUnique(name, id))) {
      throw new BadRequestException('此班表名稱已存在，請重新輸入');
    }

    const row = await this.getShiftById(id);
    // 使用中的班表正被調度讀取，不能直接改；要改先部署別份（或停用）再編輯
    if (row.usageStatus === OperationShiftUsageStatus.IN_USE) {
      throw new BadRequestException('使用中的班表無法編輯，請先停用或部署其他班表');
    }
    assertRevision(row.updatedAt, input.expectedRevision, '這份班表');
    const previous = row.updatedAt;
    const nextBody = input.body ?? {};
    row.name = name;
    row.body = nextBody;
    row.updatedAt = String(Math.max(Date.now(), Number(previous ?? 0) + 1));

    if (hasExpectedRevision(input.expectedRevision)) {
      // 比對與寫入同一句 SQL，兩人幾乎同時存時也只有一個成功
      const result = await this.repo.update(
        { id, updatedAt: previous },
        { name: row.name, body: row.body as never, updatedAt: row.updatedAt },
      );
      if (!result.affected) throw staleRevision('這份班表');
      return toOperationShiftListItem(row);
    }
    const saved = await this.repo.save(row);
    return toOperationShiftListItem(saved);
  }

  async duplicateAsNewDraft(id: string): Promise<OperationShiftListItem> {
    const source = await this.getShiftById(id);
    const baseName = source.name.trim() || UNTITLED_OPERATION_SHIFT_NAME;
    const candidate = await freeCopyName(baseName, async (name) => !(await this.isShiftNameUnique(name)));

    const now = String(Date.now());
    const body = { ...(source.body ?? {}) };
    const row = this.repo.create({
      id: this.generateShiftId(),
      name: candidate,
      usageStatus: OperationShiftUsageStatus.IDLE,
      body,
      createdAt: now,
      updatedAt: now,
    });

    const saved = await this.repo.save(row);
    return toOperationShiftListItem(saved);
  }

  /**
   * 參數生成班表 → 複製成手動製作草稿。
   * 不修改來源資料；新草稿 body.creationMode = 'manual'。
   */
  async duplicateAsManualDraft(id: string): Promise<OperationShiftListItem> {
    const source = await this.getShiftById(id);
    const sourceBody = source.body ?? {};
    if (sourceBody.creationMode === 'manual') {
      throw new BadRequestException('手動製作的班表無法再複製成手動製作');
    }

    const baseName = source.name.trim() || UNTITLED_OPERATION_SHIFT_NAME;
    let candidate = `${baseName}(手動)`;
    let suffix = 2;
    while (!(await this.isShiftNameUnique(candidate))) {
      candidate = `${baseName}(手動 ${suffix})`;
      suffix += 1;
    }

    const now = String(Date.now());
    const body: Record<string, unknown> = {
      ...(JSON.parse(JSON.stringify(sourceBody)) as Record<string, unknown>),
      creationMode: 'manual',
    };
    const row = this.repo.create({
      id: this.generateShiftId(),
      name: candidate,
      usageStatus: OperationShiftUsageStatus.IDLE,
      body,
      createdAt: now,
      updatedAt: now,
    });

    const saved = await this.repo.save(row);
    return toOperationShiftListItem(saved);
  }

  async deleteShift(id: string): Promise<void> {
    const row = await this.getShiftById(id);
    if (row.usageStatus === OperationShiftUsageStatus.IN_USE) {
      throw new BadRequestException('使用中的班表無法刪除');
    }
    await this.repo.delete({ id });
  }

  /**
   * 發布／部署前的獨立安全重驗：用資料庫裡實際儲存的班表、路線停靠設定、碰撞保護時間與
   * 地圖路網重算（規則與前端同一份，見 safety/schedule-safety.ts）。
   *
   * 不看前端存的「可發布」紀錄——那只是當時的結論，班表或設定之後可能改過，也可能不是
   * 用最新的規則算的。必須在任何狀態變更之前呼叫；不通過就丟例外，正在使用的班表不受影響。
   */
  private assertPublishSafe(body: Record<string, unknown>): void {
    const result = runStoredShiftSafetyCheck(
      body,
      this.loadShiftTopology(body),
    );
    if (!result.publishSafe) {
      throw new BadRequestException(describeSafetyFailure(result));
    }
    const codeProblem = this.cardCodeProblem(body);
    if (codeProblem) throw new BadRequestException(codeProblem);
  }

  /**
   * 整備／過渡卡代號檢查（規則見 card-code.ts）：設定缺漏、不同用途共用代號、跟正線路線代號撞號，
   * 以及完整展開後最終代號重複。舊班表（沒有過渡卡代號設定）不檢查，照原本的代號執行。
   */
  private cardCodeProblem(body: Record<string, unknown>): string | null {
    const passenger = expandTimetableTrips({
      body,
      range: { fromSecond: 0, toSecond: Number.MAX_SAFE_INTEGER },
      passengerOnly: true,
    }).map((trip) => {
      const minute = trip.card_start_second / 60;
      const hhmm = formatHhmm(minute);
      return {
        code: trip.trip_code,
        kind: '正線',
        blockId: trip.block_id,
        timelineRow: trip.timeline_row,
        plannedStartMinute: minute,
        time: `${hhmm.slice(0, 2)}:${hhmm.slice(2)}`,
      };
    });
    const report = checkShiftCardCodes(body, passenger);
    if (report.version !== 2) return null;
    const lines = [
      ...report.configIssues.map((issue) => issue.message),
      ...report.conflicts.map((conflict) => `代號重複 ${describeCardCodeConflict(conflict)}`),
    ];
    if (lines.length === 0) return null;
    return `班次代號檢查未通過，請調整代號或計畫安排：${lines.join('；')}`;
  }

  /** 班表綁定地圖的路網；班表沒記地圖、或地圖已不存在就回 null（由安全檢查報缺資料） */
  private loadShiftTopology(
    body: Record<string, unknown>,
  ): { nodes: unknown[]; edges: unknown[] } | null {
    const mapId =
      typeof body.routeGroupsMapId === 'string'
        ? body.routeGroupsMapId.trim()
        : '';
    if (!mapId) return null;
    try {
      const document = this.mapService.getPublishedMapLibrary(mapId)
        .mapDocument as Record<string, unknown> | undefined;
      const topology = document?.pointTopology as
        | { nodes?: unknown; edges?: unknown }
        | undefined;
      if (
        !topology ||
        !Array.isArray(topology.nodes) ||
        !Array.isArray(topology.edges)
      )
        return null;
      return { nodes: topology.nodes, edges: topology.edges };
    } catch {
      return null;
    }
  }


  /** 部署為執行班表：此班表 in_use，其餘改 idle（部署前做排班安全檢查） */
  async deployShift(
    id: string,
    options?: { reviewerName?: string },
  ): Promise<OperationShiftListItem> {
    const row = await this.getShiftById(id);
    if (!this.bodyHasPlan(row.body ?? {})) {
      throw new BadRequestException('此班表尚無排班產出（scheduleOutput.plan），無法部署');
    }
    this.assertPublishSafe(row.body);

    // 部署前要先停用目前使用中的班表（停用、再部署，中間留緩衝；不在部署時默默把它換掉）
    const current = await this.repo.findOne({ where: { usageStatus: OperationShiftUsageStatus.IN_USE } });
    if (current && current.id !== row.id) {
      throw new ConflictException(`請先停用目前使用中的班表「${current.name}」，再部署新的班表`);
    }

    const now = String(Date.now());
    await this.repo
      .createQueryBuilder()
      .update(OperationShift)
      .set({
        usageStatus: OperationShiftUsageStatus.IDLE,
        updatedAt: now,
      })
      .where('usage_status = :us', { us: OperationShiftUsageStatus.IN_USE })
      .andWhere('shift_id != :id', { id })
      .execute();

    const reviewer = String(options?.reviewerName ?? '').trim();
    row.usageStatus = OperationShiftUsageStatus.IN_USE;
    row.body = {
      ...(row.body ?? {}),
      deployment: {
        deployedAt: Number(now),
        deployedBy: reviewer || null,
      },
    };
    row.updatedAt = now;
    const saved = await this.repo.save(row);
    await this.syncReferencedUsage();
    this.invalidation?.emit([DS_TAGS.OPERATION_STATUS], 'shift_deployed');
    return toOperationShiftListItem(saved);
  }

  /**
   * 停用使用中的班表（部署新班表前的第一步）：改成閒置，記下停用時間。
   * 已發出的訂單照常跑完；不再發新單由呼叫端同時暫停調度負責。
   */
  async stopShift(id: string, options?: { reviewerName?: string }): Promise<OperationShiftListItem> {
    const row = await this.getShiftById(id);
    if (row.usageStatus !== OperationShiftUsageStatus.IN_USE) {
      throw new BadRequestException('這份班表不是使用中，不需要停用');
    }
    const now = String(Date.now());
    const deployment = ((row.body ?? {}).deployment ?? {}) as Record<string, unknown>;
    row.usageStatus = OperationShiftUsageStatus.IDLE;
    row.body = {
      ...(row.body ?? {}),
      deployment: { ...deployment, stoppedAt: Number(now), stoppedBy: String(options?.reviewerName ?? '').trim() || null },
    };
    row.updatedAt = now;
    const saved = await this.repo.save(row);
    await this.syncReferencedUsage();
    this.invalidation?.emit([DS_TAGS.OPERATION_STATUS], 'shift_stopped');
    return toOperationShiftListItem(saved);
  }

  async getTimetableTrips(query: {
    from?: string;
    to?: string;
  }): Promise<{
    meta: TimetableSourceMeta & { live_operating_day: string | null };
    filter: { from: string; to: string; from_second: number; to_second: number; overnight: boolean };
    trip_count: number;
    trips: Array<TimetableTripDto & LiveTripState>;
  }> {
    const { row, source } = await this.resolveTimetableShift();
    const range = parseTimeRangeQuery({ from: query.from, to: query.to });
    const body = row.body ?? {};
    const planned = expandTimetableTrips({ body, range, passengerOnly: false });
    const live = await this.liveTripStates([...new Set(planned.map((trip) => trip.trip_code))]).catch(() => ({ day: null, byTrip: new Map<string, LiveTripState>() }));
    const trips = planned.map((trip) => ({
      ...trip,
      ...(live.byTrip.get(trip.trip_code) ?? { order_id: null, vehicle_code: null, order_status: 'not_issued' as const }),
    }));
    return {
      meta: { ...this.toTimetableMeta(row, source), live_operating_day: live.day },
      filter: {
        from: formatSecondToHms(range.fromSecond),
        to: formatSecondToHms(range.toSecond),
        from_second: range.fromSecond,
        to_second: range.toSecond,
        overnight: Boolean(range.wraps),
      },
      trip_count: trips.length,
      trips,
    };
  }

  /**
   * 取<strong>目前部署中</strong>的班表並展開成班次。
   *
   * 與 {@link getTimetableTrips} 的差別是解析對象：那一支給對外查詢用，讀的是
   * 「最新已發布」；這一支給即時調度用，讀的是 <code>usage_status = in_use</code>
   * ——也就是使用者按下「部署」的那一份。兩者通常是同一份，但不保證：可以先發布
   * 新版本供對外預覽，稍後才部署。<strong>下訂單一定要照部署中的那份</strong>，
   * 否則車輛會去執行還沒上線的班表。
   *
   * 展開走的是同一支 {@link expandTimetableTrips}，所以調度下的訂單時刻與對外
   * 介面查到的計畫時刻必然一致——不會出現「API 說 09:00 發車、車卻 09:02 動」。
   */
  async getDeployedTrips(): Promise<{
    shiftId: string;
    shiftName: string;
    trips: TimetableTripDto[];
    /** 原始計畫內容。空車移動卡的起訖點只存在這裡，班次展開結果不含。 */
    body: Record<string, unknown>;
  } | null> {
    const deployed = await this.getDeployedShift();
    if (!deployed) return null;
    return { ...deployed, trips: this.expandAllTrips(deployed.body) };
  }

  /**
   * <strong>指定</strong>班表並展開成班次（模擬器依班表 ID 載入用）。
   *
   * 找不到就丟 NotFound，不退回部署中、最新發布或其他草稿——呼叫端選了哪一份，就只能
   * 拿到那一份。展開與 {@link getDeployedTrips} 走同一支，結果跟正式調度展開的一致。
   */
  async getShiftTrips(id: string): Promise<{
    shiftId: string;
    shiftName: string;
    trips: TimetableTripDto[];
    body: Record<string, unknown>;
    row: OperationShift;
  }> {
    const row = await this.getShiftById(id);
    const body = row.body ?? {};
    return {
      shiftId: row.id,
      shiftName: row.name,
      trips: this.bodyHasPlan(body) ? this.expandAllTrips(body) : [],
      body,
      row,
    };
  }

  /** 班表內容是否有排班結果（模擬前置檢查用；與發布、部署的判斷相同） */
  hasSchedulePlan(body: Record<string, unknown>): boolean {
    return this.bodyHasPlan(body);
  }

  /** 發布前的阻擋檢查；有阻擋原因時回傳訊息，沒有回傳 null（不丟例外） */
  publishBlockReason(body: Record<string, unknown>): string | null {
    try {
      this.assertPublishSafe(body);
      return null;
    } catch (error) {
      return error instanceof Error ? error.message : String(error);
    }
  }

  /**
   * 整天的班次（調度下單、模擬器重播用）。
   *
   * 要包含<strong>跨過午夜延續到隔天清晨</strong>的班次：一輪交路在 23:56 起班，後面幾腿在班表上記成
   * 24:02、24:05（跟同一列 24:09 的入廠卡、24:11 的充電一樣屬於這一天的計畫）。只取 00:00–24:00
   * 開始的班次會把這幾腿濾掉，移動卡卻照樣下單，車就會停在半路沒有單可做（2026-11-10 正式測試：
   * 時間線 7 的 ST0002、TN0005 沒下單，車停在 SW上發1 擋住後車）。所以上限放到隔天同一時刻。
   */
  private expandAllTrips(body: Record<string, unknown>): TimetableTripDto[] {
    return expandTimetableTrips({
      body,
      range: { fromSecond: 0, toSecond: 2 * DAY_END_SECOND },
      passengerOnly: false,
    });
  }

  /**
   * 部署中的那一份班表（不展開班次）。只要設定內容的地方（例如整備分佈要知道
   * 有哪些整備區塊、各用哪些格位）用這一支，不必為了讀設定展開整天的班次。
   */
  async getDeployedShift(): Promise<{
    shiftId: string;
    shiftName: string;
    body: Record<string, unknown>;
  } | null> {
    /*
     * 班表內容是好幾 MB 的 JSON（整份排班結果＋復原歷史），每次都整份讀出來解析會卡住
     * 事件迴圈——儀表板每秒好幾支 API 都要它，實測讓 MQTT 遙測轉送延遲到 0.7 秒、
     * 車在圖台上走走停停。先只查身分與更新時間，沒變就沿用上一次讀好的內容。
     */
    const heads = await this.repo.find({
      select: { id: true, name: true, updatedAt: true },
      where: { usageStatus: OperationShiftUsageStatus.IN_USE },
      order: { updatedAt: 'DESC' },
      take: 5,
    });
    for (const head of heads) {
      const key = `${head.id}:${head.updatedAt}`;
      let cached = this.deployedBodyCache.get(key);
      if (!cached) {
        const row = await this.repo.findOne({ where: { id: head.id } });
        cached = { body: row?.body ?? {}, hasPlan: this.bodyHasPlan(row?.body ?? {}) };
        // 只留目前部署中的那幾份，舊版本（更新前的內容）不要一直佔著記憶體
        const liveKeys = new Set(heads.map((item) => `${item.id}:${item.updatedAt}`));
        for (const existing of this.deployedBodyCache.keys()) {
          if (!liveKeys.has(existing)) this.deployedBodyCache.delete(existing);
        }
        this.deployedBodyCache.set(key, cached);
      }
      if (cached.hasPlan) return { shiftId: head.id, shiftName: head.name, body: cached.body };
    }
    return null;
  }

  /** 部署中班表內容快取，鍵＝id:updated_at（內容一改 updated_at 就變，自然失效） */
  private readonly deployedBodyCache = new Map<string, { body: Record<string, unknown>; hasPlan: boolean }>();

  async getStationEtas(query: {
    from?: string;
    to?: string;
    station_id?: string;
  }): Promise<{
    meta: TimetableSourceMeta;
    filter: {
      from: string;
      to: string;
      from_second: number;
      to_second: number;
      overnight: boolean;
      station_id: string | null;
      passenger_stops_only: boolean;
    };
    eta_count: number;
    etas: StationEtaEventDto[];
    stations: Array<{
      station_id: string;
      station_alias: string;
      station_name: string;
      eta_count: number;
      etas: StationEtaEventDto[];
    }>;
  }> {
    const { row, source } = await this.resolveTimetableShift();
    const range = parseTimeRangeQuery({ from: query.from, to: query.to });
    const body = row.body ?? {};
    const etas = expandStationEtas({
      body,
      range,
      stationId: query.station_id,
      passengerStopsOnly: true,
    });
    const { mapDocument } = loadMapDocumentForShift(body);
    return {
      meta: this.toTimetableMeta(row, source),
      filter: {
        from: formatSecondToHms(range.fromSecond),
        to: formatSecondToHms(range.toSecond),
        from_second: range.fromSecond,
        to_second: range.toSecond,
        overnight: Boolean(range.wraps),
        station_id: query.station_id?.trim() || null,
        passenger_stops_only: true,
      },
      eta_count: etas.length,
      etas,
      /** 地圖全部停靠點別名（含 0 筆）；另含班表有、地圖無的站 */
      stations: groupStationEtasIncludingMapAliases({
        etas,
        mapDocument,
        stationId: query.station_id,
      }),
    };
  }

  /** 時刻表讀哪一份：部署中的班表；沒有部署中的，取最新儲存、有排班結果的那份（僅供參考） */
  private async resolveTimetableShift(): Promise<{
    row: OperationShift;
    source: TimetableSource;
  }> {
    const inUse = await this.repo.findOne({ where: { usageStatus: OperationShiftUsageStatus.IN_USE } });
    if (inUse && this.bodyHasPlan(inUse.body ?? {})) {
      return { row: inUse, source: 'in_use' };
    }

    const latest = await this.repo.find({
      order: { updatedAt: 'DESC' },
      take: 40,
    });
    const latestWithPlan = latest.find((row) => this.bodyHasPlan(row.body ?? {}));
    if (latestWithPlan) {
      return { row: latestWithPlan, source: 'latest_saved' };
    }

    // 對外介面的錯誤格式（班表與到站預測介面 §七）：404 帶固定代碼 NO_TIMETABLE，廠商照代碼判斷「沒有班表」，
    // 不必解析中文訊息（BUG-052）。message 留給系統畫面顯示。
    const detail = '找不到可讀取的班表：請先產生排班並儲存，或部署一份班表';
    throw new NotFoundException({ statusCode: 404, error: 'NO_TIMETABLE', detail, message: detail });
  }

  private bodyHasPlan(body: Record<string, unknown>): boolean {
    const output = body.scheduleOutput;
    if (!output || typeof output !== 'object' || Array.isArray(output)) return false;
    const plan = (output as Record<string, unknown>).plan;
    if (!plan || typeof plan !== 'object' || Array.isArray(plan)) return false;
    const timelines = (plan as Record<string, unknown>).timelines;
    return Array.isArray(timelines) && timelines.length > 0;
  }

  private toTimetableMeta(
    row: OperationShift,
    source: TimetableSource,
  ): TimetableSourceMeta {
    const body = row.body ?? {};
    const output = body.scheduleOutput;
    let generatedAt: string | null = null;
    if (output && typeof output === 'object' && !Array.isArray(output)) {
      const ga = (output as Record<string, unknown>).generatedAt;
      if (typeof ga === 'string') generatedAt = ga;
      const plan = (output as Record<string, unknown>).plan;
      if (!generatedAt && plan && typeof plan === 'object' && !Array.isArray(plan)) {
        const pga = (plan as Record<string, unknown>).generatedAt;
        if (typeof pga === 'string') generatedAt = pga;
      }
    }
    return {
      shift_id: row.id,
      name: row.name,
      usage_status: row.usageStatus,
      source,
      generated_at: generatedAt,
      updated_at: row.updatedAt,
      map_id: resolveMapIdFromShiftBody(body),
    };
  }

  private generateShiftId(): string {
    const suffix = Date.now().toString(36).toUpperCase().slice(-8);
    return `OS-DRAFT-${suffix}`;
  }

  private resolveDraftName(name: string | undefined): string {
    const trimmed = String(name ?? '').trim();
    return trimmed || UNTITLED_OPERATION_SHIFT_NAME;
  }
}
