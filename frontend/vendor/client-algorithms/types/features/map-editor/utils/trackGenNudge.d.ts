import { type LayoutShape, type TrackGenLayout } from './trackGenLayout';
import { type JunctionMouth } from './trackGenNudgeJunction';
export type { JunctionMouth } from './trackGenNudgeJunction';
export { junctionMouthsOf, junctionMouthSeg, mouthAxis, SWITCH_MOUTHS, CROSS_MOUTHS, } from './trackGenNudgeJunction';
export type NudgeEnd = 'lo' | 'hi';
export type TrackGenNudge = {
    name: string;
    end: NudgeEnd;
    dPx: number;
    mouth?: JunctionMouth;
};
export declare const TRACKGEN_NUDGES_KEY = "trackGenNudges";
export declare function getTrackGenNudges(parameters: Record<string, unknown> | undefined): TrackGenNudge[];
export type Axis = 'x' | 'y';
export declare function axisOf(s: LayoutShape): Axis;
export declare function extentOf(s: LayoutShape, axis: Axis): {
    lo: number;
    hi: number;
};
export declare function isPinned(_s: LayoutShape): boolean;
export declare function canNudge(s: LayoutShape): boolean;
export type NudgeError = {
    name: string;
    deltaM: number;
};
export type NudgeReport = {
    nudgesApplied: number;
    nudgeErrors: NudgeError[];
    nudgeTotalM: number;
    nudgeMaxM: number;
};
export declare function applyTrackGenNudges<T extends TrackGenLayout>(layout: T, nudges: TrackGenNudge[]): T & NudgeReport;
export declare function nudgeRangeFor(shapes: LayoutShape[], s: LayoutShape, end: NudgeEnd): {
    min: number;
    max: number;
} | null;
export declare function mouthNudgeRangeFor(shapes: LayoutShape[], s: LayoutShape, mouth: JunctionMouth): {
    min: number;
    max: number;
    axis: Axis;
    from: number;
} | null;
export declare function snapTargetsFor(shapes: LayoutShape[], target: LayoutShape, axis: Axis, opts?: {
    foreignLinesOnly?: boolean;
}): number[];
