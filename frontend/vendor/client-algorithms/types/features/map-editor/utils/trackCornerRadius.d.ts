import type { FacilityObject } from '../types/facility';
export type TrackCornerKey = 'tl' | 'tr' | 'br' | 'bl';
export type TrackCornerRadiiMeters = Record<TrackCornerKey, number>;
export declare const TRACK_CORNER_RADIUS_KEY = "trackCornerRadiusMeters";
export declare function getTrackCornerRadiiMeters(parameters: Record<string, unknown> | undefined): TrackCornerRadiiMeters;
export declare function clampTrackCornerRadii(radii: TrackCornerRadiiMeters, sizeMeters: {
    w: number;
    h: number;
}): TrackCornerRadiiMeters;
export declare function patchTrackCornerRadii(parameters: Record<string, unknown> | undefined, patch: Partial<TrackCornerRadiiMeters>, sizeMeters: {
    w: number;
    h: number;
}): Record<string, unknown>;
export declare function roundedRectTrackCornerRadii(sizeMeters: {
    w: number;
    h: number;
}): TrackCornerRadiiMeters;
export declare function uniformTrackCornerRadii(radiusM: number, sizeMeters: {
    w: number;
    h: number;
}): TrackCornerRadiiMeters;
export declare function getTrackCornerRadiiForFacility(facility: FacilityObject, sizeMeters: {
    w: number;
    h: number;
}): TrackCornerRadiiMeters;
