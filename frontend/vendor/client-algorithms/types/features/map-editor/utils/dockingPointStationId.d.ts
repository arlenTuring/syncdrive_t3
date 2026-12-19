import type { MapAreaObject } from '../types/area';
import type { FacilityObject } from '../types/facility';
export declare function normalizeStationNameInput(raw: string): string;
export declare function normalizeStationIdInput(raw: string): string;
export declare function isValidStationIdFormat(stationId: string): boolean;
export declare function collectStationIds(areas: MapAreaObject[]): Set<string>;
export declare function generateNextStationId(areas: MapAreaObject[]): string;
export declare function isStationIdTaken(areas: MapAreaObject[], stationId: string, excludeFacilityId?: string): boolean;
export declare function isDockingStationNameTaken(areas: MapAreaObject[], stationName: string, excludeFacilityId?: string): boolean;
export declare function ensureDockingPointStationIdsInAreas(areas: MapAreaObject[]): MapAreaObject[];
export declare function ensureDockingPointStationId(facility: FacilityObject, areas: MapAreaObject[]): FacilityObject;
export declare function patchDockingPointStationId(facility: FacilityObject, areas: MapAreaObject[], rawId: string): {
    facility: FacilityObject;
    error?: string;
};
export declare function patchDockingPointStationName(facility: FacilityObject, areas: MapAreaObject[], rawName: string): {
    facility: FacilityObject;
    error?: string;
};
export declare function collectStationsFromAreas(areas: MapAreaObject[]): {
    stationId: string;
    stationName: string;
    xM: number;
    yM: number;
    facilityId: string;
    areaId: string;
}[];
export declare const ensureDockingPointNodeIdsInAreas: typeof ensureDockingPointStationIdsInAreas;
