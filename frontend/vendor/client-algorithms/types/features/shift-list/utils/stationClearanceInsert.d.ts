import type { ShiftScheduleSelectedRoute, ShiftScheduleStationDwell } from '../types/create';
export declare const DEFAULT_STATION_CLEARANCE_BUFFER_PERCENT = 10;
export type StationClearanceInsertInput = {
    previousDepartureSecond: number;
    leaveMarginSeconds: number;
    overrunHoldSeconds?: number;
    bufferPercent?: number;
};
export type StationClearanceInsertResult = {
    previousDepartureSecond: number;
    leaveMarginSeconds: number;
    overrunHoldSeconds: number;
    bufferPercent: number;
    clearanceSecond: number;
    earliestInsertSecond: number;
    effectiveGapSeconds: number;
};
export declare function resolveStationClearanceEarliestInsertSecond(input: StationClearanceInsertInput): StationClearanceInsertResult;
export declare function resolveStationExitDwellSeconds(dwell: ShiftScheduleStationDwell | null | undefined, dwellSlackSeconds: number): number;
export declare function resolveLeaveMarginSeconds(args: {
    stationDwells?: ShiftScheduleStationDwell[];
    dwellSlackSeconds?: number | null;
    conflictStationId?: string | null;
    minFloorSeconds?: number;
    maxCapSeconds?: number;
}): number;
export declare function resolveOverrunHoldSeconds(args: {
    avgSeconds?: number | null;
    minSeconds?: number | null;
}): number;
export declare function resolveRouteClearanceInsertGapSeconds(route: Pick<ShiftScheduleSelectedRoute, 'stationDwells' | 'dwellSlackSeconds' | 'stationIds'> & {
    avgTravelTimeSeconds?: number | null;
    minTravelTimeSeconds?: number | null;
}, travel?: {
    avgTravelTimeSeconds?: number | null;
    minTravelTimeSeconds?: number | null;
} | null, conflictStationId?: string | null): number;
