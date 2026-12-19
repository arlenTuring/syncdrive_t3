import type { MapAreaObject } from '../types/area';
import type { FacilityObject } from '../types/facility';
export declare function isTrackGenLocalReversed(facility: FacilityObject): boolean | null;
export declare function findReversedTrackGenFacilities(areas: MapAreaObject[]): string[];
export declare function normalizeTrackGenOrientation(areas: MapAreaObject[]): MapAreaObject[];
