import { type TrackGenLayout } from './trackGenLayout';
import type { TrackGenBlockSize } from './trackGenFacility';
import type { TrackGraph } from './trackGenGraph';
export declare function bundleLaneOffsetFactors(base: number, laneCount: number, totalInBundle: number, laneSign: number): number[];
export declare function layoutTrackGraph(graph: TrackGraph, block: TrackGenBlockSize, box: {
    wPx: number;
    hPx: number;
}): TrackGenLayout;
