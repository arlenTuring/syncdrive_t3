import type { MapAreaObject } from '../types/area';
import type { MapBasemapObject } from '../types/basemap';
import type { FacilityObject, FacilityType } from '../types/facility';
export declare const AUTO_REF_FIELD_POINT_TYPES: FacilityType[];
export declare function shouldAutoSeedRefFieldPoint(type: FacilityType): boolean;
export declare function areaSupportsAutoFieldCoords(area: MapAreaObject, basemaps?: readonly MapBasemapObject[]): boolean;
export declare function facilityCenterAreaLocal(facility: FacilityObject, area: MapAreaObject): {
    x: number;
    y: number;
};
export declare function suggestRefFieldPositionFromPlacement(facility: FacilityObject, area: MapAreaObject, basemaps?: readonly MapBasemapObject[]): {
    xM: number;
    yM: number;
} | null;
export declare function syncAutoRefFieldPositionFromPlacement(facility: FacilityObject, area: MapAreaObject, basemaps?: readonly MapBasemapObject[]): FacilityObject;
export declare function applyAutoRefFieldPositionIfUnset(facility: FacilityObject, area: MapAreaObject, basemaps?: readonly MapBasemapObject[]): FacilityObject;
export declare function resyncAutoRefFieldPositionsInAreas(areas: MapAreaObject[], basemaps?: readonly MapBasemapObject[]): {
    areas: MapAreaObject[];
    moved: Array<{
        name: string;
        fromM: string;
        toM: string;
    }>;
};
export declare function ensureAutoRefFieldPositionsInAreas(areas: MapAreaObject[], basemaps?: readonly MapBasemapObject[]): MapAreaObject[];
export declare const AUTO_REF_FIELD_PARAM_KEYS: readonly ["refFieldXM", "refFieldYM"];
