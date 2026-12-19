import type { FacilityObject } from '../types/facility';
export declare const FACILITY_PIN_TO_TOP_KEY = "pinToTop";
export declare const BASEMAP_LAYER_Z = 1;
export declare const ZONE_PARTITION_Z_BASE = 5;
export declare const ROAD_LINE_Z_BASE = 2000;
export declare const ROAD_LINE_LAYER_Z = 2500;
export declare const PINNED_FACILITY_Z_BASE = 4000;
export declare function isFacilityPinToTop(f: FacilityObject): boolean;
export declare function resolveFacilityStackZ(f: FacilityObject, orderIndex: number, selected: boolean, opts?: {
    roadLineLayer?: boolean;
    basemapLayer?: boolean;
}): number;
export declare function sortFacilitiesForPaint<T extends FacilityObject>(facilities: T[]): T[];
export declare function listBasemapsForPaint<T extends FacilityObject>(facilities: T[]): T[];
export declare function listRoadLinesForPaint<T extends FacilityObject>(facilities: T[]): T[];
