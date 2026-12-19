import type { MapAreaObject } from '../types/area';
import type { TrackNetworkSegment } from '../vehicles/trackNetwork/types';
export type ConnectivityIssueKind = 'missing_ref_field' | 'overlap' | 'endpoint_gap' | 'path_gap';
export type ConnectivityIssue = {
    kind: ConnectivityIssueKind;
    trackId: string;
    trackCode: string | null;
    areaId: string;
    message: string;
    fieldPoint: {
        xM: number;
        yM: number;
    };
    neighborTrackId?: string;
};
export type ScanPathPoint = {
    xM: number;
    yM: number;
    trackId: string;
    mapPx: {
        x: number;
        y: number;
    };
};
export type ScanChainIssue = {
    issue: ConnectivityIssue;
    revealIndex: number;
    revealDistancePx: number;
};
export type ScanChain = {
    id: string;
    label: string;
    segmentIds: string[];
    path: ScanPathPoint[];
    pendingIssues: ScanChainIssue[];
};
export type ConnectivityScanPlan = {
    chains: ScanChain[];
    issues: ConnectivityIssue[];
    segmentById: Map<string, TrackNetworkSegment>;
};
export declare function trackDisplayLabel(seg: TrackNetworkSegment | undefined, trackId: string): string;
export declare function issueInvolvedTrackIds(issue: ConnectivityIssue): string[];
export declare function issueVicinityLabel(issue: ConnectivityIssue, segmentById?: Map<string, TrackNetworkSegment> | null): string;
export declare function pathTotalLengthPx(path: ScanPathPoint[]): number;
export declare function pathDistanceForIndex(path: ScanPathPoint[], index: number): number;
export declare function buildScanTraversalPath(path: ScanPathPoint[], enterFrom: {
    x: number;
    y: number;
} | null): ScanPathPoint[];
export declare function remapPendingIssuesForPath(pending: ScanChainIssue[], traversalPath: ScanPathPoint[]): ScanChainIssue[];
export declare function interpolatePathAtDistance(path: ScanPathPoint[], distancePx: number): {
    laserPx: {
        x: number;
        y: number;
    };
    trailPx: {
        x: number;
        y: number;
    };
    pathIndex: number;
};
export declare function buildConnectivityScanPlan(areas: MapAreaObject[]): ConnectivityScanPlan;
export type SegmentScanTask = {
    trackId: string;
    path: ScanPathPoint[];
    pendingIssues: ScanChainIssue[];
    totalLengthPx: number;
};
export type ParallelScanPlan = {
    tasks: SegmentScanTask[];
    issues: ConnectivityIssue[];
    segmentById: Map<string, TrackNetworkSegment>;
};
export declare function buildParallelScanPlan(areas: MapAreaObject[]): ParallelScanPlan;
export declare function issueMapPx(issue: ConnectivityIssue, segmentById: Map<string, TrackNetworkSegment>): {
    x: number;
    y: number;
} | null;
export declare function buildTrackRoutingContext(areas: import('../types/area').MapAreaObject[]): {
    segmentById: Map<string, TrackNetworkSegment>;
    adj: Map<string, Set<string>>;
};
export declare function sampleTrackChainMapPx(orderedTrackIds: string[], segmentById: Map<string, TrackNetworkSegment>): Array<{
    x: number;
    y: number;
}>;
export declare function fieldPointToMapPx(xM: number, yM: number, seg: TrackNetworkSegment): {
    x: number;
    y: number;
} | null;
export declare function sampleTrackSegmentBetweenFieldPoints(seg: TrackNetworkSegment, from: {
    xM: number;
    yM: number;
}, to: {
    xM: number;
    yM: number;
}, stepM?: number): Array<{
    x: number;
    y: number;
}>;
export declare function findClosestIndexOnScanPath(path: ScanPathPoint[], xM: number, yM: number): number;
export declare function buildContinuousChainPathForTrackIds(orderedIds: string[], segmentById: Map<string, TrackNetworkSegment>): ScanPathPoint[];
