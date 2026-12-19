import { type LayoutShape, type TrackGenLayout } from './trackGenLayout';
export type TrackGenMerge = {
    from: string;
    to: string;
};
export declare const TRACKGEN_MERGES_KEY = "trackGenMerges";
export declare function getTrackGenMerges(parameters: Record<string, unknown> | undefined): TrackGenMerge[];
export type TrackGenMergeRefusal = 'missing' | 'self' | 'switchIntoPlain' | 'corner' | 'apart' | 'shape';
export type TrackGenMergeCheck = {
    ok: true;
} | {
    ok: false;
    reason: TrackGenMergeRefusal;
};
export declare function canMergeTrackGen(shapes: LayoutShape[], fromName: string, toName: string): TrackGenMergeCheck;
export declare function applyTrackGenMerges(layout: TrackGenLayout, merges: TrackGenMerge[]): TrackGenLayout & {
    mergesApplied: number;
};
