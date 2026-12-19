import type { MapAreaObject } from '../types/area';
import type { FacilityObject } from '../types/facility';
export declare function shouldZeroRefFieldBounds(f: FacilityObject): boolean;
export declare function applyZeroRefFieldBoundsToFacility(f: FacilityObject): FacilityObject;
export declare function applyRefFieldZeroPolicyToAreas(areas: MapAreaObject[]): MapAreaObject[];
export declare function localRefFieldIsSatisfied(type: FacilityObject['type'], parameters: Record<string, unknown> | undefined): boolean;
