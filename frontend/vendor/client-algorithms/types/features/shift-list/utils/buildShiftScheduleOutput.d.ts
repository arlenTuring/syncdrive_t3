import type { ShiftScheduleCreateDraft } from '../types/create';
import { type RunShiftScheduleEngineOptions } from './runShiftScheduleEngineForDraft';
import { type ShiftScheduleMaintenanceTaskBinding, type ShiftScheduleStoredOutput, type PlanAdjustHistoryEntry } from './schedule-engine/types';
export declare function buildMaintenanceTaskBinding(draft: ShiftScheduleCreateDraft, backendUrl?: string): Promise<ShiftScheduleMaintenanceTaskBinding>;
export declare function buildShiftScheduleStoredOutput(draft: ShiftScheduleCreateDraft, options?: RunShiftScheduleEngineOptions): Promise<ShiftScheduleStoredOutput>;
export declare function parseShiftScheduleStoredOutput(raw: unknown): ShiftScheduleStoredOutput | null;
export declare const PERSISTED_PLAN_ADJUST_HISTORY_LIMIT = 8;
export declare function trimPlanAdjustHistoryForPersist(history: PlanAdjustHistoryEntry[], historyIndex: number): {
    history: PlanAdjustHistoryEntry[];
    historyIndex: number;
};
