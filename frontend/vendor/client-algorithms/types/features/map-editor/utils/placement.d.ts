import type { FacilityName, FacilityType } from '../types/facility';
export declare function nodeWorldSizeForFacilityType(type: FacilityType, name?: FacilityName): {
    w: number;
    h: number;
};
export declare function placementFromViewCenterMeters(centerMeters: {
    x: number;
    y: number;
}, type: FacilityType): {
    x: number;
    y: number;
};
export declare function placementCenteredAtWorldPoint(worldPoint: {
    x: number;
    y: number;
}, type: FacilityType): {
    x: number;
    y: number;
};
