import type { GeneratedSchedulePlan, ShiftScheduleFeasibilityReport } from './schedule-engine/types';
export declare const MANUAL_BLOCK_DEFAULT_DURATION_MINUTES = 10;
export declare const MANUAL_BLOCK_SNAP_SECONDS = 10;
export declare const MANUAL_BLOCK_MIN_DURATION_SECONDS = 10;
export declare function createEmptyManualSchedulePlan(args: {
    scheduleRowCount: number;
    shiftId?: string;
}): GeneratedSchedulePlan;
export declare function emptyManualFeasibilityReport(): ShiftScheduleFeasibilityReport;
export declare function resolveManualScheduleRowCount(templateId: string, backendUrl?: string): Promise<number>;
