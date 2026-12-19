import type { MapAreaObject } from '../types/area';
import type { FacilityObject } from '../types/facility';
export declare function resetContradictingSpans(facilities: readonly FacilityObject[]): {
    facilities: FacilityObject[];
    reset: string[];
};
export declare function dropContradictingHeadings(facilities: readonly FacilityObject[]): {
    facilities: FacilityObject[];
    cleared: string[];
};
export type TrackGenSpanBackfill = {
    name: string;
    id: string;
    road: string;
    lane: number;
    s0: number;
    s1: number;
};
export declare function backfillTrackGenSpansInAreas(areas: MapAreaObject[]): {
    areas: MapAreaObject[];
    filled: TrackGenSpanBackfill[];
    skipped: string[];
    reset: string[];
};
