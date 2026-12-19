import type { ShiftScheduleSelectedRoute } from '../types/create';
import type { GeneratedSchedulePlan, GeneratedScheduleBlock } from './schedule-engine/types';
export declare function resolveSameRowNextBlockStartMinute(timelines: GeneratedSchedulePlan['timelines'], block: {
    id: string;
    timelineRow: number;
    plannedEndMinute: number;
}): number | null;
export declare const MEANINGFUL_IDLE_GAP_SECONDS = 60;
export declare function resolveSameRowIdleOccupiedUntilMinute(timelines: GeneratedSchedulePlan['timelines'], block: {
    id: string;
    timelineRow: number;
    plannedEndMinute: number;
}): number | null;
export type StationBerthOccupancy = {
    stationId: string;
    stationName: string;
    timelineRow: number;
    blockId: string;
    routeCode: string | null;
    routeId: string | null;
    startMinute: number;
    endMinute: number;
    readyMinute: number;
    blockStartMinute: number;
    blockEndMinute: number;
    actualDepartMinute: number;
    berthClearMinute: number;
    protectedUntilMinute: number;
};
export declare function resolveVehicleReadyMinute(occupancy: Pick<StationBerthOccupancy, 'readyMinute'>, minimumRecoveryTimeSeconds: number): number;
export type StationBerthCollisionKind = 'overlap' | 'protection_gap';
export type StationBerthCollision = {
    stationId: string;
    stationName: string;
    kind: StationBerthCollisionKind;
    earlier: StationBerthOccupancy;
    later: StationBerthOccupancy;
    overlapSeconds: number;
    clearanceGapSeconds: number;
    requiredClearanceSeconds: number;
    protectionShortfallSeconds: number;
};
export declare function collectStationBerthOccupancies(timelines: GeneratedSchedulePlan['timelines'], selectedRoutes: ShiftScheduleSelectedRoute[], protection?: {
    collisionProtectionSeconds: number;
} | null): StationBerthOccupancy[];
export declare function findStationBerthCollisions(occupancies: StationBerthOccupancy[], selectedRoutes: ShiftScheduleSelectedRoute[]): StationBerthCollision[];
export declare function facilityPresenceNodeId(block: GeneratedScheduleBlock): string | null;
export type FacilityOccupancy = {
    facilityNodeId: string;
    facilityLabel: string;
    timelineRow: number;
    blockId: string;
    blockIds: string[];
    label: string;
    startMinute: number;
    endMinute: number;
    actualDepartMinute: number;
};
export declare function collectFacilityOccupancies(timelines: GeneratedSchedulePlan['timelines']): FacilityOccupancy[];
export type FacilityOccupancyCollisionKind = 'overlap' | 'protection_gap';
export type FacilityOccupancyCollision = {
    facilityNodeId: string;
    facilityLabel: string;
    kind: FacilityOccupancyCollisionKind;
    earlier: FacilityOccupancy;
    later: FacilityOccupancy;
    overlapSeconds: number;
    gapSeconds: number;
};
export declare function findFacilityOccupancyCollisions(occupancies: FacilityOccupancy[], protectionSeconds: number): FacilityOccupancyCollision[];
