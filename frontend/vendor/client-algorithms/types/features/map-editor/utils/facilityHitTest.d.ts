import type { MapAreaLayout, MapAreaObject } from '../types/area';
import type { FacilityObject } from '../types/facility';
export declare function facilityWorldCullBounds(f: FacilityObject, pos: {
    x: number;
    y: number;
}): {
    fx: number;
    fy: number;
    fr: number;
    fb: number;
};
export declare const MIN_FACILITY_HIT_METERS = 1.5;
export declare const MIN_TRACK_HIT_METERS = 3;
export declare function facilityHitPadMeters(f: FacilityObject): number;
export declare function facilityHitPadWorld(f: FacilityObject): {
    padX: number;
    padY: number;
};
export declare function findFacilityAtAreaLocalPx(localX: number, localY: number, facilities: FacilityObject[], domain: MapAreaObject['domain'], layout: MapAreaLayout, domainSpan: {
    w: number;
    h: number;
}): string | null;
export declare function facilityContainsWorldPoint(f: FacilityObject, pos: {
    x: number;
    y: number;
}, worldX: number, worldY: number): boolean;
export declare function findFacilityAtWorldPoint(facilities: FacilityObject[], getPosition: (f: FacilityObject) => {
    x: number;
    y: number;
}, worldX: number, worldY: number): FacilityObject | null;
