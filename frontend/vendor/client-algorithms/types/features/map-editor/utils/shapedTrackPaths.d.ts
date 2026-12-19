import type { MapAreaObject } from '../types/area';
import type { FacilityObject } from '../types/facility';
export type TrackAnchor = Anchor;
type Anchor = {
    facilityId: string;
    end: 0 | 1;
    port?: string;
    edges?: Array<[number, number, number, number]>;
    px: number;
    py: number;
    xM: number;
    yM: number;
    latPerBox: [number, number] | null;
};
export declare function deriveShapedTrackPathsInAreas(areas: MapAreaObject[]): {
    areas: MapAreaObject[];
    derived: string[];
    skipped: string[];
};
export declare function backfillTrackGenLatPerBoxInAreas(areas: MapAreaObject[]): {
    areas: MapAreaObject[];
    filled: string[];
};
export declare const STALE_PATH_END_M = 3;
export type StaleTrackPathEnd = {
    end: 0 | 1;
    diffM: number;
    neighbourId: string;
};
export declare function findStaleTrackPathEnds(f: FacilityObject, area: MapAreaObject, anchors?: Anchor[]): StaleTrackPathEnd[];
export type RederiveResult = {
    ok: true;
    facility: FacilityObject;
    changedM: number;
} | {
    ok: false;
    reason: string;
};
export declare function rederiveTrackPath(f: FacilityObject, area: MapAreaObject, nearPx?: number): RederiveResult;
export declare const MOVE_FOLLOW_NEAR_PX = 60;
export declare function followNeighboursAfterMove(f: FacilityObject, area: MapAreaObject): RederiveResult | null;
export declare function collectTrackAnchors(area: MapAreaObject): TrackAnchor[];
export declare function nearestTrackAnchor(anchors: TrackAnchor[], px: number, py: number, exceptId: string | undefined, nearPx: number): TrackAnchor | null;
export declare function faceUvOfHandle(handle: {
    x: number;
    y: number;
}, size: {
    w: number;
    h: number;
}): {
    x: number;
    y: number;
};
export declare const REAL_OVERLAP_M = 20;
export type RealOverlap = {
    longer: FacilityObject;
    shorter: FacilityObject;
    overlapM: number;
};
export declare function findRealOverlaps(area: MapAreaObject): RealOverlap[];
export {};
