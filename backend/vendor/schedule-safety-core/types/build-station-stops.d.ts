export type TimetableStationDwell = {
    stationId: string;
    stationName?: string;
    dwellSeconds?: number | null;
    dwellRequired?: boolean;
    dwellMode?: 'seconds' | 'no_stop' | 'line_change';
};
export type TimetableStationLegTravel = {
    fromStationId: string;
    toStationId: string;
    avgTravelTimeSeconds: number;
    minTravelTimeSeconds: number;
};
export type TimetableRoute = {
    routeId: string;
    routeName?: string;
    routeCode?: string;
    cardLabel?: string;
    stationIds: string[];
    stationDwells: TimetableStationDwell[];
    stationLegTravels: TimetableStationLegTravel[];
    avgTravelTimeSeconds?: number;
    minTravelTimeSeconds?: number;
    dwellSlackSeconds?: number;
};
export type TimetableBlock = {
    id: string;
    timelineRow: number;
    taskType: string;
    label?: string;
    routeId?: string;
    routeName?: string;
    routeCode?: string;
    plannedStartMinute: number;
    plannedEndMinute: number;
    source?: string;
    entryServiceSectionCode?: string;
    stationDwells?: TimetableStationDwell[];
    dwellSlackSeconds?: number;
    dwellSlackAdjustment?: {
        addedSeconds?: number | null;
        stationIndex?: number | null;
    } | null;
};
export type TimetableStationStop = {
    order: number;
    stationId: string;
    stationName: string;
    baseDwellSeconds: number;
    dwellSeconds: number;
    arrivalSecond: number;
    departureSecond: number;
    travelToNextSeconds: number | null;
};
export declare function resolveBlockEffectiveDwellSlackSeconds(block: Pick<TimetableBlock, 'stationDwells' | 'dwellSlackSeconds' | 'dwellSlackAdjustment'>, route: Pick<TimetableRoute, 'dwellSlackSeconds'> | null | undefined): number;
export declare function resolveBlockStationExtraDwellSeconds(block: Pick<TimetableBlock, 'dwellSlackAdjustment'>, stations: TimetableStationDwell[]): number[];
export declare function buildTimetableStationStops(block: TimetableBlock, route: TimetableRoute | null | undefined): TimetableStationStop[];
export declare function resolveRouteForBlock(block: TimetableBlock, routes: TimetableRoute[]): TimetableRoute | null;
