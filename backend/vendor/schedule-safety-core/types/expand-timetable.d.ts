import { type TimetableBlock, type TimetableRoute } from './build-station-stops';
export type TimeRangeFilter = {
    fromSecond: number;
    toSecond: number;
    wraps?: boolean;
};
export type TimetableTripStationDto = {
    order: number;
    station_id: string;
    station_name: string;
    role: 'origin' | 'intermediate' | 'terminal';
    arrival: string | null;
    departure: string | null;
    dwell_complete: string | null;
    base_dwell_seconds: number;
    dwell_seconds: number;
    travel_to_next_seconds: number | null;
};
export type TimetableTripDto = {
    trip_code: string;
    block_id: string;
    timeline_row: number;
    task_type: string;
    label: string | null;
    card_label: string;
    source: string;
    route_id: string | null;
    route_code: string | null;
    route_name: string | null;
    card_start: string;
    card_end: string;
    card_start_second: number;
    card_end_second: number;
    stations: TimetableTripStationDto[];
};
export type StationEtaEventDto = {
    station_id: string;
    station_alias: string;
    station_name: string;
    role: 'origin' | 'intermediate' | 'terminal';
    eta_arrive: string | null;
    eta_depart: string | null;
    eta_arrive_second: number | null;
    eta_depart_second: number | null;
    non_stop: boolean;
    base_dwell_seconds: number;
    dwell_seconds: number;
    buffer_seconds: number;
    trip_code: string;
    block_id: string;
    timeline_row: number;
    route_code: string | null;
    route_name: string | null;
    vehicle_id: null;
};
export declare function parseTimeRangeQuery(args: {
    from?: string;
    to?: string;
}): TimeRangeFilter;
export declare function parseSelectedRoutes(body: Record<string, unknown>): TimetableRoute[];
export declare function extractPlanBlocks(body: Record<string, unknown>): TimetableBlock[];
export declare function expandTimetableTrips(args: {
    body: Record<string, unknown>;
    range: TimeRangeFilter;
    passengerOnly?: boolean;
}): TimetableTripDto[];
export declare function expandStationEtas(args: {
    body: Record<string, unknown>;
    range: TimeRangeFilter;
    stationId?: string;
    passengerStopsOnly?: boolean;
}): StationEtaEventDto[];
export type StationEtaGroupDto = {
    station_id: string;
    station_alias: string;
    station_name: string;
    eta_count: number;
    etas: StationEtaEventDto[];
};
export declare function groupStationEtasIncludingMapAliases(args: {
    etas: StationEtaEventDto[];
    mapDocument: Record<string, unknown> | null | undefined;
    stationId?: string | null;
}): StationEtaGroupDto[];
