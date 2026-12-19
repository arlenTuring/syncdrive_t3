import type { MapAreaObject } from '../types/area';
import type { FacilityObject } from '../types/facility';
declare const TOLERANCE_M: number;
export type TrackRefFieldBoundsRepair = {
    name: string;
    id: string;
    worstM: number;
    fromM: string;
    toM: string;
};
export declare function refFieldBoundsDriftM(facility: FacilityObject): number | null;
export declare function repairTrackRefFieldBoundsInAreas(areas: MapAreaObject[]): {
    areas: MapAreaObject[];
    repaired: TrackRefFieldBoundsRepair[];
};
export { TOLERANCE_M as TRACK_REF_FIELD_BOUNDS_TOLERANCE_M };
export declare function alignTrackRefFieldBoundsInAreas(areas: MapAreaObject[]): MapAreaObject[];
