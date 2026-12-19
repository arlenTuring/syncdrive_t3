export type StationEventKind = 'arrive' | 'depart';
export type PlannedStop = {
    tripCode: string;
    tripKey?: string;
    vehicleCode: string;
    stationId: string;
    stationName: string;
    taskLabel: string;
    arriveIntent?: string;
    departIntent?: string;
    pass?: boolean;
    stopIndex: number;
    arriveAt: number | null;
    departAt: number | null;
};
export type LiveVehicle = {
    vehicleCode: string;
    tripCode: string | null;
    tripKey?: string | null;
    orderId: string | null;
    targetStationId: string | null;
    etaSeconds: number | null;
    distanceM: number | null;
    vehiclePhase: string | null;
    observedOp: number;
    ageSeconds: number;
};
export type TripState = {
    status: string;
    closedReason: string | null;
    lastDwellStationId?: string | null;
};
export type StationHoldSpan = {
    vehicleCode: string;
    stationId: string;
    startAt: number;
    endAt: number;
    label: string;
};
export type StationEvent = {
    key: string;
    coupling_key: string;
    row_key: string;
    event: StationEventKind | 'pass';
    vehicle_code: string;
    trip_code: string;
    station_id: string;
    station_name: string;
    vehicle_name: string;
    task_label: string;
    event_label: '抵達' | '出發' | '通過';
    intent: string;
    hold_label: string | null;
    at: number;
    kind: 'live' | 'plan';
    at_station: boolean;
    planned_at: number | null;
    delay_seconds: number | null;
    time_state: 'countdown' | 'overdue' | 'due' | 'stale';
};
export type StationEventGroup = {
    station_id: string;
    station_name: string;
    state: 'ok' | 'no_vehicle' | 'stale';
    events: StationEvent[];
    stale_vehicles: string[];
};
export declare const PLAN_EXPIRED_AFTER_MS = 30000;
export declare function mergeStationEvents(args: {
    stations: Array<{
        stationId: string;
        events: StationEventKind[];
    }>;
    stationNames: Map<string, string>;
    planned: PlannedStop[];
    stopsByTrip: Map<string, string[]>;
    live: LiveVehicle[];
    tripStates: Map<string, TripState>;
    holds?: StationHoldSpan[];
    operatingNow: number;
    staleAfterSeconds: number;
    limit: number;
    planExpiredAfterMs?: number;
}): StationEventGroup[];
