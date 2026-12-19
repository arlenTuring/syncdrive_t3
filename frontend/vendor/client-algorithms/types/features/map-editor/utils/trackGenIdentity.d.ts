import type { MapAreaObject } from '../types/area';
import type { FacilityObject } from '../types/facility';
export declare function hasTrackGenIdentity(parameters: Record<string, unknown> | undefined): boolean;
export declare function stripTrackGenIdentity(parameters: Record<string, unknown> | undefined): Record<string, unknown>;
export type TrackGenIdentityRepair = {
    areas: MapAreaObject[];
    stripped: string[];
    cleared: string[];
};
export declare function dropSharedTrackGenIdentityInAreas(areas: MapAreaObject[]): TrackGenIdentityRepair;
export declare function facilityCopyWithoutTrackGenIdentity(facility: FacilityObject, areas: MapAreaObject[]): FacilityObject;
