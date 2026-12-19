export declare const VEHICLE_OFFLINE_AFTER_MS_DEFAULT = 5000;
export declare const VEHICLE_REPORTED_HEALTH_VALUES: readonly ["OK", "WARNING", "ERROR"];
export declare const VEHICLE_HEALTH_OFFLINE = "OFFLINE";
export type VehicleLivenessMark = {
    receivedAt: number;
    timestamp: string | null;
};
export declare function isFreshHeartbeat(previous: VehicleLivenessMark | null, timestamp: string | null): boolean;
export declare function isVehicleOffline(mark: VehicleLivenessMark | null, now: number, offlineAfterMs: number): boolean;
export type DerivedVehicleHealth = Record<string, unknown> & {
    overall_health: string;
    offline: boolean;
    last_seen_at: number | null;
};
export declare function withDerivedOffline(health: Record<string, unknown> | null, offline: boolean, mark: VehicleLivenessMark | null): DerivedVehicleHealth | null;
