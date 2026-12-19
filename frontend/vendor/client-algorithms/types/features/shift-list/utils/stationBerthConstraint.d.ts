import { type ShiftScheduleSelectedRoute } from '../types/create';
import { type RouteSuccessorPolicy } from './schedule-engine/routeSuccessorPolicy';
import type { FeasibilityIssue, GeneratedScheduleBlock, GeneratedSchedulePlan } from './schedule-engine/types';
export declare const DEFAULT_STATION_BERTH_MAX_DELAY_SECONDS = 120;
export declare const STATION_BERTH_WAIT_MAX_DELAY_SECONDS = 1800;
export declare const DEFAULT_STATION_BERTH_WARNING_REPORT_LIMIT = 50;
export type BerthWindowSec = {
    stationId: string;
    stationName: string;
    blockId?: string;
    startSecond: number;
    endSecond: number;
    naturalEndSecond?: number;
    timelineRow?: number;
};
export type StationBerthConstraintResult = {
    timelines: GeneratedSchedulePlan['timelines'];
    delayedCount: number;
    backupSwitchedCount: number;
    unresolvedCount: number;
};
export declare function projectBlockBerthWindowsSeconds(block: GeneratedScheduleBlock, route: ShiftScheduleSelectedRoute): BerthWindowSec[];
export type BerthProtectionContext = {
    collisionProtectionSeconds: number;
    idleOccupancyTimelines?: GeneratedSchedulePlan['timelines'];
};
export declare function projectProtectedBerthWindowsSeconds(block: GeneratedScheduleBlock, route: ShiftScheduleSelectedRoute, protection?: BerthProtectionContext | null): BerthWindowSec[];
export declare function resolveBerthClearDelaySeconds(proposed: BerthWindowSec[], booked: BerthWindowSec[], binding?: {
    stationId: string;
    stationName: string;
    blockerRow?: number;
    blockerBlockId?: string;
}): number;
export declare function routePreservesTurnaroundContinuity(args: {
    route: ShiftScheduleSelectedRoute;
    previousRoute: ShiftScheduleSelectedRoute | null;
    nextRoute: ShiftScheduleSelectedRoute | null;
}): boolean;
export type TopologyRouteCandidate = {
    route: ShiftScheduleSelectedRoute;
    rank: number;
    source: 'planned' | 'priority' | 'secondary' | 'ring' | 'same_origin' | 'vehicle_parked_origin' | 'cold_start_origin';
};
export declare const RELAX_FIRST_TRIP_ORIGIN = true;
export declare function listTopologyRouteCandidates(args: {
    selectedRoutes: ShiftScheduleSelectedRoute[];
    currentRoute: ShiftScheduleSelectedRoute;
    previousRoute: ShiftScheduleSelectedRoute | null;
    successorPolicy?: RouteSuccessorPolicy | null;
    coldStart?: boolean;
    parkedStationId?: string | null;
}): TopologyRouteCandidate[];
export declare function pushSameRowNextAfterPrevious(args: {
    previousBlock: GeneratedScheduleBlock;
    previousRoute: ShiftScheduleSelectedRoute;
    nextPassenger: GeneratedScheduleBlock | undefined | null;
    selectedRoutes: ShiftScheduleSelectedRoute[];
    minimumRecoveryTimeSeconds: number;
}): number;
type BerthDelayBinding = {
    stationId: string;
    stationName: string;
    blockerRow?: number;
    blockerBlockId?: string;
};
export type BerthDelayRecord = {
    blockId: string;
    timelineRow: number;
    routeId?: string;
    routeName?: string;
    delaySeconds: number;
    startSecond: number;
    binding: BerthDelayBinding | null;
};
export declare function enforceStationBerthConstraints(args: {
    timelines: GeneratedSchedulePlan['timelines'];
    selectedRoutes: ShiftScheduleSelectedRoute[];
    minimumRecoveryTimeSeconds?: number;
    collisionProtectionSeconds?: number;
    maxDelaySeconds?: number;
    successorPolicy?: RouteSuccessorPolicy | null;
    warnings?: FeasibilityIssue[];
    delayLog?: BerthDelayRecord[];
    maxWarningsPerCode?: number;
}): StationBerthConstraintResult;
export declare function bookBerthWindowsExcept(timelines: GeneratedSchedulePlan['timelines'], selectedRoutes: ShiftScheduleSelectedRoute[], exceptId: string, protection: BerthProtectionContext): BerthWindowSec[];
export declare function movedTripLingerCollides(args: {
    timelines: GeneratedSchedulePlan['timelines'];
    selectedRoutes: ShiftScheduleSelectedRoute[];
    block: GeneratedScheduleBlock;
    route: ShiftScheduleSelectedRoute;
    newStartSecond: number;
    newEndSecond: number;
    booked: BerthWindowSec[];
    protection: BerthProtectionContext;
}): boolean;
export {};
