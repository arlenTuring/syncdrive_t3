import type { ShiftScheduleSelectedRoute } from '../types/create';
import { type TimeSlotAttribute, type TimeSlotInterval } from '../../time-templates/types/editor';
import type { GeneratedSchedulePlan, ShiftScheduleFeasibilityReport } from './schedule-engine/types';
export declare function revalidateAdjustedPlan(args: {
    plan: GeneratedSchedulePlan;
    selectedRoutes: ShiftScheduleSelectedRoute[];
    minimumRecoveryTimeSeconds: number;
    intervals: TimeSlotInterval[];
    attributes: TimeSlotAttribute[];
}): ShiftScheduleFeasibilityReport;
export declare function applyManualBlockStartAdjustment(args: {
    plan: GeneratedSchedulePlan;
    blockId: string;
    newStartMinute: number;
    selectedRoutes: ShiftScheduleSelectedRoute[];
    minimumRecoveryTimeSeconds: number;
    intervals: TimeSlotInterval[];
    attributes: TimeSlotAttribute[];
}): {
    plan: GeneratedSchedulePlan;
    report: ShiftScheduleFeasibilityReport;
} | null;
