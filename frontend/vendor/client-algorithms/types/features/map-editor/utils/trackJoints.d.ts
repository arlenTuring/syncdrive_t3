import type { MapAreaObject } from '../types/area';
export declare const TRACKGEN_ENDS_KEY = "trackGenEnds";
export declare const JOINT_CLUSTER_PX = 24;
export declare const JOINT_CLUSTER_M = 6;
export declare const JOINT_KEEP_PX = 60;
export type TrackEnds = Record<string, string>;
export declare function endSlotOf(a: {
    end: 0 | 1;
    port?: string;
}): string;
export declare function getTrackEnds(parameters: Record<string, unknown> | undefined): TrackEnds;
export declare function syncTrackJointsInAreas(areas: MapAreaObject[]): {
    areas: MapAreaObject[];
    created: number;
    dropped: number;
};
export declare function applyTrackJointsInAreas(areas: MapAreaObject[]): {
    areas: MapAreaObject[];
    moved: number;
};
export type TrackJointIssue = {
    areaId: string;
    jointId: string;
    facilityId?: string;
    kind: 'dangling' | 'lonely' | 'drift';
    detail: string;
};
export declare function validateTrackJoints(area: MapAreaObject, driftM?: number): TrackJointIssue[];
export declare function settleTrackJointsInAreas(areas: MapAreaObject[]): {
    areas: MapAreaObject[];
    created: number;
    dropped: number;
    moved: number;
};
