import type { MapAreaObject } from '../types/area';
import type { MapBasemapObject } from '../types/basemap';
import type { FacilityObject, FacilityType } from '../types/facility';
import { type RefFieldBoundsMeters } from './facilityRefFieldBounds';
import { type RefFieldCornerMeters } from './facilityRefFieldCorners';
export declare function shouldAutoSeedRefFieldBounds(type: FacilityType): boolean;
export declare function usesCornerFieldRange(facility: FacilityObject): boolean;
export declare function trackFootprintCornersAreaLocal(facility: FacilityObject, area: MapAreaObject): Array<{
    x: number;
    y: number;
}>;
export declare function suggestRefFieldCornersFromPlacement(facility: FacilityObject, area: MapAreaObject, basemaps?: readonly MapBasemapObject[]): RefFieldCornerMeters[] | null;
export declare function patchRefFieldCornersAndBounds(parameters: Record<string, unknown> | undefined, corners: RefFieldCornerMeters[]): Record<string, unknown>;
export declare function suggestRefFieldBoundsFromPlacement(facility: FacilityObject, area: MapAreaObject, basemaps?: readonly MapBasemapObject[]): RefFieldBoundsMeters | null;
export declare function syncAutoRefFieldBoundsFromPlacement(facility: FacilityObject, area: MapAreaObject, basemaps?: readonly MapBasemapObject[]): FacilityObject;
export declare function applyAutoRefFieldBoundsIfUnset(facility: FacilityObject, area: MapAreaObject, basemaps?: readonly MapBasemapObject[]): FacilityObject;
export declare function ensureAutoRefFieldBoundsInAreas(areas: MapAreaObject[], basemaps?: readonly MapBasemapObject[]): MapAreaObject[];
export declare function refFieldBoundsPatchAfterTrackJoin(facility: FacilityObject, area: MapAreaObject, next: {
    box: {
        x: number;
        y: number;
        w: number;
        h: number;
    };
    patch: Record<string, unknown> | null;
    layoutHPx: number;
}, basemaps?: readonly MapBasemapObject[]): Record<string, unknown>;
