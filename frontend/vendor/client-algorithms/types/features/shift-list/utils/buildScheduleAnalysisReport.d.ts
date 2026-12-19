import { type TimeSlotAttribute, type TimeSlotInterval } from '../../time-templates/types/editor';
import type { TransitionCardCodes } from './cardCode';
import type { ShiftScheduleSelectedRoute } from '../types/create';
import type { RouteSuccessorPolicy } from './schedule-engine/routeSuccessorPolicy';
import type { GeneratedSchedulePlan } from './schedule-engine/types';
import { type MaintenanceSectionCodeBySection } from './maintenanceSectionCode';
export declare const STATION_BERTH_CAPACITY = 1;
export type FleetSupplyDemandRow = {
    intervalId: string;
    intervalName: string;
    attributeName: string;
    startMinute: number;
    endMinute: number;
    targetHeadwaySeconds: number | null;
    cycleSeconds: number;
    requiredVehicles: number | null;
    actualVehicles: number;
    peakConcurrentVehicles: number;
    distinctRowCount: number;
    surplusVehicles: number | null;
    tripCount: number;
    idleMinutesPerVehicleHour: number;
};
export type BerthCapacityRow = {
    stationId: string;
    stationName: string;
    capacity: number;
    peakConcurrentVehicles: number;
    peakAtMinute: number;
    overflowVehicles: number;
    alternativeBerthCount: number | null;
    alternativeBerthNames: string[];
    longestIdleMinutes: number;
};
export type ScheduleAnalysisSuggestion = {
    code: 'FLEET_SURPLUS' | 'FLEET_SHORTAGE' | 'BERTH_OVERFLOW' | 'NO_ALTERNATIVE_BERTH';
    subject: string;
    message: string;
};
export type AppliedSlackAdjustmentItem = {
    blockId: string;
    timelineRow: number;
    tripCode: string;
    blockStartMinute: number;
    blockEndMinute: number;
    blockBefore: {
        startMinute: number;
        endMinute: number;
    };
    baseSlackSeconds: number;
    addedSeconds: number;
    effectiveSlackSeconds: number;
    reasonMessage: string;
    resourceLabel: string;
    counterpartBlockIds: string[];
    stops: Array<{
        order: number;
        stationName: string;
        baseDwellSeconds: number;
        dwellBeforeSeconds: number;
        dwellNowSeconds: number;
        arrivalBeforeMinute: number;
        arrivalNowMinute: number;
        departureBeforeMinute: number;
        departureNowMinute: number;
    }>;
};
export type AppliedRetimeItem = {
    blockId: string;
    timelineRow: number;
    tripCode: string;
    blockBefore: {
        startMinute: number;
        endMinute: number;
    };
    blockStartMinute: number;
    blockEndMinute: number;
    description: string;
    reasonMessage: string;
};
export type ScheduleAnalysisReport = {
    appliedSlackAdjustments: AppliedSlackAdjustmentItem[];
    appliedRetimes: AppliedRetimeItem[];
    fleet: FleetSupplyDemandRow[];
    berths: BerthCapacityRow[];
    suggestions: ScheduleAnalysisSuggestion[];
    hasFindings: boolean;
    summary: {
        timelineCount: number;
        totalTrips: number;
        revenueVehicleHours: number;
        peakSurplusVehicles: number | null;
        peakBerthOverflow: number;
    };
};
export declare function resolveRotationCycleSeconds(passengerRoutes: ShiftScheduleSelectedRoute[], minimumRecoveryTimeSeconds: number): number;
export declare function buildScheduleAnalysisReport(args: {
    plan: GeneratedSchedulePlan;
    intervals: TimeSlotInterval[];
    attributes: TimeSlotAttribute[];
    passengerRoutes: ShiftScheduleSelectedRoute[];
    selectedRoutes: ShiftScheduleSelectedRoute[];
    minimumRecoveryTimeSeconds: number;
    collisionProtectionSeconds: number;
    successorPolicy?: RouteSuccessorPolicy | null;
    sectionCodes?: MaintenanceSectionCodeBySection | null;
    transitionCodes?: TransitionCardCodes | null;
}): ScheduleAnalysisReport;
