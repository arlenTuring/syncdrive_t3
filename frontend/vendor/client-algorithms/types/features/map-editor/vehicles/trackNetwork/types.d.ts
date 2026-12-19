import type { MapAreaObject } from '../../types/area';
import type { FacilityObject } from '../../types/facility';
import type { TrackGenIndex } from '../../utils/trackGenLocate';
export type TrackNetworkSegment = {
    trackId: string;
    trackCode: string | null;
    bounds: {
        xMinM: number;
        xMaxM: number;
        yMinM: number;
        yMaxM: number;
    };
    horizontal: boolean;
    track: FacilityObject;
    renderArea: MapAreaObject;
};
export type TrackNetwork = {
    segments: TrackNetworkSegment[];
    genIndex: TrackGenIndex | null;
    byTrackId: Map<string, TrackNetworkSegment>;
};
export type RefFieldOverlapReport = {
    segmentAId: string;
    segmentBId: string;
    overlapAreaM2: number;
};
