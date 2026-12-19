import type { GeneratedSchedulePlan } from './schedule-engine/types';
export declare function serializeGeneratedSchedulePlan(plan: GeneratedSchedulePlan): Record<string, unknown>;
export { generateShiftSchedule, type GenerateShiftScheduleInput, } from './schedule-engine/generate';
export type { GeneratedScheduleBlock, GeneratedSchedulePlan, GeneratedScheduleTimeline, GenerateShiftScheduleResult, FeasibilityIssue, FeasibilityViolationCode, ShiftScheduleFeasibilityReport, ShiftScheduleMaintenanceTaskBinding, ShiftScheduleStoredOutput, SchedulingContext, } from './schedule-engine/types';
