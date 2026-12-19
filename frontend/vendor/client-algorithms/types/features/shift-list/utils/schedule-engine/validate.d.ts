import { type TimeSlotAttribute, type TimeSlotInterval } from '../../../time-templates/types/editor';
import type { TransitionCardCodes } from '../cardCode';
import type { ShiftScheduleSelectedRoute } from '../../types/create';
import type { PointTopology } from '../../../map-editor/types/pointTopology';
import type { FeasibilityIssue, GeneratedScheduleBlock, GeneratedSchedulePlan } from './types';
import { type MaintenanceSectionCodeBySection } from '../maintenanceSectionCode';
import { type RouteSuccessorPolicy } from './routeSuccessorPolicy';
export declare function resolveHeadwaySecondsAtMinute(minute: number, intervals: TimeSlotInterval[], attributes: TimeSlotAttribute[]): number | null;
export declare function resolvePairHeadwaySeconds(earlierMinute: number, laterMinute: number, intervals: TimeSlotInterval[], attributes: TimeSlotAttribute[]): number | null;
export declare function resolvePairHeadwayTarget(earlier: {
    plannedStartMinute: number;
}, later: {
    plannedStartMinute: number;
    cycleHeadwayTargetSeconds?: number;
}, intervals: TimeSlotInterval[], attributes: TimeSlotAttribute[]): number | null;
export declare function validateTurnaroundLimits(selectedRoutes: ShiftScheduleSelectedRoute[], minimumRecoveryTimeSeconds: number, turnaroundLimitSeconds: number | null, errors: FeasibilityIssue[], warnings: FeasibilityIssue[], lockedRotationMinSeconds?: number | null): void;
export declare function validateTimelineOverlaps(timelines: GeneratedSchedulePlan['timelines'], errors: FeasibilityIssue[]): void;
export declare function validatePassengerHeadway(blocks: GeneratedScheduleBlock[], intervals: TimeSlotInterval[], attributes: TimeSlotAttribute[], routeById: Map<string, ShiftScheduleSelectedRoute>, errors: FeasibilityIssue[], warnings: FeasibilityIssue[], scheduleRowCount?: number): void;
export declare function validateTimelineCapacity(passengerBlocks: GeneratedScheduleBlock[], scheduleRowCount: number, intervals: TimeSlotInterval[], attributes: TimeSlotAttribute[], routeById: Map<string, ShiftScheduleSelectedRoute>, warnings: FeasibilityIssue[]): void;
export declare function validateRouteSwitchBuffers(timelines: GeneratedSchedulePlan['timelines'], routeById: Map<string, ShiftScheduleSelectedRoute>, errors: FeasibilityIssue[], minimumRecoveryTimeSeconds?: number, rotationRoutes?: ShiftScheduleSelectedRoute[], successorPolicy?: RouteSuccessorPolicy): void;
export declare function validateRouteSuccessorContinuity(timelines: GeneratedSchedulePlan['timelines'], selectedRoutes: ShiftScheduleSelectedRoute[], errors: FeasibilityIssue[], successorPolicy?: RouteSuccessorPolicy): void;
export declare function validateStationTimingsWithinBlocks(timelines: GeneratedSchedulePlan['timelines'], selectedRoutes: ShiftScheduleSelectedRoute[], errors: FeasibilityIssue[]): void;
export declare function validateStationBerthCollisions(timelines: GeneratedSchedulePlan['timelines'], selectedRoutes: ShiftScheduleSelectedRoute[], errors: FeasibilityIssue[], options?: {
    collisionProtectionSeconds?: number;
    warnings?: FeasibilityIssue[];
    sectionCodes?: MaintenanceSectionCodeBySection | null;
    transitionCodes?: TransitionCardCodes | null;
}): void;
export declare function validateYardExitContinuity(args: {
    timelines: GeneratedSchedulePlan['timelines'];
    selectedRoutes: ShiftScheduleSelectedRoute[];
    yardExitStationOptionsByTaskType: Partial<Record<string, string[]>>;
    sectionCodes?: MaintenanceSectionCodeBySection | null;
    transitionCodes?: TransitionCardCodes | null;
    errors: FeasibilityIssue[];
}): void;
export declare function validateRotationCyclesComplete(timelines: GeneratedSchedulePlan['timelines'], routeCount: number, errors: FeasibilityIssue[]): void;
export declare function validateYardWorkPreserved(args: {
    timelines: GeneratedSchedulePlan['timelines'];
    yardTasks: ReadonlyArray<{
        id: string;
        rowIndex: number;
        taskType: string;
        label: string;
        startMinute: number;
        durationMinutes: number;
        templateStartMinute?: number;
        yieldAllowanceSeconds?: number;
    }>;
    maintenanceBody: Record<string, unknown> | null | undefined;
    errors: FeasibilityIssue[];
}): void;
export declare function validateFacilityOccupancy(timelines: GeneratedSchedulePlan['timelines'], errors: FeasibilityIssue[], options?: {
    collisionProtectionSeconds?: number;
    warnings?: FeasibilityIssue[];
}): void;
export declare function validateVehicleLocationContinuity(args: {
    timelines: GeneratedSchedulePlan['timelines'];
    selectedRoutes: ShiftScheduleSelectedRoute[];
    errors: FeasibilityIssue[];
    explainedBlockIds?: ReadonlySet<string>;
}): void;
export declare function validateMovePathConflicts(args: {
    timelines: GeneratedSchedulePlan['timelines'];
    selectedRoutes: ShiftScheduleSelectedRoute[] | null | undefined;
    topology: PointTopology | null | undefined;
    collisionProtectionSeconds: number;
    errors: FeasibilityIssue[];
}): void;
export declare function validateMoveJunctionConflicts(args: {
    timelines: GeneratedSchedulePlan['timelines'];
    topology: PointTopology | null | undefined;
    collisionProtectionSeconds: number;
    warnings: FeasibilityIssue[];
}): void;
export declare function validateServicePulseCoverage(args: {
    plan: Pick<GeneratedSchedulePlan, 'timelines' | 'servicePulses'>;
    issues: FeasibilityIssue[];
    onlyAssigned?: boolean;
}): void;
