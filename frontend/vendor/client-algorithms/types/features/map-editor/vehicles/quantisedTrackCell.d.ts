import type { MapAreaObject } from '../types/area';
import type { FacilityObject } from '../types/facility';
import { type PathXY } from '../utils/trackGenPaths';
export declare const QUANTISE_ALONG_POSITION = false;
export declare const QUANTISE_LATERAL_POSITION = false;
export declare const ALONG_CELLS = 4;
export declare const TRACK_HALF_WIDTH_M = 1.675;
export declare const LATERAL_CENTRE_RATIO = 0.15;
export declare const CELL_HYSTERESIS = 0.02;
export type LateralCell = -2 | -1 | 0 | 1 | 2;
export declare const OFF_TRACK_RATIO = 1;
export type TrackCell = {
    cell: number;
    lateral: LateralCell;
    alongRaw: number;
    lateralRatio: number;
    offsetM: number;
    offTrack: boolean;
    alongTravel: number;
    reversed: boolean;
};
export declare function trackAlongIsReversed(parameters: Record<string, unknown> | undefined, path: PathXY): boolean;
export declare function quantiseAlong(along: number, previous?: number): number;
export declare function quantiseLateral(sideM: number): LateralCell;
export declare function quantisedTrackCellPlacement(track: FacilityObject, area: MapAreaObject, xM: number, yM: number, previousCell?: number, projected?: {
    along: number;
    side: number;
}): (TrackCell & {
    x: number;
    y: number;
}) | null;
