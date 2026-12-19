import type { TrackNetworkSegment } from '../vehicles/trackNetwork/types';
type ScanPathPointLite = {
    xM: number;
    yM: number;
    trackId: string;
    mapPx: {
        x: number;
        y: number;
    };
};
export declare function buildMapPathBetweenTrackSnaps(orderedTrackIds: string[], segmentById: Map<string, TrackNetworkSegment>, from: {
    xM: number;
    yM: number;
}, to: {
    xM: number;
    yM: number;
}, buildContinuousChain: (ids: string[], segmentById: Map<string, TrackNetworkSegment>) => ScanPathPointLite[]): Array<{
    x: number;
    y: number;
}> | null;
export {};
