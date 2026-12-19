import type { MapAreaObject } from '../../map-editor/types/area';
import type { PointTopology } from '../../map-editor/types/pointTopology';
export type ShiftScheduleStationLegTravel = {
    fromStationId: string;
    toStationId: string;
    avgTravelTimeSeconds: number;
    minTravelTimeSeconds: number;
    distanceMeters?: number | null;
};
export declare function areStationLegTravelsComplete(stationIds: string[], legs: ShiftScheduleStationLegTravel[] | null | undefined): boolean;
export declare function sumStationLegTravelSeconds(legs: ShiftScheduleStationLegTravel[] | null | undefined): {
    avgTravelTimeSeconds: number;
    minTravelTimeSeconds: number;
} | null;
export declare function resolveLegTravelSecondsForBudget(args: {
    stationIds: string[];
    legs: ShiftScheduleStationLegTravel[] | null | undefined;
    travelBudgetSeconds: number;
}): number[];
export declare function buildStationLegTravelsFromTopology(topology: PointTopology, areas: MapAreaObject[], stationIds: string[]): {
    legs: ShiftScheduleStationLegTravel[];
    timesComplete: boolean;
    avgTravelTimeSeconds: number | null;
    minTravelTimeSeconds: number | null;
    warnings: string[];
};
export declare function parseStationLegTravels(raw: unknown): ShiftScheduleStationLegTravel[];
export declare function describeStationLegTravelIssue(stationIds: string[], legs: ShiftScheduleStationLegTravel[] | null | undefined): {
    code: 'incomplete' | 'invalid';
    message: string;
} | null;
export declare function resolveEffectiveRouteTravelSeconds(route: {
    stationIds: string[];
    stationLegTravels?: ShiftScheduleStationLegTravel[] | null;
    avgTravelTimeSeconds?: number | null;
    minTravelTimeSeconds?: number | null;
}): {
    avgTravelTimeSeconds: number;
    minTravelTimeSeconds: number;
} | null;
