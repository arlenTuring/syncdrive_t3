import { type TransitionCardCodes } from './cardCode';
import { type TaskTypeKey } from '../../time-templates/types/editor';
import type { ShiftScheduleSelectedRoute, ShiftScheduleStationDwell } from '../types/create';
import { type MaintenanceSectionCodeBySection } from './maintenanceSectionCode';
import type { GeneratedScheduleBlock, GeneratedSchedulePlan, ShiftScheduleFeasibilityReport } from './schedule-engine/types';
export declare function revalidateManualPlan(plan: GeneratedSchedulePlan): ShiftScheduleFeasibilityReport;
export declare function wouldManualBlockOverlap(args: {
    plan: GeneratedSchedulePlan;
    timelineRow: number;
    startMinute: number;
    endMinute: number;
    excludeBlockId?: string;
}): boolean;
export declare function resolveManualBlockDwellTotalSeconds(block: Pick<GeneratedScheduleBlock, 'stationDwells' | 'dwellSlackSeconds' | 'dwellSeconds' | 'dwellSlackAdjustment'>): number;
export declare function resolveManualBlockMinDurationMinutes(block: Pick<GeneratedScheduleBlock, 'stationDwells' | 'dwellSlackSeconds' | 'dwellSeconds' | 'dwellSlackAdjustment'>): number;
export declare function resolveManualBlockTripCode(args: {
    block: Pick<GeneratedScheduleBlock, 'taskType' | 'timelineRow' | 'plannedStartMinute' | 'routeCode'>;
    sectionCodes?: MaintenanceSectionCodeBySection | null;
    transitionCodes?: TransitionCardCodes | null;
}): string;
export declare function hydrateManualPlanStationDwellsFromRoutes(args: {
    plan: GeneratedSchedulePlan;
    routes: ShiftScheduleSelectedRoute[];
}): GeneratedSchedulePlan;
export declare function insertManualScheduleBlock(args: {
    plan: GeneratedSchedulePlan;
    timelineRow: number;
    startMinute: number;
    taskType: TaskTypeKey;
    durationMinutes?: number;
    selectedRoutes?: ShiftScheduleSelectedRoute[];
    sectionCodes?: MaintenanceSectionCodeBySection | null;
}): {
    plan: GeneratedSchedulePlan;
    report: ShiftScheduleFeasibilityReport;
    blockId: string;
} | null;
export declare function applyManualBlockTimeRange(args: {
    plan: GeneratedSchedulePlan;
    blockId: string;
    startMinute: number;
    endMinute: number;
}): {
    plan: GeneratedSchedulePlan;
    report: ShiftScheduleFeasibilityReport;
} | null;
export declare function applyManualBlockRoute(args: {
    plan: GeneratedSchedulePlan;
    blockId: string;
    route: ShiftScheduleSelectedRoute | null;
}): {
    plan: GeneratedSchedulePlan;
    report: ShiftScheduleFeasibilityReport;
} | null;
export declare function applyManualBlockDwells(args: {
    plan: GeneratedSchedulePlan;
    blockId: string;
    stationDwells: ShiftScheduleStationDwell[];
    dwellSlackSeconds: number;
}): {
    plan: GeneratedSchedulePlan;
    report: ShiftScheduleFeasibilityReport;
} | null;
export declare function deleteManualScheduleBlock(args: {
    plan: GeneratedSchedulePlan;
    blockId: string;
}): {
    plan: GeneratedSchedulePlan;
    report: ShiftScheduleFeasibilityReport;
} | null;
export declare function duplicateManualScheduleBlock(args: {
    plan: GeneratedSchedulePlan;
    blockId: string;
    durationMinutes?: number;
}): {
    ok: true;
    plan: GeneratedSchedulePlan;
    report: ShiftScheduleFeasibilityReport;
    blockId: string;
} | {
    ok: false;
    reason: string;
};
export declare function minuteFromClientX(args: {
    clientX: number;
    trackLeft: number;
    slotWidthPx: number;
    slotMinutes: number;
}): number;
export declare function minuteFromClientXUnbounded(args: {
    clientX: number;
    trackLeft: number;
    slotWidthPx: number;
    slotMinutes: number;
}): number;
