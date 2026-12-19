import type { MapAreaObject } from '../types/area';
export type FieldPoint = {
    xM: number;
    yM: number;
    source: 'track' | 'area';
    offsetM?: number;
    sidePx?: number;
    trackId?: string;
};
export declare function areaHasTrackGenTracks(area: MapAreaObject): boolean;
export declare function fieldMetersAtAreaLocal(area: MapAreaObject, xPx: number, yPx: number, options?: {
    preferTrackId?: string;
}): FieldPoint;
