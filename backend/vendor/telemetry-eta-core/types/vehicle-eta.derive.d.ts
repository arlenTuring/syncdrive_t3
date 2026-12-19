export type ArrivalState = 'EN_ROUTE' | 'APPROACHING' | 'DOCKING' | 'AT_STATION' | 'DEPARTED' | 'UNKNOWN';
export type DelayState = 'EARLY' | 'ON_TIME' | 'MINOR_DELAY' | 'MAJOR_DELAY' | 'NO_PLAN';
export type DataQuality = 'OK' | 'DEGRADED' | 'DOWN';
export type TaskGroupItem = {
    task_name?: string;
    status?: string;
    task_params?: {
        station_id?: string;
        node_id?: string;
    };
};
export declare function resolveArrivalState(args: {
    dataAgeSeconds: number;
    targetStationId: string | null;
    stationId: string;
    etaSeconds: number | null;
    distanceM: number | null;
    taskGroup?: TaskGroupItem[] | null;
}): ArrivalState;
export declare const DEFAULT_DELAY_THRESHOLDS: {
    minorSeconds: number;
    majorSeconds: number;
};
export declare function resolveDelayState(delaySeconds: number | null, thresholds?: {
    minorSeconds: number;
    majorSeconds: number;
}): DelayState;
export declare function resolveDataQuality(args: {
    fleetSize: number;
    freshCount: number;
}): DataQuality;
export declare function dataAgeSeconds(generatedAt: number, observedAt: number): number;
