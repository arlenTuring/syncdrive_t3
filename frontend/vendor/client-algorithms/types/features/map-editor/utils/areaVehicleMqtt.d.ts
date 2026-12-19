import type { MapAreaDomain, MapAreaMqttFields } from '../types/area';
export declare function readVehicleMetersFromPayload(payload: Record<string, unknown> | undefined, mqtt?: MapAreaMqttFields): {
    x: number;
    y: number;
} | null;
export declare function isVehicleInAreaDomain(xM: number, yM: number, domain: MapAreaDomain): boolean;
export declare function shouldShowVehicleInArea(payload: Record<string, unknown> | undefined, domain: MapAreaDomain, mqtt?: MapAreaMqttFields): boolean;
