import type { MapAreaObject } from '../types/area';
import { type CrossPortalKey } from './crossTrackPortals';
import type { FacilityObject } from '../types/facility';
export declare function normalizeWaypointCodeInput(raw: string): string;
export declare function normalizeWaypointNameInput(raw: string): string;
export declare function isValidWaypointCodeFormat(code: string): boolean;
export declare function collectWaypointCodes(areas: MapAreaObject[]): Set<string>;
export declare function generateNextWaypointCode(areas: MapAreaObject[]): string;
export type WaypointCodeExclude = {
    facilityId?: string;
    crossPortal?: {
        facilityId: string;
        key: CrossPortalKey;
    };
};
export declare function isWaypointCodeTaken(areas: MapAreaObject[], code: string, excludeFacilityIdOrOpts?: string | WaypointCodeExclude): boolean;
export declare function isWaypointNameTaken(areas: MapAreaObject[], name: string, excludeFacilityId?: string): boolean;
export declare function ensureWaypointCodesInAreas(areas: MapAreaObject[]): MapAreaObject[];
export declare function collectWaypointsFromAreas(areas: MapAreaObject[]): {
    stationId: string;
    stationName: string;
    facilityId: string;
    areaId: string;
    xM: number;
    yM: number;
    kind: "waypoint";
}[];
export declare function collectCrossPortalWaypointsFromAreas(areas: MapAreaObject[]): {
    stationId: string;
    stationName: string;
    facilityId: string;
    areaId: string;
    portalKey: CrossPortalKey;
    topologyNodeId: string;
    xM: number;
    yM: number;
    kind: "cross-waypoint";
}[];
export declare function ensureWaypointCode(facility: FacilityObject, areas: MapAreaObject[]): FacilityObject;
export declare function patchWaypointCode(facility: FacilityObject, areas: MapAreaObject[], nextCode: string): {
    facility: FacilityObject;
    error: string | null;
};
export declare function patchWaypointName(facility: FacilityObject, areas: MapAreaObject[], rawName: string): {
    facility: FacilityObject;
    error: string | null;
};
