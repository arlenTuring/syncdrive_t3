import type { ShiftScheduleSelectedRoute, ShiftScheduleStationDwell } from '../types/create';
import type { GeneratedScheduleBlock } from './schedule-engine/types';
export type BlockStationStopTime = {
    order: number;
    stationId: string;
    stationName: string;
    baseDwellSeconds: number;
    dwellSeconds: number;
    arrivalMinute: number;
    departureMinute: number;
    travelToNextSeconds: number | null;
};
export type BlockStationDeparture = BlockStationStopTime;
export type BlockStationDepartureFeasibility = {
    feasible: true;
    availableTravelSeconds: number;
    minRequiredTravelSeconds: number;
    allocatedTravelSeconds: number;
} | {
    feasible: false;
    reason: 'block_ends_before_aligned_start' | 'insufficient_travel_budget';
    availableTravelSeconds: number;
    minRequiredTravelSeconds: number;
    shortfallSeconds: number;
};
export declare function resolveBlockDurationBounds(block: GeneratedScheduleBlock, route: ShiftScheduleSelectedRoute | null | undefined): {
    minSeconds: number;
    maxSeconds: number;
    maxTravelSeconds: number;
    dwellSeconds: number;
} | null;
export declare function resolveBlockStationDepartureFeasibility(block: GeneratedScheduleBlock, route: ShiftScheduleSelectedRoute | null | undefined): BlockStationDepartureFeasibility | null;
export declare function resolveClockAlignedArrivalSecond(args: {
    departureSecond: number;
    preferredTravelSeconds: number;
    minTravelSeconds: number;
    maxTravelSeconds: number;
}): number;
export declare function resolveBlockDwellSlackBreakdown(block: Pick<GeneratedScheduleBlock, 'stationDwells' | 'dwellSlackSeconds' | 'dwellSlackAdjustment'>, route: Pick<ShiftScheduleSelectedRoute, 'dwellSlackSeconds'> | null | undefined): {
    baseSlackSeconds: number;
    addedSeconds: number;
    effectiveSlackSeconds: number;
    source: 'block' | 'route';
};
export declare function resolveBlockStationExtraDwellSeconds(block: Pick<GeneratedScheduleBlock, 'dwellSlackAdjustment'>, stations: ShiftScheduleStationDwell[]): number[];
export declare function resolveBlockStationDwellInputs(block: GeneratedScheduleBlock, route: ShiftScheduleSelectedRoute | null | undefined): {
    stations: ShiftScheduleStationDwell[];
    dwellSlackSeconds: number;
} | null;
export declare function buildBlockStationDepartures(block: GeneratedScheduleBlock, route: ShiftScheduleSelectedRoute | null | undefined, _options?: {
    previousBlock?: GeneratedScheduleBlock | null;
    previousRoute?: ShiftScheduleSelectedRoute | null;
}): BlockStationStopTime[];
export declare function resolveRouteForBlock(block: GeneratedScheduleBlock, selectedRoutes: ShiftScheduleSelectedRoute[] | null | undefined): ShiftScheduleSelectedRoute | null;
