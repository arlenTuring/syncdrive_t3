import { randomUUID } from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  OnModuleDestroy,
  OnModuleInit,
  Optional,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, EntityManager, In, Repository } from 'typeorm';
import { DegradedOperationDraft } from '../database/entities/degraded-operation-draft.entity';
import { DatasourceInvalidationService, DS_TAGS } from '../events/datasource-invalidation.service';
import { DegradedOperationEvent } from '../database/entities/degraded-operation-event.entity';
import { DegradedOperationExecution } from '../database/entities/degraded-operation-execution.entity';
import { DegradedOperationPlan } from '../database/entities/degraded-operation-plan.entity';
import { SystemSetting } from '../database/entities/system-setting.entity';
import { OperatingClockService } from '../operating-day/operating-clock.service';
import { SystemFoundationSettingsService } from '../system-health/system-foundation-settings.service';
import { DegradedReplayRecorder } from '../degraded-replay/degraded-replay.recorder';
import { CommandService } from '../command/command.service';
import { CommandType } from '../database/entities/command-log.entity';
import type {
  AdjustExecutionDto,
  CreateDegradedOperationPlanDto,
  ExecuteDegradedOperationDto,
  InteractionEventDto,
  RestoreExecutionDto,
  SaveDraftDto,
  UpdateDegradedOperationPlanDto,
  UpdateExecutionContentDto,
} from './degraded-operation.dto';

/** 降級還沒有正式作用，先不開放啟動（立即與預約都擋）；開放時改成 true。解除、取消預約、歷史不受影響 */
export const DEGRADED_START_ENABLED: boolean = false;

const STATE_KEY = 'degraded_operation.state';
const BUSY_STATUSES = ['scheduled', 'activating', 'active', 'restoring'];
/** 已正式開始、還沒恢復完成：前端只顯示影響範圍，回放也從這段開始 */
const IN_EFFECT_STATUSES = ['activating', 'active', 'restoring'];
const CONTROL_UNAVAILABLE = 'degraded_control_contract_unavailable';

type StateValue = {
  mode: 'normal' | 'degraded';
  pendingExecutionId?: string;
  activeExecutionId?: string;
};

export function resolveScheduledOperatingTime(
  operatingNow: number,
  hhmm: string,
  timeZone: string,
): number {
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(hhmm)) {
    throw new BadRequestException('執行時間格式必須為 HH:mm');
  }
  const parts = zonedParts(operatingNow, timeZone);
  const [hour, minute] = hhmm.split(':').map(Number);
  const wanted = zonedEpoch(
    parts.year,
    parts.month,
    parts.day,
    hour,
    minute,
    timeZone,
  );
  const currentMinute = Math.floor(operatingNow / 60_000) * 60_000;
  if (wanted < currentMinute)
    throw new BadRequestException('執行時間已經過去，請重新選擇');
  return wanted <= operatingNow ? operatingNow : wanted;
}

@Injectable()
export class DegradedOperationService implements OnModuleInit, OnModuleDestroy {
  private timer?: NodeJS.Timeout;

  constructor(
    @InjectRepository(DegradedOperationPlan)
    private readonly plans: Repository<DegradedOperationPlan>,
    @InjectRepository(DegradedOperationExecution)
    private readonly executions: Repository<DegradedOperationExecution>,
    @InjectRepository(SystemSetting)
    private readonly settings: Repository<SystemSetting>,
    @InjectRepository(DegradedOperationEvent)
    private readonly events: Repository<DegradedOperationEvent>,
    @InjectRepository(DegradedOperationDraft)
    private readonly drafts: Repository<DegradedOperationDraft>,
    private readonly dataSource: DataSource,
    private readonly clock: OperatingClockService,
    private readonly foundation: SystemFoundationSettingsService,
    private readonly replayRecorder: DegradedReplayRecorder,
    @Optional() private readonly invalidation?: DatasourceInvalidationService,
    @Optional() private readonly commands?: CommandService,
  ) {}

  /** 營運狀態變了（交易確定之後才發，畫面重查時讀得到新狀態） */
  private notifyOperationStatus(): void {
    this.invalidation?.emit([DS_TAGS.OPERATION_STATUS], 'degraded_operation');
  }

  onModuleInit(): void {
    if (!DEGRADED_START_ENABLED) return;
    this.timer = setInterval(() => void this.processDueSchedules(), 1_000);
    this.timer.unref();
    void this.processDueSchedules();
  }

  onModuleDestroy(): void {
    if (this.timer) clearInterval(this.timer);
  }

  async list(
    input: {
      sortBy?: string;
      direction?: string;
      page?: number;
      pageSize?: number;
    } = {},
  ) {
    const page = Math.max(1, Number(input.page) || 1);
    const pageSize = Math.min(100, Math.max(1, Number(input.pageSize) || 20));
    const orderField =
      ({ name: 'name', level: 'level', speed: 'speedLimitKmh' } as const)[
        input.sortBy as 'name' | 'level' | 'speed'
      ] ?? 'updatedAt';
    const [items, total] = await this.plans.findAndCount({
      order: {
        [orderField]: input.direction === 'asc' ? 'ASC' : 'DESC',
        id: 'ASC',
      },
      skip: (page - 1) * pageSize,
      take: pageSize,
    });
    return {
      items: items.map((item) => this.planResponse(item)),
      total,
      page,
      page_size: pageSize,
    };
  }

  async get(id: string) {
    return this.planResponse(await this.requirePlan(id));
  }

  async create(input: CreateDegradedOperationPlanDto, operator = 'unknown') {
    await this.foundation.assertWithinVehicleMaxSpeed('限速', input.speed_limit_kmh);
    return this.dataSource.transaction(async (manager) => {
      const now = String(Date.now());
      const plan = manager.create(DegradedOperationPlan, {
        id: randomUUID(),
        name: this.requireName(input.name),
        description: this.description(input.description),
        level: input.level,
        speedLimitKmh: input.speed_limit_kmh,
        version: 1,
        createdAt: now,
        updatedAt: now,
      });
      await manager.save(plan);
      await this.addEvent(manager, {
        action: 'plan_created',
        operator,
        planId: plan.id,
        after: this.planResponse(plan),
      });
      return this.planResponse(plan);
    });
  }

  async update(
    id: string,
    input: UpdateDegradedOperationPlanDto,
    operator = 'unknown',
  ) {
    await this.foundation.assertWithinVehicleMaxSpeed('限速', input.speed_limit_kmh);
    return this.dataSource.transaction(async (manager) => {
      const plan = await manager.findOne(DegradedOperationPlan, {
        where: { id },
      });
      if (!plan) throw new NotFoundException(`降級計畫 '${id}' 不存在`);
      if (input.version !== undefined && plan.version !== input.version)
        throw new ConflictException('計畫已被其他使用者更新，請重新載入');
      const before = this.planResponse(plan);
      if (input.name !== undefined) plan.name = this.requireName(input.name);
      if (input.description !== undefined)
        plan.description = this.description(input.description);
      if (input.level !== undefined) plan.level = input.level;
      if (input.speed_limit_kmh !== undefined)
        plan.speedLimitKmh = input.speed_limit_kmh;
      plan.version += 1;
      plan.updatedAt = String(Date.now());
      await manager.save(plan);
      await this.addEvent(manager, {
        action: 'plan_updated',
        operator,
        planId: id,
        before,
        after: this.planResponse(plan),
      });
      return this.planResponse(plan);
    });
  }

  async remove(id: string, operator = 'unknown') {
    return this.dataSource.transaction(async (manager) => {
      const plan = await manager.findOne(DegradedOperationPlan, {
        where: { id },
      });
      if (!plan) throw new NotFoundException(`降級計畫 '${id}' 不存在`);
      await manager.delete(DegradedOperationPlan, id);
      await this.addEvent(manager, {
        action: 'plan_deleted',
        operator,
        planId: id,
        before: this.planResponse(plan),
      });
      return { deleted: true, id };
    });
  }

  async execute(input: ExecuteDegradedOperationDto, operator = 'unknown') {
    if (input.source_plan_id) await this.requirePlan(input.source_plan_id);

    const operatingNow = this.clock.now();
    const realNow = Date.now();
    const zone = input.time_zone || 'Asia/Taipei';
    const scheduledFor =
      input.schedule_mode === 'scheduled'
        ? resolveScheduledOperatingTime(
            operatingNow,
            input.scheduled_time || '',
            zone,
          )
        : operatingNow;
    const immediate = scheduledFor <= operatingNow;
    await this.foundation.assertWithinVehicleMaxSpeed('限速', input.speed_limit_kmh);
    const defaultSpeed = (await this.foundation.get()).globalParams
      .defaultVehicleSpeedLimitKmh;

    let started: DegradedOperationExecution | null = null;
    const response = await this.dataSource.transaction(async (manager) => {
      await manager.query('SELECT pg_advisory_xact_lock(hashtext($1))', [
        'degraded_operation_execute',
      ]);
      const duplicate = await manager.findOne(DegradedOperationExecution, {
        where: { idempotencyKey: input.idempotency_key },
      });
      if (duplicate)
        return this.executionResponse(
          duplicate,
          '相同請求已受理，未重複建立執行。',
        );
      const busy = await manager.findOne(DegradedOperationExecution, {
        where: { executionStatus: In(BUSY_STATUSES) },
      });
      if (busy) throw new ConflictException('目前已有待執行或進行中的降級操作');
      const execution = manager.create(DegradedOperationExecution, {
        id: randomUUID(),
        sourcePlanId: input.source_plan_id ?? null,
        planName: this.requireName(input.name),
        planDescription: this.description(input.description),
        level: input.level,
        speedLimitKmh: input.speed_limit_kmh,
        operatorId: this.operator(operator),
        controlStatus: immediate ? 'dispatching' : 'not_dispatched',
        executionStatus: immediate ? 'active' : 'scheduled',
        scheduleMode: immediate ? 'immediate' : 'scheduled',
        scheduledForOperating: immediate ? null : String(scheduledFor),
        scheduledTimezone: zone,
        startedAtOperating: immediate ? String(operatingNow) : null,
        startedAtReal: immediate ? String(realNow) : null,
        endedAtOperating: null,
        endedAtReal: null,
        restoreSpeedLimitKmh: defaultSpeed,
        restoreChecks: null,
        errorReason: null,
        idempotencyKey: input.idempotency_key,
        version: 1,
        commandTracking: [],
        createdAt: String(realNow),
        updatedAt: String(realNow),
      });
      await manager.save(execution);
      if (immediate) started = execution;
      await this.writeState(
        manager,
        immediate
          ? { mode: 'degraded', activeExecutionId: execution.id }
          : { mode: 'normal', pendingExecutionId: execution.id },
      );
      await this.addEvent(manager, {
        action: immediate ? 'immediate_submitted' : 'schedule_submitted',
        operator,
        executionId: execution.id,
        planId: execution.sourcePlanId,
        after: this.executionResponse(execution),
        operatingAt: operatingNow,
      });
      return this.executionResponse(execution, '降級預約已保存，將由後端營運時鐘啟用，屆時下發車端限速。');
    });
    this.notifyOperationStatus();
    // 交易確定後才下發車端限速、開始保存回放資料：交易失敗的那一筆不會留下指令或保存紀錄
    if (started) {
      const execution = started as DegradedOperationExecution;
      const tracking = await this.dispatchSpeedLimit(execution.speedLimitKmh, 'apply');
      const saved = await this.recordDispatch(execution.id, tracking, operator, operatingNow);
      await this.startReplay(execution);
      if (saved) return this.executionResponse(saved, dispatchMessage(tracking, '已進入降級狀態'));
    }
    return response;
  }

  async cancelScheduled(id: string, version: number, operator = 'unknown') {
    const result = await this.cancelScheduledInTransaction(id, version, operator);
    this.notifyOperationStatus();
    return result;
  }

  private async cancelScheduledInTransaction(id: string, version: number, operator: string) {
    return this.dataSource.transaction(async (manager) => {
      const execution = await this.lockExecution(
        manager,
        id,
        version,
        'scheduled',
      );
      const before = this.executionResponse(execution);
      execution.executionStatus = 'cancelled';
      execution.version += 1;
      execution.updatedAt = String(Date.now());
      await manager.save(execution);
      await this.writeState(manager, { mode: 'normal' });
      await this.addEvent(manager, {
        action: 'schedule_cancelled',
        operator,
        executionId: id,
        before,
        after: this.executionResponse(execution),
      });
      return this.executionResponse(execution, '預約已取消。');
    });
  }

  async adjust(id: string, input: AdjustExecutionDto, operator = 'unknown') {
    await this.foundation.assertWithinVehicleMaxSpeed('限速', input.speed_limit_kmh);
    return this.dataSource.transaction(async (manager) => {
      const execution = await this.lockExecution(
        manager,
        id,
        input.version,
        'active',
      );
      const before = this.executionResponse(execution);
      execution.level = input.level;
      execution.speedLimitKmh = input.speed_limit_kmh;
      execution.controlStatus = 'dispatching';
      execution.version += 1;
      execution.updatedAt = String(Date.now());
      await manager.save(execution);
      await this.addEvent(manager, {
        action: 'parameters_adjusted',
        operator,
        executionId: id,
        before,
        after: this.executionResponse(execution),
      });
      return execution;
    }).then(async (execution) => {
      const tracking = await this.dispatchSpeedLimit(execution.speedLimitKmh, 'apply');
      const saved = await this.recordDispatch(execution.id, tracking, operator);
      return this.executionResponse(saved ?? execution, dispatchMessage(tracking, '參數已保存'));
    });
  }

  async updateContent(
    id: string,
    input: UpdateExecutionContentDto,
    operator = 'unknown',
  ) {
    return this.dataSource.transaction(async (manager) => {
      const execution = await this.lockExecution(
        manager,
        id,
        input.version,
        'active',
      );
      const before = this.executionResponse(execution);
      execution.planName = this.requireName(input.name);
      execution.planDescription = this.description(input.description);
      execution.version += 1;
      execution.updatedAt = String(Date.now());
      await manager.save(execution);
      await this.addEvent(manager, {
        action: 'content_updated',
        operator,
        executionId: id,
        before,
        after: this.executionResponse(execution),
      });
      return this.executionResponse(execution, '本次降級內容已更新。');
    });
  }

  async restore(id: string, input: RestoreExecutionDto, operator = 'unknown') {
    if (!input.personnel_and_vehicles_cleared || !input.alarms_cleared) {
      throw new BadRequestException('解除降級前必須完成兩項安全確認');
    }
    const response = await this.dataSource.transaction(async (manager) => {
      const execution = await this.lockExecution(
        manager,
        id,
        input.version,
        'active',
      );
      const before = this.executionResponse(execution);
      execution.executionStatus = 'ended';
      execution.restoreChecks = {
        personnel_and_vehicles_cleared: true,
        alarms_cleared: true,
      };
      execution.endedAtOperating = String(this.clock.now());
      execution.endedAtReal = String(Date.now());
      execution.version += 1;
      execution.updatedAt = String(Date.now());
      await manager.save(execution);
      await this.writeState(manager, { mode: 'normal' });
      await this.addEvent(manager, {
        action: 'degraded_restored',
        operator,
        executionId: id,
        before,
        after: this.executionResponse(execution),
        operatingAt: Number(execution.endedAtOperating),
      });
      return this.executionResponse(execution, '降級狀態已解除');
    });
    this.notifyOperationStatus();
    // 解除後把各車速限恢復成系統基礎設定的預設車速
    const restoreKmh = Number(response.restore_speed_limit_kmh);
    const tracking = await this.dispatchSpeedLimit(restoreKmh, 'restore');
    const saved = await this.recordDispatch(id, tracking, operator, Number(response.ended_at_operating), 'restored');
    if (saved) Object.assign(response, this.executionResponse(saved, dispatchMessage(tracking, '降級狀態已解除，恢復預設車速')));
    await this.replayRecorder.stop(id, {
      real: Number(response.ended_at_real),
      operating: Number(response.ended_at_operating),
    });
    return response;
  }

  async getOperationStatus() {
    const row = await this.ensureState();
    const state = this.stateValue(row.settingValue);
    const id = state.activeExecutionId || state.pendingExecutionId;
    const execution = id
      ? await this.executions.findOne({ where: { id } })
      : null;
    const inEffect = IN_EFFECT_STATUSES.includes(
      execution?.executionStatus ?? '',
    );
    const consistent =
      state.mode === 'degraded'
        ? inEffect
        : !state.pendingExecutionId ||
          execution?.executionStatus === 'scheduled';
    return {
      start_enabled: DEGRADED_START_ENABLED,
      mode: consistent ? state.mode : 'unknown',
      pending:
        execution?.executionStatus === 'scheduled'
          ? this.executionResponse(execution)
          : null,
      active_execution:
        execution && inEffect ? this.executionResponse(execution) : null,
      operating_now: this.clock.now(),
      real_now: Date.now(),
      updated_at: row.updatedAt,
      source: 'system_settings',
    };
  }

  async saveDraft(kind: string, input: SaveDraftDto, operator = 'unknown') {
    const key = `${this.operator(operator)}:${kind}`.slice(0, 220);
    const now = String(Date.now());
    let draft = await this.drafts.findOne({ where: { key } });
    if (draft && input.version !== undefined && draft.version !== input.version)
      throw new ConflictException('草稿已在其他視窗更新');
    draft =
      draft ??
      this.drafts.create({
        key,
        operatorId: this.operator(operator),
        kind,
        value: {},
        status: 'open',
        version: 0,
        updatedAt: now,
      });
    draft.value = input.value;
    draft.status = input.status || 'open';
    draft.version += 1;
    draft.updatedAt = now;
    await this.drafts.save(draft);
    return this.draftResponse(draft);
  }

  async getDraft(kind: string, operator = 'unknown') {
    const key = `${this.operator(operator)}:${kind}`.slice(0, 220);
    const draft = await this.drafts.findOne({ where: { key } });
    return draft ? this.draftResponse(draft) : null;
  }

  async recordInteraction(input: InteractionEventDto, operator = 'unknown') {
    const event = await this.events.save(
      this.events.create({
        id: randomUUID(),
        executionId: input.execution_id ?? null,
        draftKey: input.draft_key ?? null,
        planId: input.plan_id ?? null,
        action: input.action,
        operatorId: this.operator(operator),
        realAt: String(Date.now()),
        operatingAt: String(this.clock.now()),
        beforeValue: null,
        afterValue: input.detail ?? null,
        result: 'success',
        errorReason: null,
      }),
    );
    return { event_id: event.id };
  }

  async recordFailure(
    action: string,
    operator = 'unknown',
    links: { planId?: string; executionId?: string } = {},
    error?: unknown,
  ) {
    try {
      await this.events.save(
        this.events.create({
          id: randomUUID(),
          executionId: links.executionId ?? null,
          draftKey: null,
          planId: links.planId ?? null,
          action,
          operatorId: this.operator(operator),
          realAt: String(Date.now()),
          operatingAt: String(this.clock.now()),
          beforeValue: null,
          afterValue: null,
          result: 'failed',
          errorReason: error instanceof Error ? error.message : String(error),
        }),
      );
    } catch {
      // Failure audit must not replace the original business error.
    }
  }

  async listEvents(executionId?: string) {
    const items = await this.events.find({
      where: executionId ? { executionId } : {},
      order: { realAt: 'DESC' },
      take: 200,
    });
    return { items };
  }

  async processDueSchedules(): Promise<void> {
    const operatingNow = this.clock.now();
    const due = await this.executions
      .createQueryBuilder('execution')
      .where('execution.execution_status = :status', { status: 'scheduled' })
      .andWhere('execution.scheduled_for_operating <= :now', {
        now: String(operatingNow),
      })
      .orderBy('execution.scheduled_for_operating', 'ASC')
      .getOne();
    if (!due) return;
    const activated = await this.dataSource.transaction(async (manager) => {
      await manager.query('SELECT pg_advisory_xact_lock(hashtext($1))', [
        'degraded_operation_execute',
      ]);
      const execution = await manager.findOne(DegradedOperationExecution, {
        where: { id: due.id },
      });
      if (!execution || execution.executionStatus !== 'scheduled') return null;
      const realNow = Date.now();
      execution.executionStatus = 'active';
      execution.startedAtOperating = String(operatingNow);
      execution.startedAtReal = String(realNow);
      execution.version += 1;
      execution.updatedAt = String(realNow);
      execution.controlStatus = 'dispatching';
      await manager.save(execution);
      await this.writeState(manager, {
        mode: 'degraded',
        activeExecutionId: execution.id,
      });
      await this.addEvent(manager, {
        action: 'schedule_due',
        operator: 'system',
        executionId: execution.id,
        before: { execution_status: 'scheduled' },
        after: this.executionResponse(execution),
        operatingAt: operatingNow,
      });
      return execution;
    });
    if (activated) {
      this.notifyOperationStatus();
      const tracking = await this.dispatchSpeedLimit(activated.speedLimitKmh, 'apply');
      await this.recordDispatch(activated.id, {
        ...tracking,
        schedule_delay_ms: Math.max(0, operatingNow - Number(activated.scheduledForOperating)),
      }, 'system', operatingNow);
      await this.startReplay(activated);
    }
  }

  private async startReplay(execution: DegradedOperationExecution) {
    await this.replayRecorder.start({
      id: execution.id,
      startedAtReal: Number(execution.startedAtReal),
      startedAtOperating: Number(execution.startedAtOperating),
    });
  }

  private async lockExecution(
    manager: EntityManager,
    id: string,
    version: number,
    status: string,
  ) {
    // 鎖住這一列直到交易結束：兩人同時按解除時，後到的會讀到已更新的版本而被擋下（BUG-080）
    const execution = await manager.findOne(DegradedOperationExecution, {
      where: { id },
      lock: { mode: 'pessimistic_write' },
    });
    if (!execution) throw new NotFoundException(`降級執行 '${id}' 不存在`);
    if (execution.version !== version)
      throw new ConflictException('執行資料已被其他使用者更新，請重新載入');
    if (execution.executionStatus !== status) {
      const label: Record<string, string> = { active: '執行中', ended: '已解除', scheduled: '待執行', cancelled: '已取消' };
      throw new ConflictException(
        `目前狀態不可執行此操作：${label[execution.executionStatus] ?? execution.executionStatus}`,
      );
    }
    return execution;
  }

  private async requirePlan(id: string) {
    const plan = await this.plans.findOne({ where: { id } });
    if (!plan) throw new NotFoundException(`降級計畫 '${id}' 不存在`);
    return plan;
  }

  private async ensureState() {
    let row = await this.settings.findOne({ where: { settingKey: STATE_KEY } });
    if (!row)
      row = await this.settings.save(
        this.settings.create({
          settingKey: STATE_KEY,
          settingValue: { mode: 'normal' },
          valueType: 'json',
          description: '場域降級運轉狀態；只由正式執行流程更新',
          createdAt: Date.now(),
          updatedAt: Date.now(),
        }),
      );
    return row;
  }

  private async writeState(manager: EntityManager, value: StateValue) {
    let row = await manager.findOne(SystemSetting, {
      where: { settingKey: STATE_KEY },
    });
    const now = Date.now();
    if (!row)
      row = manager.create(SystemSetting, {
        settingKey: STATE_KEY,
        settingValue: value,
        valueType: 'json',
        description: '場域降級運轉狀態；只由正式執行流程更新',
        createdAt: now,
        updatedAt: now,
      });
    row.settingValue = value;
    row.updatedAt = now;
    await manager.save(row);
  }

  private stateValue(value: unknown): StateValue {
    if (!value || typeof value !== 'object') return { mode: 'normal' };
    const state = value as Partial<StateValue>;
    return state.mode === 'degraded'
      ? { ...state, mode: 'degraded' }
      : { ...state, mode: 'normal' };
  }

  /**
   * 對所有啟用中的車下 SET_SPEED_LIMIT（動態控制與特殊事件協議 §3，limit_mps，單位 m/s）。
   * 「已下發」＝指令已送出並寫入指令紀錄；車端回 ack 才算收到（command_logs.is_acked）。
   */
  private async dispatchSpeedLimit(kmh: number, purpose: 'apply' | 'restore'): Promise<SpeedLimitDispatch> {
    const at = Date.now();
    const base = { at, purpose, limit_kmh: kmh, vehicles: [] as string[], command_ids: [] as string[], failed_vehicles: [] as string[] };
    if (!this.commands) return { ...base, result: 'not_dispatched', reason: CONTROL_UNAVAILABLE };
    if (!Number.isFinite(kmh) || kmh <= 0) return { ...base, result: 'not_dispatched', reason: 'invalid_speed_limit' };
    const rows: Array<{ vehicle_code: string }> = await this.dataSource.query(
      'SELECT vehicle_code FROM vehicles WHERE is_active = true ORDER BY vehicle_code',
    );
    const vehicles = rows.map((row) => row.vehicle_code);
    if (vehicles.length === 0) return { ...base, result: 'not_dispatched', reason: 'no_active_vehicles' };
    const limitMps = Math.round((kmh / 3.6) * 100) / 100;
    const commandIds: string[] = [];
    const failed: string[] = [];
    for (const code of vehicles) {
      try {
        const log = await this.commands.executeCommand({
          vehicle_code: code,
          action: CommandType.SET_SPEED_LIMIT,
          params: { limit_mps: limitMps },
        });
        commandIds.push(log.commandId);
      } catch {
        failed.push(code);
      }
    }
    const result = failed.length === 0 ? 'dispatched' : commandIds.length > 0 ? 'partial' : 'failed';
    return { ...base, vehicles, command_ids: commandIds, failed_vehicles: failed, result };
  }

  /** 把下發結果寫回執行紀錄（不動 version：使用者手上的版本號照樣能接著解除或調整） */
  private async recordDispatch(
    executionId: string,
    tracking: SpeedLimitDispatch & Record<string, unknown>,
    operator: string,
    operatingAt?: number,
    appliedStatus = 'applied',
  ): Promise<DegradedOperationExecution | null> {
    const execution = await this.executions.findOne({ where: { id: executionId } });
    if (!execution) return null;
    execution.controlStatus = tracking.result === 'dispatched' ? appliedStatus : tracking.result;
    execution.commandTracking = [...(execution.commandTracking ?? []), tracking];
    await this.dataSource.transaction(async (manager) => {
      await manager.save(execution);
      await this.addEvent(manager, {
        action: tracking.result === 'dispatched' ? 'control_dispatched' : 'control_not_dispatched',
        operator,
        executionId,
        result: tracking.result === 'dispatched' ? 'success' : 'rejected',
        after: tracking,
        operatingAt,
      });
    });
    return execution;
  }

  private async addEvent(
    manager: EntityManager,
    input: {
      action: string;
      operator: string;
      executionId?: string | null;
      planId?: string | null;
      before?: unknown;
      after?: unknown;
      result?: string;
      error?: string;
      operatingAt?: number;
    },
  ) {
    await manager.save(
      manager.create(DegradedOperationEvent, {
        id: randomUUID(),
        executionId: input.executionId ?? null,
        draftKey: null,
        planId: input.planId ?? null,
        action: input.action,
        operatorId: this.operator(input.operator),
        realAt: String(Date.now()),
        operatingAt: String(input.operatingAt ?? this.clock.now()),
        beforeValue: input.before ?? null,
        afterValue: input.after ?? null,
        result: input.result ?? 'success',
        errorReason: input.error ?? null,
      }),
    );
  }

  private requireName(value: string) {
    const name = String(value ?? '').trim();
    if (!name) throw new BadRequestException('計畫名稱不可為空');
    return name;
  }

  private description(value?: string) {
    return String(value ?? '').trim();
  }
  private operator(value?: string) {
    return String(value || 'unknown').slice(0, 120);
  }

  private planResponse(plan: DegradedOperationPlan) {
    return {
      id: plan.id,
      name: plan.name,
      description: plan.description ?? '',
      level: plan.level,
      speed_limit_kmh: plan.speedLimitKmh,
      version: plan.version,
      created_at: plan.createdAt,
      updated_at: plan.updatedAt,
    };
  }

  private executionResponse(
    execution: DegradedOperationExecution,
    message?: string,
  ) {
    return {
      execution_id: execution.id,
      source_plan_id: execution.sourcePlanId,
      name: execution.planName,
      description: execution.planDescription,
      level: execution.level,
      speed_limit_kmh: execution.speedLimitKmh,
      operator_id: execution.operatorId,
      execution_status: execution.executionStatus,
      control_status: execution.controlStatus,
      command_tracking: execution.commandTracking,
      schedule_mode: execution.scheduleMode,
      scheduled_for_operating: execution.scheduledForOperating,
      scheduled_timezone: execution.scheduledTimezone,
      started_at_operating: execution.startedAtOperating,
      started_at_real: execution.startedAtReal,
      ended_at_operating: execution.endedAtOperating,
      ended_at_real: execution.endedAtReal,
      restore_speed_limit_kmh: execution.restoreSpeedLimitKmh,
      restore_checks: execution.restoreChecks,
      error_reason: execution.errorReason,
      version: execution.version,
      created_at: execution.createdAt,
      updated_at: execution.updatedAt,
      message: message ?? '',
    };
  }

  private draftResponse(draft: DegradedOperationDraft) {
    return {
      key: draft.key,
      kind: draft.kind,
      value: draft.value,
      status: draft.status,
      version: draft.version,
      updated_at: draft.updatedAt,
    };
  }
}

function zonedParts(epoch: number, timeZone: string) {
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    }).formatToParts(new Date(epoch));
    const get = (type: string) =>
      Number(parts.find((part) => part.type === type)?.value);
    return { year: get('year'), month: get('month'), day: get('day') };
  } catch {
    throw new BadRequestException('無效的時區');
  }
}

function zonedEpoch(
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
  timeZone: string,
) {
  let value = Date.UTC(year, month - 1, day, hour, minute);
  for (let index = 0; index < 3; index += 1) {
    const rendered = new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    }).formatToParts(new Date(value));
    const get = (type: string) =>
      Number(rendered.find((part) => part.type === type)?.value);
    const shown = Date.UTC(
      get('year'),
      get('month') - 1,
      get('day'),
      get('hour'),
      get('minute'),
    );
    const wanted = Date.UTC(year, month - 1, day, hour, minute);
    value += wanted - shown;
  }
  return value;
}

type SpeedLimitDispatch = {
  at: number;
  purpose: 'apply' | 'restore';
  limit_kmh: number;
  vehicles: string[];
  command_ids: string[];
  failed_vehicles: string[];
  result: 'dispatched' | 'partial' | 'failed' | 'not_dispatched';
  reason?: string;
};

function dispatchMessage(tracking: SpeedLimitDispatch, head: string): string {
  const speed = `${tracking.limit_kmh} km/h`;
  if (tracking.result === 'dispatched') return `${head}；已對 ${tracking.vehicles.length} 台車下發速限 ${speed}。`;
  if (tracking.result === 'partial') {
    return `${head}；速限 ${speed} 已下發 ${tracking.command_ids.length} 台，${tracking.failed_vehicles.join('、')} 下發失敗。`;
  }
  if (tracking.reason === 'no_active_vehicles') return `${head}；目前沒有啟用中的車輛，未下發速限。`;
  return `${head}；車端速限下發失敗。`;
}
